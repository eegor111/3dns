import type { SimulationScenario } from '../../../types/engine'

/**
 * Stand Up (Orthostatic Disturbance) Scenario.
 *
 * Models the sudden venous pooling in the lower extremities when transitioning
 * from supine/seated to standing, dropping stroke volume from 70 mL to 45 mL at t = 2.0s.
 *
 * Under intact baroreflex regulation, arterial pressure drops transiently,
 * triggers cardiovagal disinhibition and sympathetic outflow, and recovers within 6-8 seconds.
 */
export const standUpScenario: SimulationScenario = {
  id: 'scenario.stand_up',
  label: 'Stand up (orthostatic drop)',
  duration: 15,
  initialVariables: {
    'cardio.stroke_volume': 70.0,
    'cardio.mean_arterial_pressure': 92.0,
    'cardio.heart_rate': 72.0,
    'cardio.cardiac_output': 5.04,
    'cardio.vessel_resistance': 1.05,
    'neuro.sympathetic_outflow': 0.20,
    'neuro.vagal_outflow': 0.80
  },
  events: [
    {
      time: 2.0,
      targetId: 'cardio.stroke_volume',
      value: 45.0,
      description: 'Orthostatic pooling in lower extremities decreases stroke volume from 70 mL to 45 mL.'
    }
  ]
}
