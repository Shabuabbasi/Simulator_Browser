import { parseAddress, isValidAddress } from '../src/common/address';

describe('address', () => {
  it.each([
    ['tidepool.zz', 'tidepool.zz'],
    ['  TidePool.ZZ  ', 'tidepool.zz'],
    ['HTTP-ish.zz', 'http-ish.zz'],
    ['zz://saltworks.zz', 'saltworks.zz'],
    ['ZZ://Saltworks.zz/', 'saltworks.zz'],
    ['kelp-forest-2.zz///', 'kelp-forest-2.zz'],
  ])('normalises %j to %j', (input, expected) => {
    expect(parseAddress(input)).toEqual({ address: expected, valid: true });
  });

  it.each([
    'HTTP://X.ZZ/',
    'http://example.com',
    'a.b.zz',
    'javascript:alert(1)',
    '',
    '   ',
    'no-suffix',
    'under_score.zz',
    '-lead.zz',
    'trail-.zz',
    'dou--ble.zz',
    'has space.zz',
    'tidepool.zz/page',
    '.zz',
    'tidepool.zz.evil.com',
  ])('rejects %j', (input) => {
    expect(parseAddress(input).valid).toBe(false);
  });

  it('keeps what was typed for invalid addresses so the nowhere page can show it', () => {
    expect(parseAddress('  http://Example.com  ')).toEqual({
      address: 'http://Example.com',
      valid: false,
    });
  });

  it('handles non-string input without throwing', () => {
    expect(parseAddress(undefined).valid).toBe(false);
    expect(parseAddress(42 as unknown).valid).toBe(false);
  });

  it('truncates absurdly long input', () => {
    expect(parseAddress('x'.repeat(5000)).address.length).toBeLessThanOrEqual(200);
  });

  it('isValidAddress is strict', () => {
    expect(isValidAddress('ok.zz')).toBe(true);
    expect(isValidAddress('OK.zz')).toBe(false);
  });
});
