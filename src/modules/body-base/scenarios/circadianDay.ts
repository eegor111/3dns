import type { SimulationScenario } from '../../../types/engine'

/**
 * 24-Hour Circadian Cycle & Morning Orthostatic Disturbance Scenario.
 *
 * Timescale: 24 hours (86,400 seconds).
 * Baseline parameters and circadian trajectory from:
 *  - Hermida et al. (2002) Chronobiology International (24-h cosinor, MESOR = 92 mmHg, Amp = 7.2 mmHg, Acrophase = 15.2 h)
 *  - Portaluppi et al. (2012) Dialogues in Clinical Neuroscience
 *
 * Events:
 *  - At t = 28,800s (08:00 AM): Morning awakening & stand up out of bed.
 *    Orthostatic venous pooling drops stroke volume from 70 to 45 mL for 60 seconds.
 *  - At t = 28,860s (08:01 AM): Skeletal muscle pump and venomotor reflex stabilize SV to 65 mL.
 */
export const circadianDayScenario: SimulationScenario = {
  id: 'scenario.circadian_day',
  label: '24-hour Circadian Cycle (Time-lapse & Stand Up)',
  duration: 86400,
  initialVariables: {
    'cardio.stroke_volume': 70.0,
    'cardio.mean_arterial_pressure': 87.2,
    'cardio.heart_rate': 68.0,
    'cardio.cardiac_output': 4.76,
    'cardio.vessel_resistance': 1.05,
    'neuro.baroreflex_setpoint': 87.2,
    'neuro.circadian_phase': 0.0,
    'neuro.sympathetic_outflow': 0.20,
    'neuro.vagal_outflow': 0.80
  },
  events: [
    {
      time: 28800.0, // 08:00 AM
      targetId: 'cardio.stroke_volume',
      value: 45.0,
      description: 'Morning awakening & standing out of bed: venous pooling transiently drops stroke volume to 45 mL.'
    },
    {
      time: 28860.0, // 08:01 AM
      targetId: 'cardio.stroke_volume',
      value: 65.0,
      description: 'Skeletal muscle pump and venomotor tone partially restore standing stroke volume to 65 mL.'
    }
  ]
}
