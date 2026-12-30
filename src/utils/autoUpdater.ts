import {
  APP_BUILD,
  APP_VERSION,
  DEFAULT_GITHUB_REPO,
  VersionManifest,
  compareSemver,
  normalizeVersion,
} from '../config/version';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'updating'
  | 'offline'
  | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  currentBuild: number;
  latestVersion: string | null;
  releaseNotes: string | null;
  releaseUrl: string | null;
  lastCheckedAt: number | null;
  source: 'local' | 'github' | null;
  error: string | null;
}

const LAST_UPDATED_KEY = 'ignis-just-updated-version';
const RELOAD_GUARD_KEY = 'ignis-update-reload-guard';
const RELOAD_COOLDOWN_MS = 90 * 1000;

export function sanitizeGithubRepo(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!trimmed) return '';
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed) ? trimmed : '';
}

export function consumeJustUpdatedNotice(): string | null {
  try {
    const ver = localStorage.getItem(LAST_UPDATED_KEY);
    if (!ver) return null;
    localStorage.removeItem(LAST_UPDATED_KEY);
    return ver;
  } catch {
    return null;
  }
}

function canAutoReloadFor(version: string): boolean {
  try {
    const raw = sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { version?: string; ts?: number };
      if (
        parsed.version === version &&
        typeof parsed.ts === 'number' &&
        Date.now() - parsed.ts < RELOAD_COOLDOWN_MS
      ) {
        return false;
      }
    }
    sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({ version, ts: Date.now() })
    );
    return true;
  } catch {
    return true;
  }
}

async function fetchLocalManifest(): Promise<VersionManifest | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<VersionManifest>;
    if (!data || typeof data.version !== 'string') return null;
    return {
      version: normalizeVersion(data.version),
      build: typeof data.build === 'number' ? data.build : undefined,
      channel: data.channel,
      releaseDate: data.releaseDate,
      releaseNotes: data.releaseNotes,
      githubRepo: data.githubRepo,
    };
  } catch {
    return null;
  }
}

async function fetchGithubLatestRelease(repo: string): Promise<VersionManifest | null> {
  const cleanRepo = sanitizeGithubRepo(repo);
  if (!cleanRepo) return null;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${cleanRepo}/releases/latest`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };
    if (!data?.tag_name) return null;
    const apkAsset = data.assets?.find((a) =>
      typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
    );
    return {
      version: normalizeVersion(data.tag_name),
      releaseDate: data.published_at?.slice(0, 10),
      releaseNotes: data.body?.trim() || 'New Ignis Launcher release available on GitHub.',
      releaseUrl: data.html_url,
      githubRepo: cleanRepo,
      apkUrl: apkAsset?.browser_download_url,
    };
  } catch {
    return null;
  }
}

export async function clearCachesAndUpdateSw(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'IGNIS_CLEAR_AND_RELOAD' });
        } else if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({
            type: 'IGNIS_CLEAR_AND_RELOAD',
          });
        }
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Ignore cache API restrictions
  }
}

export interface CheckOptions {
  githubRepo?: string;
  autoApply?: boolean;
  onApplying?: (nextVersion: string) => void;
}

export async function checkForLauncherUpdate(
  options: CheckOptions = {}
): Promise<UpdateState> {
  const checkedAt = Date.now();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD,
      latestVersion: null,
      releaseNotes: null,
      releaseUrl: null,
      lastCheckedAt: checkedAt,
      source: null,
      error: null,
    };
  }

  const localManifest = await fetchLocalManifest();
  const effectiveRepo = sanitizeGithubRepo(
    options.githubRepo || localManifest?.githubRepo || DEFAULT_GITHUB_REPO
  );

  const githubManifest = effectiveRepo
    ? await fetchGithubLatestRelease(effectiveRepo)
    : null;

  // Prefer whichever remote manifest has the higher semantic version
  let candidate: VersionManifest | null = null;
  let source: 'local' | 'github' | null = null;

  if (localManifest && githubManifest) {
    if (compareSemver(githubManifest.version, localManifest.version) > 0) {
      candidate = githubManifest;
      source = 'github';
    } else {
      candidate = localManifest;
      source = 'local';
    }
  } else if (githubManifest) {
    candidate = githubManifest;
    source = 'github';
  } else if (localManifest) {
    candidate = localManifest;
    source = 'local';
  }

  if (!candidate) {
    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD,
      latestVersion: APP_VERSION,
      releaseNotes: null,
      releaseUrl: null,
      lastCheckedAt: checkedAt,
      source: null,
      error: null,
    };
  }

  const hasNewerVersion =
    compareSemver(candidate.version, APP_VERSION) > 0 ||
    (source === 'local' &&
      compareSemver(candidate.version, APP_VERSION) === 0 &&
      typeof candidate.build === 'number' &&
      candidate.build > APP_BUILD);

  if (!hasNewerVersion) {
    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD,
      latestVersion: candidate.version,
      releaseNotes: candidate.releaseNotes || null,
      releaseUrl: candidate.releaseUrl || null,
      lastCheckedAt: checkedAt,
      source,
      error: null,
    };
  }

  // Automatically download & apply update with zero clicks required
  if (options.autoApply !== false) {
    options.onApplying?.(candidate.version);
    await clearCachesAndUpdateSw();

    try {
      localStorage.setItem(LAST_UPDATED_KEY, candidate.version);
    } catch {
      // Ignore storage restrictions
    }

    if (canAutoReloadFor(candidate.version)) {
      window.setTimeout(() => {
        window.location.reload();
      }, 1400);
    }

    return {
      status: 'updating',
      currentVersion: APP_VERSION,
      currentBuild: APP_BUILD,
      latestVersion: candidate.version,
      releaseNotes: candidate.releaseNotes || null,
      releaseUrl: candidate.releaseUrl || null,
      lastCheckedAt: checkedAt,
      source,
      error: null,
    };
  }

  return {
    status: 'updating',
    currentVersion: APP_VERSION,
    currentBuild: APP_BUILD,
    latestVersion: candidate.version,
    releaseNotes: candidate.releaseNotes || null,
    releaseUrl: candidate.releaseUrl || null,
    lastCheckedAt: checkedAt,
    source,
    error: null,
  };
}

export function createInitialUpdateState(): UpdateState {
  return {
    status: 'idle',
    currentVersion: APP_VERSION,
    currentBuild: APP_BUILD,
    latestVersion: null,
    releaseNotes: null,
    releaseUrl: null,
    lastCheckedAt: null,
    source: null,
    error: null,
  };
}
