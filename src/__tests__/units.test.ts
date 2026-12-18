import { describe, expect, it } from 'vitest';
import {
  convertAreaFromM2,
  convertLengthFromMeters,
  convertVolumeFromM3,
  formatLength
} from '../core/units';

describe('units conversions', () => {
  it('converts lengths from meters accurately', () => {
    expect(convertLengthFromMeters(2.5, 'm')).toBe(2.5);
    expect(convertLengthFromMeters(2.5, 'cm')).toBe(250);
    expect(convertLengthFromMeters(2.5, 'mm')).toBe(2500);
  });

  it('converts surface areas from m² accurately', () => {
    expect(convertAreaFromM2(1.5, 'm')).toBe(1.5);
    expect(convertAreaFromM2(1.5, 'cm')).toBe(15_000);
    expect(convertAreaFromM2(1.5, 'mm')).toBe(1_500_000);
  });

  it('converts volumes from m³ accurately', () => {
    expect(convertVolumeFromM3(2, 'm')).toBe(2);
    expect(convertVolumeFromM3(2, 'cm')).toBe(2_000_000);
    expect(convertVolumeFromM3(2, 'mm')).toBe(2_000_000_000);
  });

  it('formats length with expected unit suffix', () => {
    expect(formatLength(1.25, 'm')).toContain('m');
    expect(formatLength(1.25, 'cm')).toContain('cm');
    expect(formatLength(1.25, 'mm')).toContain('mm');
  });
});
