import type { DataBundleManifest } from './data-bundle.models';

export type Release = Pick<DataBundleManifest, 'version' | 'generatedAt' | 'gitSha'>;

/** Release tags take precedence over timestamps, which can refer to different build steps. */
export function compareReleaseTags(candidate: string, active: string): number | null {
  if (candidate === active) return 0;
  const tag = /^v?(\d+)\.(\d+)\.(\d+)$/;
  const next = tag.exec(candidate);
  const current = tag.exec(active);
  if (!next || !current) return null;
  return (
    Number(next[1]) - Number(current[1]) ||
    Number(next[2]) - Number(current[2]) ||
    Number(next[3]) - Number(current[3])
  );
}

export function isNewerRelease(candidate: Release, active: Release): boolean {
  const order = compareReleaseTags(candidate.version, active.version);
  if (order !== null) return order > 0;
  if (candidate.gitSha && candidate.gitSha === active.gitSha) return false;
  return Date.parse(candidate.generatedAt) > Date.parse(active.generatedAt);
}
