/** Units written directly after the number (50°, 80%); every other unit gets a space (5.48 m) */
const ATTACHED_UNITS = new Set(['°', '%', '×', 'x'])

export const unitSpacing = (unit: string) => (ATTACHED_UNITS.has(unit) ? '' : ' ')
