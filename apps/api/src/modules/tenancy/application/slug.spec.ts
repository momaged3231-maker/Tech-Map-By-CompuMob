import { slugCandidates, slugFromName, SLUG_MAX } from './slug';

describe('slugFromName', () => {
  it('turns a company name into an address', () => {
    expect(slugFromName('Mirage Bay Resort')).toBe('mirage-bay-resort');
    expect(slugFromName('Compu Mob')).toBe('compu-mob');
  });

  it('strips accents rather than replacing the letter with a hyphen', () => {
    expect(slugFromName('Café Étoile')).toBe('cafe-etoile');
  });

  it('collapses punctuation and repeated separators', () => {
    expect(slugFromName('  A.C.M.E.  &  Sons (Ltd.) ')).toBe('a-c-m-e-sons-ltd');
  });

  it('falls back to a usable address when the name has no Latin letters', () => {
    expect(slugFromName('شركة كمبيوموب')).toBe('company');
  });

  it('never exceeds the column width', () => {
    const slug = slugFromName('A very long company name that keeps going well past any reasonable limit');
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('slugCandidates', () => {
  it('offers the bare address first and suffixed ones after it', () => {
    expect(slugCandidates('Compu Mob', 3)).toEqual(['compu-mob', 'compu-mob-2', 'compu-mob-3']);
  });

  it('keeps every candidate inside the column width', () => {
    for (const candidate of slugCandidates('x'.repeat(SLUG_MAX), 5)) {
      expect(candidate.length).toBeLessThanOrEqual(SLUG_MAX);
    }
  });
});
