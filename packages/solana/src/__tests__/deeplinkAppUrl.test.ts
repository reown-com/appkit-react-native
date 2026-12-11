import { getDeeplinkAppUrl } from '../utils/deeplinkAppUrl';

describe('getDeeplinkAppUrl', () => {
  it.each([
    // https and http redirects: the origin (scheme, host and port)
    ['https://appkit-lab.reown.com', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com/', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com/rn_appkit', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com/rn_appkit/callback?a=1&b=2', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com?a=1', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com#done', 'https://appkit-lab.reown.com'],
    ['https://appkit-lab.reown.com:8443/callback', 'https://appkit-lab.reown.com:8443'],
    ['https://user:pass@appkit-lab.reown.com/callback', 'https://appkit-lab.reown.com'],
    ['http://localhost:8081/callback', 'http://localhost:8081'],
    ['HTTPS://Example.com/Path', 'HTTPS://Example.com'],
    // custom schemes: the scheme, in the form the redirect uses
    ['appkitrn://', 'appkitrn://'],
    ['myapp://callback', 'myapp://'],
    ['myapp://callback/path?x=1', 'myapp://'],
    ['my-app.v2+beta://callback', 'my-app.v2+beta://'],
    ['myapp:callback', 'myapp:'],
    // no usable scheme or host: unchanged
    ['myapp', 'myapp'],
    ['https:', 'https:'],
    ['https:///callback', 'https:///callback'],
    ['', '']
  ])('returns the app_url for %p', (redirectLink, expected) => {
    expect(getDeeplinkAppUrl(redirectLink)).toBe(expected);
  });
});
