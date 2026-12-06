import { describe, expect, it } from 'vitest';
import { COUNTRIES, nationalityOf } from '../src/index.js';
import { LAST_NAMES } from '../src/names.js';

describe('nationality', () => {
  it('every surname in the pool maps to a known country', () => {
    for (const s of LAST_NAMES) expect(COUNTRIES[nationalityOf('p1', `Jonas ${s}`)]).toBeTruthy();
  });
  it('is stable for the same player', () => {
    expect(nationalityOf('abc', 'Tomas Silva')).toBe(nationalityOf('abc', 'T. Silva'));
    expect(nationalityOf('x', 'Rokas Petraitis')).toBe('LT');
    expect(nationalityOf('x', 'Oskar Okafor')).toBe('NG');
  });
});
