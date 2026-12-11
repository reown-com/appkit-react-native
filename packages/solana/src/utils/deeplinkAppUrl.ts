const SCHEME_REGEX = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
const WEB_SCHEMES = ['http', 'https'];

/**
 * Returns the `app_url` to send with a deep link `connect` request, derived from the `redirect_link`.
 *
 * Phantom (v26.43.1+) rejects a `connect` request unless `app_url` and `redirect_link` share the same
 * HTTPS origin (scheme, host and port) or the same custom scheme, so `app_url` can't be the app's
 * `metadata.url` when it lives on another host or the redirect uses a custom scheme.
 *
 * - `https://appkit-lab.reown.com/rn_appkit?x=1` → `https://appkit-lab.reown.com`
 * - `appkitrn://` or `appkitrn://callback` → `appkitrn://`
 * - `appkitrn:callback` → `appkitrn:`
 *
 * Parses the string itself: `new URL()` in React Native doesn't give a usable origin for custom schemes.
 * Scheme, host and port are kept as written (no case or default-port normalization).
 * A value without a scheme is returned unchanged.
 */
export function getDeeplinkAppUrl(redirectLink: string): string {
  const schemeMatch = SCHEME_REGEX.exec(redirectLink);
  if (!schemeMatch) {
    return redirectLink;
  }

  const scheme = schemeMatch[1]!;
  const rest = redirectLink.substring(schemeMatch[0].length);
  const hasAuthority = rest.startsWith('//');

  if (!WEB_SCHEMES.includes(scheme.toLowerCase())) {
    return hasAuthority ? `${scheme}://` : `${scheme}:`;
  }

  if (!hasAuthority) {
    return redirectLink;
  }

  const authority = rest.substring(2).split(/[/?#]/)[0]!;
  // Drop credentials (`user:pass@`), which aren't part of the origin
  const hostAndPort = authority.substring(authority.lastIndexOf('@') + 1);
  if (!hostAndPort) {
    return redirectLink;
  }

  return `${scheme}://${hostAndPort}`;
}
