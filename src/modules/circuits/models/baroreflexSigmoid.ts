import type { SimulationModel, ModelParameter } from '../../../types/engine'

/**
 * Arterial Baroreflex Model (Kent et al. 1972; Holwerda et al. 2011).
 *
 * Implements the 4-parameter logistic sigmoid describing the input-output
 * relationship between Mean Arterial Pressure (input) and autonomic outflow (output).
 *
 * Inputs:
 *  - cardio.mean_arterial_pressure (mmHg)
 *
 * Outputs:
 *  - neuro.sympathetic_outflow (normalized 0..1, resting 0.20)
 *  - neuro.vagal_outflow (normalized 0..1, resting 0.80)
 */

export interface BaroreflexState extends Record<string, number> {
  sna: number
  vna: number
}

const parameters: Record<string, ModelParameter> = {
  centering_point: {
    id: 'centering_point',
    label: 'Centering Setpoint Pressure (A3)',
    unit: 'mm[Hg]',
    value: 92.0,
    grade: 'high',
    source: {
      title: 'Carotid baroreflex responsiveness is impaired in normotensive African American men',
      authors: 'S. W. Holwerda, D. Fulton, W. L. Eubank, D. M. Keller',
      year: 2011,
      citation: 'Am. J. Physiol. Heart Circ. Physiol., 301(4), pp. H1580–H1587'
    }
  },
  gain_coefficient: {
    id: 'gain_coefficient',
    label: 'Logistic Gain / Slope Coefficient (A2)',
    unit: '1/mm[Hg]',
    value: 0.07,
    grade: 'high',
    source: {
      title: 'Carotid baroreflex responsiveness is impaired in normotensive African American men',
      authors: 'S. W. Holwerda, D. Fulton, W. L. Eubank, D. M. Keller',
      year: 2011,
      citation: 'Am. J. Physiol. Heart Circ. Physiol., 301(4), Table 2'
    }
  },
  response_range: {
    id: 'response_range',
    label: 'Reflex Response Range (A1)',
    unit: '1/min',
    value: 32.0,
    grade: 'high',
    source: {
      title: 'A mathematical model to assess changes in the baroreceptor reflex',
      authors: 'B. B. Kent, J. W. Drane, B. Blumenstein, J. W. Manning',
      year: 1972,
      citation: 'Cardiology, 57(5), pp. 295–310'
    }
  }
}

export const baroreflexSigmoidModel: SimulationModel = {
  id: 'model.neuro.baroreflex_sigmoid',
  label: 'Arterial Baroreflex Sigmoid Model',
  description: 'Kent et al. (1972) four-parameter logistic stimulus-response function parameterized from Holwerda et al. (2011) adult human normotensive data.',
  inputs: [
    'cardio.mean_arterial_pressure',
    'neuro.baroreflex_setpoint'
  ],
  outputs: [
    'neuro.sympathetic_outflow',
    'neuro.vagal_outflow'
  ],
  parameters,
  initialState: {
    sna: 0.20,
    vna: 0.80
  },
  step: (state, dt, inputs, paramValues) => {
    const A2 = paramValues['gain_coefficient'] ?? 0.07 // Slope / sensitivity (1/mmHg)
    // Dynamic setpoint modulated by circadian pacemaker, or baseline fallback
    const A3 = inputs['neuro.baroreflex_setpoint'] ?? paramValues['centering_point'] ?? 92.0

    const snaCurrent = state.sna ?? 0.20
    const vnaCurrent = state.vna ?? 0.80

    // Read input arterial pressure
    const map = inputs['cardio.mean_arterial_pressure'] ?? A3

    // Kent et al. 1972 4-parameter logistic sigmoid for sympathetic drive:
    // When pressure drops below A3, snaNorm rises from 0.5 toward 1.0.
    // When pressure rises above A3, snaNorm falls from 0.5 toward 0.0.
    const exponent = Math.max(-10.0, Math.min(10.0, A2 * (map - A3)))
    const snaNorm = 1.0 / (1.0 + Math.exp(exponent))

    // Scale normalized sigmoid (center = 0.5) to physiological resting baseline:
    // Resting: snaTarget = 0.20, vnaTarget = 0.80
    // Hypotension (MAP = 60): snaTarget -> ~0.75, vnaTarget -> ~0.25
    // Hypertension (MAP = 120): snaTarget -> ~0.05, vnaTarget -> ~0.95
    const snaTarget = Math.max(0.05, Math.min(0.95, 0.20 + (snaNorm - 0.5) * 1.3))
    const vnaTarget = Math.max(0.05, Math.min(0.95, 0.80 - (snaNorm - 0.5) * 1.3))

    // Dynamic smoothing with analytical exponential relaxation for unconditional stability across timescales (tau ~ 0.4s)
    const tau = 0.4
    const alpha = dt > 0 ? Math.exp(-dt / tau) : 1.0
    const snaNext = snaTarget + (snaCurrent - snaTarget) * alpha
    const vnaNext = vnaTarget + (vnaCurrent - vnaTarget) * alpha

    const nextState = {
      sna: snaNext,
      vna: vnaNext
    }

    return {
      nextState,
      outputs: {
        'neuro.sympathetic_outflow': snaNext,
        'neuro.vagal_outflow': vnaNext
      }
    }
  }
}
