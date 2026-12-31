import { coordinatesFrom } from './geo';

describe('coordinatesFrom (unit)', () => {
  it('reads the @ pair out of a Maps place URL', () => {
    expect(coordinatesFrom('https://www.google.com/maps/@24.7136,46.6753,17z')).toEqual({
      latitude: 24.7136,
      longitude: 46.6753,
    });
  });

  it('reads the !3d/!4d pair, which is the pin rather than the viewport', () => {
    expect(
      coordinatesFrom(
        'https://www.google.com/maps/place/Compu+Mob/@27.2579,33.8116,17z/data=!3m1!4b1!4m6!3d27.2580!4d33.8120',
      ),
    ).toEqual({ latitude: 27.258, longitude: 33.812 });
  });

  it('reads q= and query=', () => {
    expect(coordinatesFrom('https://maps.google.com/?q=30.0444,31.2357')).toEqual({
      latitude: 30.0444,
      longitude: 31.2357,
    });
    expect(coordinatesFrom('https://maps.google.com/?query=-33.8688,151.2093')).toEqual({
      latitude: -33.8688,
      longitude: 151.2093,
    });
  });

  it('reads a pair typed by hand', () => {
    expect(coordinatesFrom(' 24.7136, 46.6753 ')).toEqual({ latitude: 24.7136, longitude: 46.6753 });
  });

  it('leaves an address alone', () => {
    expect(coordinatesFrom('12 Nile Street, Luxor')).toBeNull();
    expect(coordinatesFrom('https://maps.app.goo.gl/abc123')).toBeNull();
    expect(coordinatesFrom('')).toBeNull();
    expect(coordinatesFrom(null)).toBeNull();
  });

  it('refuses coordinates that are not on the planet, or the broken-link 0,0', () => {
    expect(coordinatesFrom('@91.5,46.6,17z')).toBeNull();
    expect(coordinatesFrom('@24.7,200.1,17z')).toBeNull();
    expect(coordinatesFrom('0,0')).toBeNull();
  });
});
