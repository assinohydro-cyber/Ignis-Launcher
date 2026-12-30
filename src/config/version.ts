export const APP_VERSION = '1.0.0';
export const APP_BUILD = 100;
export const APP_CHANNEL = 'stable';

export const DEFAULT_GITHUB_REPO: string =
  (import.meta.env.VITE_GITHUB_REPO as string | undefined)?.trim() || '';

export interface VersionManifest {
  version: string;
  build?: number;
  channel?: string;
  releaseDate?: string;
  releaseNotes?: string;
  releaseUrl?: string;
  githubRepo?: string;
  apkUrl?: string;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

/**
 * Compares two semantic version strings (e.g. "1.2.0" vs "1.1.9").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const partsA = normalizeVersion(a)
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const partsB = normalizeVersion(b)
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);

  const len = Math.max(partsA.length, partsB.length, 3);
  for (let i = 0; i < len; i++) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function formatVersionLabel(version = APP_VERSION, build = APP_BUILD): string {
  return `v${normalizeVersion(version)} (build ${build})`;
}
