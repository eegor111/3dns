import type { SimulationModel } from '../../../types/engine'

export interface WindkesselState {
  pressure: number
}

/**
 * First-Order Passive Arterial Windkessel Diastolic Runoff Model.
 *
 * During diastole, blood flows out of the elastic arterial reservoir into peripheral
 * microcirculation against total peripheral resistance (R), governed by total arterial compliance (C).
 * dP/dt = -(P - P_asymptote) / (R * C) = -(P - P_asymptote) / tau.
 *
 * Sources:
 * 1. Frank, O. (1899). Die Grundform des arteriellen Pulses. Zeitschrift für Biologie, 37: 483–526.
 * 2. Westerhof, N., Lankhaar, J. W., & Westerhof, B. E. (2009). The arterial Windkessel.
 *    Medical & Biological Engineering & Computing, 47(2): 131–141. DOI: 10.1007/s11517-008-0359-2.
 */
export const windkesselDecayModel: SimulationModel = {
  id: 'model.cardio.windkessel_decay',
  label: 'Arterial Windkessel Runoff (First-Order Decay)',
  inputs: ['cardio.mean_arterial_pressure'],
  outputs: ['cardio.mean_arterial_pressure'],
  parameters: {
    tau: {
      id: 'tau',
      label: 'Arterial Time Constant (R * C)',
      value: 1.2, // 1.2 seconds: R = 1.0 mmHg*s/mL, C = 1.2 mL/mmHg (Westerhof et al., 2009)
      unit: 's',
      source: {
        title: 'The arterial Windkessel',
        authors: 'N. Westerhof, J. W. Lankhaar, B. E. Westerhof',
        year: 2009,
        doi: '10.1007/s11517-008-0359-2',
        citation: 'Med Biol Eng Comput 47(2): 131–141'
      },
      grade: 'high',
      description: 'Product of total peripheral resistance (TPR) and systemic arterial compliance (SAC).'
    },
    p_asymptote: {
      id: 'p_asymptote',
      label: 'Asymptotic Runoff Pressure',
      value: 20.0,
      unit: 'mm[Hg]',
      source: {
        title: 'Textbook of Medical Physiology',
        authors: 'A. C. Guyton, J. E. Hall',
        year: 2006,
        citation: '11th ed., Chapter 14: Overview of the Circulation; Biophysics of Pressure, Flow, and Resistance'
      },
      grade: 'high',
      description: 'Mean circulatory filling pressure / downstream venous pressure floor.'
    }
  },
  initialState: {
    pressure: 100.0 // Starting resting peak MAP in mmHg
  },
  step: (state, dt, inputs, parameters) => {
    if (dt <= 0) {
      return {
        nextState: { pressure: state.pressure },
        outputs: { 'cardio.mean_arterial_pressure': state.pressure }
      }
    }

    const tau = Math.max(0.01, parameters.tau ?? 1.2)
    const pAsymptote = parameters.p_asymptote ?? 20.0

    // Read current pressure (from inputs if an external event modified it, otherwise from state)
    const currentP = inputs['cardio.mean_arterial_pressure'] ?? state.pressure

    // Analytical first-order decay solution for timestep dt:
    // P(t + dt) = P_inf + (P(t) - P_inf) * exp(-dt / tau)
    const decayFactor = Math.exp(-dt / tau)
    const nextPressure = pAsymptote + (currentP - pAsymptote) * decayFactor

    return {
      nextState: {
        pressure: nextPressure
      },
      outputs: {
        'cardio.mean_arterial_pressure': nextPressure
      }
    }
  }
}
