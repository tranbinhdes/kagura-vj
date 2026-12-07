// Automatic GitHub Releases update checker for KAGURA VJ (MIT License · 100% Free Forever)
export const APP_VERSION = '2.5.2';
export const GITHUB_REPO_URL = 'https://github.com/tranbinhdes/kagura-vj';
export const GITHUB_RELEASES_URL = 'https://github.com/tranbinhdes/kagura-vj/releases';
export const GITHUB_LATEST_API = 'https://api.github.com/repos/tranbinhdes/kagura-vj/releases/latest';

export type UpdateCheckStatus = 'idle' | 'checking' | 'update_available' | 'up_to_date' | 'offline';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  releaseName: string;
  publishedAt?: string;
}

/**
 * Compares two SemVer strings (e.g. "v2.6.0" vs "2.5.2").
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const clean = v.trim().replace(/^v/i, '').split('-')[0] ?? '';
    const parts = clean.split('.').map((n) => {
      const parsed = Number.parseInt(n, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    });
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };
  const [a0, a1, a2] = parse(a);
  const [b0, b1, b2] = parse(b);
  if (a0 !== b0) return a0 - b0;
  if (a1 !== b1) return a1 - b1;
  return a2 - b2;
}

/**
 * Queries GitHub Releases API for the latest published version of KAGURA VJ.
 * Silently resolves to `{ status: 'offline' }` when offline or rate-limited so live sets are never disrupted.
 */
export async function checkLatestRelease(timeoutMs = 5500): Promise<UpdateCheckResult> {
  const fallback: UpdateCheckResult = {
    status: 'offline',
    currentVersion: APP_VERSION,
    latestVersion: APP_VERSION,
    releaseUrl: GITHUB_RELEASES_URL,
    releaseName: `KAGURA VJ v${APP_VERSION}`
  };

  if (typeof fetch !== 'function') return fallback;

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;

  try {
    const res = await fetch(GITHUB_LATEST_API, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json'
      },
      cache: 'no-store',
      signal: ctrl?.signal
    });
    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      html_url?: string;
      published_at?: string;
      draft?: boolean;
      prerelease?: boolean;
    };
    if (!data || typeof data.tag_name !== 'string' || !data.tag_name.trim()) {
      return fallback;
    }

    const latestVersion = data.tag_name.trim().replace(/^v/i, '');
    const releaseUrl =
      typeof data.html_url === 'string' && data.html_url.startsWith(GITHUB_REPO_URL)
        ? data.html_url
        : GITHUB_RELEASES_URL;
    const releaseName =
      typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : `KAGURA VJ v${latestVersion}`;

    const isNewer = compareSemver(latestVersion, APP_VERSION) > 0;
    return {
      status: isNewer ? 'update_available' : 'up_to_date',
      currentVersion: APP_VERSION,
      latestVersion,
      releaseUrl,
      releaseName,
      publishedAt: typeof data.published_at === 'string' ? data.published_at : undefined
    };
  } catch {
    return fallback;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}
