import type { VariableDescriptor } from '../../types/engine'

export const CARDIO_VARIABLES: VariableDescriptor[] = [
  {
    id: 'cardio.mean_arterial_pressure',
    label: 'Mean Arterial Pressure',
    unit: 'mm[Hg]',
    normalRange: [70, 105],
    source: {
      title: 'Guyton and Hall Textbook of Medical Physiology',
      authors: 'John E. Hall, Michael E. Hall',
      year: 2020,
      citation: '14th ed., Chapter 18: Nervous Regulation of the Circulation, pp. 211–222'
    },
    defaultValue: 92.0
  },
  {
    id: 'cardio.heart_rate',
    label: 'Heart Rate',
    unit: '1/min',
    normalRange: [60, 100],
    source: {
      title: 'Guyton and Hall Textbook of Medical Physiology',
      authors: 'John E. Hall, Michael E. Hall',
      year: 2020,
      citation: '14th ed., Chapter 9: Cardiac Muscle; The Heart as a Pump, pp. 109–122'
    },
    defaultValue: 72.0
  },
  {
    id: 'cardio.cardiac_output',
    label: 'Cardiac Output',
    unit: 'L/min',
    normalRange: [4.0, 7.0],
    source: {
      title: 'Guyton and Hall Textbook of Medical Physiology',
      authors: 'John E. Hall, Michael E. Hall',
      year: 2020,
      citation: '14th ed., Chapter 20: Cardiac Output, Venous Return, and Their Regulation, pp. 245–258'
    },
    defaultValue: 5.04
  },
  {
    id: 'cardio.vessel_resistance',
    label: 'Total Peripheral Resistance',
    unit: 'mm[Hg].s/mL',
    normalRange: [0.7, 1.6],
    source: {
      title: 'The arterial Windkessel',
      authors: 'N. Westerhof, J. W. Lankhaar, B. E. Westerhof',
      year: 2009,
      citation: 'Med. Biol. Eng. Comput., 47(2), pp. 131–141'
    },
    defaultValue: 1.05
  },
  {
    id: 'cardio.stroke_volume',
    label: 'Stroke Volume',
    unit: 'mL',
    normalRange: [45, 100],
    source: {
      title: 'Human Cardiovascular Control',
      authors: 'Loring B. Rowell',
      year: 1993,
      citation: 'Oxford University Press, Chapter 2: Control of the Heart, pp. 38–79'
    },
    defaultValue: 70.0
  }
]
