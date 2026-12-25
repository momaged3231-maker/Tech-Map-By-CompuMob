import { channelCountOf, validateSpecs } from './asset-specs';

describe('asset specs', () => {
  it('keeps the fields the category lists, as numbers and strings', () => {
    const specs = validateSpecs('camera', {
      resolution: '4 MP',
      night_ir_range_m: '30',
      ip_rating: 'IP67',
    });
    expect(specs).toEqual({ resolution: '4 MP', night_ir_range_m: 30, ip_rating: 'IP67' });
  });

  it('drops an empty field instead of storing an empty string', () => {
    expect(validateSpecs('camera', { resolution: '  ', lens: '' })).toEqual({});
  });

  it('refuses a field the category does not have, and names it', () => {
    expect(() => validateSpecs('camera', { channel_count: 8 })).toThrow(/no field called channel_count/);
  });

  it('refuses a value that is not the kind the field declares', () => {
    expect(() => validateSpecs('camera', { night_ir_range_m: 'far' })).toThrow(/must be a number/);
    expect(() => validateSpecs('camera', { ip_rating: 'IP99' })).toThrow(/must be one of/);
    expect(() => validateSpecs('firewall', { licence_expiry: '31/12/2026' })).toThrow(/YYYY-MM-DD/);
  });

  it('reads the channel count an NVR declares, and nothing else', () => {
    expect(channelCountOf({ channel_count: 8 })).toBe(8);
    expect(channelCountOf({ channel_count: 0 })).toBeNull();
    expect(channelCountOf({})).toBeNull();
  });
});
