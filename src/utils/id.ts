/**
 * Safe UUID generator that also works in non-HTTPS local LAN contexts (e.g. http://192.168.x.x)
 * where crypto.randomUUID may be unavailable on mobile browsers.
 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
