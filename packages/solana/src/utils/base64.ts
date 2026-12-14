/**
 * Rewrites base64 into the standard alphabet with no whitespace. On React Native, Kit's base64
 * codec rejects anything else, while `Buffer` (used before) skipped line breaks and accepted the
 * URL-safe alphabet, so a wallet reply in either form still decodes.
 */
export function normalizeBase64(value: string): string {
  return value.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
}
