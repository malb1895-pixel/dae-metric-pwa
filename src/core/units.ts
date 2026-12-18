import type { DisplayUnit } from '../types/model';

const LENGTH_FACTOR: Record<DisplayUnit, number> = {
  m: 1,
  cm: 100,
  mm: 1000
};

const AREA_FACTOR: Record<DisplayUnit, number> = {
  m: 1,
  cm: 10_000,
  mm: 1_000_000
};

const VOLUME_FACTOR: Record<DisplayUnit, number> = {
  m: 1,
  cm: 1_000_000,
  mm: 1_000_000_000
};

export function convertLengthFromMeters(meters: number, unit: DisplayUnit): number {
  return meters * LENGTH_FACTOR[unit];
}

export function convertAreaFromM2(areaM2: number, unit: DisplayUnit): number {
  return areaM2 * AREA_FACTOR[unit];
}

export function convertVolumeFromM3(volumeM3: number, unit: DisplayUnit): number {
  return volumeM3 * VOLUME_FACTOR[unit];
}

function formatNumber(value: number, maxDecimals: number, minDecimals = 0): string {
  const safe = Math.abs(value) < 1e-10 ? 0 : value;
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals
  }).format(safe);
}

export function formatLength(meters: number, unit: DisplayUnit): string {
  const val = convertLengthFromMeters(meters, unit);
  if (unit === 'm') return `${formatNumber(val, 3, 3)} m`;
  if (unit === 'cm') return `${formatNumber(val, 2, 1)} cm`;
  return `${formatNumber(val, 1, 0)} mm`;
}

export function formatLengthCompact(meters: number, unit: DisplayUnit): string {
  const val = convertLengthFromMeters(meters, unit);
  if (unit === 'm') return `${formatNumber(val, 3, 2)} m`;
  if (unit === 'cm') return `${formatNumber(val, 1, 1)} cm`;
  return `${formatNumber(val, 0, 0)} mm`;
}

export function formatArea(areaM2: number, unit: DisplayUnit): string {
  const val = convertAreaFromM2(areaM2, unit);
  if (unit === 'm') return `${formatNumber(val, 3, 3)} m²`;
  if (unit === 'cm') return `${formatNumber(val, 1, 0)} cm²`;
  return `${formatNumber(val, 0, 0)} mm²`;
}

export function formatVolume(volumeM3: number, unit: DisplayUnit): string {
  const val = convertVolumeFromM3(volumeM3, unit);
  if (unit === 'm') return `${formatNumber(val, 4, 3)} m³`;
  if (unit === 'cm') return `${formatNumber(val, 1, 0)} cm³`;
  return `${formatNumber(val, 0, 0)} mm³`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
