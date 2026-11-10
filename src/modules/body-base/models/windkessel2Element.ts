import type { SimulationModel, ModelParameter } from '../../../types/engine'

/**
 * 2-Element Arterial Windkessel Model (Frank 1899; Westerhof et al. 2009).
 *
 * Models arterial pressure dynamics through systemic compliance (C)
 * and total peripheral resistance (R), driven by cardiac output (CO = HR * SV).
 *
 * Inputs:
 *  - cardio.stroke_volume (mL)
 *  - neuro.sympathetic_outflow (normalized 0..1, default 0.2)
 *  - neuro.vagal_outflow (normalized 0..1, default 0.8)
 *
 * Outputs:
 *  - cardio.mean_arterial_pressure (mmHg)
 *  - cardio.heart_rate (bpm)
 *  - cardio.cardiac_output (L/min)
 *  - cardio.vessel_resistance (mmHg.s/mL)
 */

export interface Windkessel2ElementState extends Record<string, number> {
  map: number
  hr: number
  tpr: number
  co: number
}

const parameters: Record<string, ModelParameter> = {
  compliance: {
    id: 'compliance',
    label: 'Systemic Arterial Compliance (C)',
    unit: 'mL/mm[Hg]',
    value: 1.20,
    grade: 'high',
    source: {
      title: 'The arterial Windkessel',
      authors: 'N. Westerhof, J. W. Lankhaar, B. E. Westerhof',
      year: 2009,
      citation: 'Med. Biol. Eng. Comput., 47(2), pp. 131–141'
    }
  },
  baseline_resistance: {
    id: 'baseline_resistance',
    label: 'Resting Total Peripheral Resistance (R0)',
    unit: 'mm[Hg].s/mL',
    value: 1.05,
    grade: 'high',
    source: {
      title: 'Evaluation of methods for estimation of total arterial compliance',
      authors: 'N. Stergiopulos, J. J. Meister, N. Westerhof',
      year: 1999,
      citation: 'Am. J. Physiol., 277(4), pp. H1540–H1548'
    }
  },
  central_venous_pressure: {
    id: 'central_venous_pressure',
    label: 'Central Venous Pressure (Pv)',
    unit: 'mm[Hg]',
    value: 4.0,
    grade: 'high',
    source: {
      title: 'Guyton and Hall Textbook of Medical Physiology',
      authors: 'John E. Hall, Michael E. Hall',
      year: 2020,
      citation: '14th ed., Chapter 15: Vascular Distensibility, pp. 177–188'
    }
  },
  resting_hr: {
    id: 'resting_hr',
    label: 'Resting Intrinsic Heart Rate',
    unit: '1/min',
    value: 72.0,
    grade: 'high',
    source: {
      title: 'Guyton and Hall Textbook of Medical Physiology',
      authors: 'John E. Hall, Michael E. Hall',
      year: 2020,
      citation: '14th ed., Chapter 9, pp. 109–122'
    }
  }
}

export const windkessel2ElementModel: SimulationModel = {
  id: 'model.cardio.windkessel_2element',
  label: '2-Element Arterial Windkessel & Hemodynamics',
  description: 'First-principles lumped-parameter arterial Windkessel model (Frank 1899, Westerhof 2009) with stroke-volume driven cardiac output.',
  inputs: [
    'cardio.stroke_volume',
    'neuro.sympathetic_outflow',
    'neuro.vagal_outflow'
  ],
  outputs: [
    'cardio.mean_arterial_pressure',
    'cardio.heart_rate',
    'cardio.cardiac_output',
    'cardio.vessel_resistance'
  ],
  parameters,
  initialState: {
    map: 92.0,
    hr: 72.0,
    tpr: 1.05,
    co: 5.04
  },
  step: (state, dt, inputs, paramValues) => {
    const C = paramValues['compliance'] ?? 1.20
    const R0 = paramValues['baseline_resistance'] ?? 1.05
    const Pv = paramValues['central_venous_pressure'] ?? 4.0
    const HR0 = paramValues['resting_hr'] ?? 72.0

    const mapCurrent = state.map ?? 92.0
    const hrCurrent = state.hr ?? 72.0
    const tprCurrent = state.tpr ?? 1.05

    // 1. Read input stroke volume (default 70 mL)
    const sv = inputs['cardio.stroke_volume'] ?? 70.0

    // 2. Read neural inputs (resting: SNA = 0.20, VNA = 0.80)
    const sna = inputs['neuro.sympathetic_outflow'] ?? 0.20
    const vna = inputs['neuro.vagal_outflow'] ?? 0.80

    const deltaSna = sna - 0.20
    const deltaVna = vna - 0.80

    // 3. Autonomic target heart rate & resistance
    // Sympathetic accelerates HR, Vagal decelerates
    const hrTarget = Math.max(45.0, Math.min(160.0, HR0 + deltaSna * 50.0 - deltaVna * 30.0))
    const tauCardio = 0.8 // Cardiac response time constant (seconds)
    const alphaCardio = dt > 0 ? Math.exp(-dt / tauCardio) : 1.0
    const hrNext = hrTarget + (hrCurrent - hrTarget) * alphaCardio

    // Sympathetic vasoconstriction on TPR (resting R0 = 1.05)
    const tprTarget = Math.max(0.7, Math.min(2.0, R0 * (1.0 + deltaSna * 1.5)))
    const tauVaso = 3.5 // Vasomotor response time constant (seconds)
    const alphaVaso = dt > 0 ? Math.exp(-dt / tauVaso) : 1.0
    const tprNext = tprTarget + (tprCurrent - tprTarget) * alphaVaso

    // 4. Cardiac Output (CO in L/min, Qin in mL/s)
    const coNext = (hrNext * sv) / 1000.0 // L/min
    const qIn = (hrNext * sv) / 60.0      // mL/s

    // 5. 2-Element Windkessel Pressure ODE:
    // C * dP/dt + (P - Pv)/R = Qin  =>  P_inf = Pv + Qin * R, tau = R * C
    // Analytical exponential relaxation for unconditional numerical stability at any dt:
    const pInf = Pv + qIn * tprNext
    const tauKessel = tprNext * C
    const alphaKessel = dt > 0 ? Math.exp(-dt / tauKessel) : 1.0
    const mapNext = Math.max(10.0, pInf + (mapCurrent - pInf) * alphaKessel)

    const nextState = {
      map: mapNext,
      hr: hrNext,
      tpr: tprNext,
      co: coNext
    }

    return {
      nextState,
      outputs: {
        'cardio.mean_arterial_pressure': mapNext,
        'cardio.heart_rate': hrNext,
        'cardio.cardiac_output': coNext,
        'cardio.vessel_resistance': tprNext
      }
    }
  }
}
