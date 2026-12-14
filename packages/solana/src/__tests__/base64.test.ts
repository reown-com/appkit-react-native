import { normalizeBase64 } from '../utils/base64';

describe('normalizeBase64', () => {
  it('leaves standard base64 unchanged', () => {
    expect(normalizeBase64('AQID+/8=')).toBe('AQID+/8=');
  });

  it('removes line breaks and spaces', () => {
    expect(normalizeBase64('AQID\r\n+/8= \n')).toBe('AQID+/8=');
  });

  it('converts the URL-safe alphabet to the standard one', () => {
    expect(normalizeBase64('AQID-_8')).toBe('AQID+/8');
  });
});
