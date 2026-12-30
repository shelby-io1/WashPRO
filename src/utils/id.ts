/**
 * Generates collision-resistant prefixed entity IDs without relying on external crypto polyfills.
 */
let counter = 0;

export function generateId(prefix: string): string {
  counter = (counter + 1) % 1000000;
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  const seq = counter.toString(36).padStart(3, '0');
  return `${prefix}_${ts}${seq}${rand}`;
}

export function normalizeRegistrationNumber(reg: string): string {
  return reg.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}
