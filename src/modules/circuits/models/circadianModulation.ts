import type { SimulationModel, ModelParameter } from '../../../types/engine'

/**
 * Circadian Pacemaker Baroreflex Modulation Model.
 *
 * Implements the 24-hour cosinor rhythm of the suprachiasmatic nucleus (SCN)
 * pacemaker acting upon the arterial baroreflex centering setpoint pressure (A3).
 *
 * Sourced parameters:
 *  - MESOR (24-h midline mean): 92.0 mmHg (Holwerda et al. 2011; Kent et al. 1972)
 *  - Amplitude: 7.2 mmHg (Hermida et al. 2002, Table 1; normotensive adults)
 *  - Acrophase (peak time): 15.2 h (15:12, Hermida et al. 2002)
 *  - Period: 24.0 h (86,400 s) (Portaluppi et al. 2012)
 *
 * Outputs:
 *  - neuro.baroreflex_setpoint (mmHg, nadir ~84.8 at 03:12, peak ~99.2 at 15:12)
 *  - neuro.circadian_phase (normalized 0..1 across 24h)
 */

export interface CircadianState extends Record<string, number> {
  timeOfDay: number // Time of day in seconds [0, 86400)
}

const parameters: Record<string, ModelParameter> = {
  mesor: {
    id: 'mesor',
    label: 'Circadian Setpoint MESOR (24-h Midline Mean)',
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
  amplitude: {
    id: 'amplitude',
    label: 'Circadian Setpoint Oscillation Amplitude',
    unit: 'mm[Hg]',
    value: 7.2,
    grade: 'high',
    source: {
      title: 'Modeling the circadian variability of ambulatorily monitored blood pressure by multiple-component analysis',
      authors: 'R. C. Hermida, D. E. Ayala, J. R. Fernández, A. Mojón, I. Alonso, C. Calvo',
      year: 2002,
      citation: 'Chronobiology International, 19(2), pp. 461–481'
    }
  },
  acrophase: {
    id: 'acrophase',
    label: 'Circadian Peak Acrophase Time',
    unit: 'h',
    value: 15.2,
    grade: 'high',
    source: {
      title: 'Modeling the circadian variability of ambulatorily monitored blood pressure by multiple-component analysis',
      authors: 'R. C. Hermida, D. E. Ayala, J. R. Fernández, A. Mojón, I. Alonso, C. Calvo',
      year: 2002,
      citation: 'Chronobiology International, 19(2), pp. 461–481'
    }
  },
  period: {
    id: 'period',
    label: 'Circadian Cycle Period',
    unit: 'h',
    value: 24.0,
    grade: 'high',
    source: {
      title: 'Circadian rhythm of blood pressure: clinical and pathophysiological aspects',
      authors: 'F. Portaluppi, M. H. Smolensky, R. C. Hermida',
      year: 2012,
      citation: 'Dialogues in Clinical Neuroscience, 14(3), pp. 253–265'
    }
  }
}

export const circadianModulationModel: SimulationModel = {
  id: 'model.neuro.circadian_modulation',
  label: 'Circadian Pacemaker Baroreflex Modulation',
  description: 'Suprachiasmatic nucleus (SCN) 24-hour sinusoidal circadian rhythm modulating the arterial baroreflex setpoint pressure (Hermida et al. 2002; Portaluppi et al. 2012).',
  inputs: [],
  outputs: [
    'neuro.baroreflex_setpoint',
    'neuro.circadian_phase'
  ],
  parameters,
  initialState: {
    timeOfDay: 0.0 // Starts at midnight 00:00
  },
  step: (state, dt, _inputs, paramValues) => {
    const mesor = paramValues['mesor'] ?? 92.0
    const amplitude = paramValues['amplitude'] ?? 7.2
    const acrophaseH = paramValues['acrophase'] ?? 15.2
    const periodH = paramValues['period'] ?? 24.0

    const periodSec = periodH * 3600.0
    const acrophaseSec = acrophaseH * 3600.0

    const timeOfDayCurrent = state.timeOfDay ?? 0.0
    const timeOfDayNext = dt > 0 ? (timeOfDayCurrent + dt) % periodSec : timeOfDayCurrent

    // Cosinor formulation: A3(t) = Mesor + Amplitude * cos(2*pi*(t - phi)/T)
    const omega = (2.0 * Math.PI) / periodSec
    const setpoint = mesor + amplitude * Math.cos(omega * (timeOfDayNext - acrophaseSec))

    const phase = timeOfDayNext / periodSec

    return {
      nextState: {
        timeOfDay: timeOfDayNext
      },
      outputs: {
        'neuro.baroreflex_setpoint': setpoint,
        'neuro.circadian_phase': phase
      }
    }
  }
}
