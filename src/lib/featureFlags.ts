/** Whether a VITE_ flag is explicitly switched on; anything else, including unset, is off. */
export function flagEnabled(value: string | undefined): boolean {
  return ['true', '1', 'on', 'yes'].includes((value ?? '').trim().toLowerCase())
}
