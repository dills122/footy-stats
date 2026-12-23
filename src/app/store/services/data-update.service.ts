import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, inject, signal } from '@angular/core';
import { environment } from '@env/environment';
import { lastValueFrom } from 'rxjs';
import type { ClubMetadataDocument } from '../club-metadata.models';
import type {
  DataBundleAssetManifest,
  DataBundleManifest,
  GitHubRelease,
  GitHubReleaseAsset,
  GitHubTree,
  GitHubTreeItem,
  InstalledDataBundle,
  SeasonsDocument,
} from './data-bundle.models';
import { DataLoaderService } from './hydrate-store-json';
import { compareReleaseTags, isNewerRelease, type Release } from './data-release';

type UpdateCheckStatus = 'idle' | 'checking' | 'available' | 'up-to-date' | 'error';
type UpdateInstallStatus = 'idle' | 'downloading' | 'verifying' | 'installed' | 'error';

export const DISMISSED_DATA_RELEASE_KEY = 'footy-stats-dismissed-data-release';
export const UPDATE_CHECK_KEY = 'footy-stats-release-check';
const CHECK_INTERVAL = 60 * 60 * 1000;

type CheckCache =
  | { until: number; limited: true }
  | { until: number; limited: false; activeVersion: string; release: Release | null };

function rateLimitReset(error: unknown): number | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const headers = error.headers;
  if (
    error.status !== 429 &&
    !(error.status === 403 && headers.get('X-RateLimit-Remaining') === '0')
  ) {
    return null;
  }
  const reset = Number(headers.get('X-RateLimit-Reset')) * 1000;
  const retryAfter = Number(headers.get('Retry-After')) * 1000;
  if (reset > Date.now()) return reset;
  return Date.now() + (retryAfter > 0 ? retryAfter : CHECK_INTERVAL);
}

@Injectable({ providedIn: 'root' })
export class DataUpdateService {
  private http = inject(HttpClient);
  private dataLoader = inject(DataLoaderService);
  private document = inject(DOCUMENT);
  private checkState = signal<UpdateCheckStatus>('idle');
  private installState = signal<UpdateInstallStatus>('idle');
  private latest = signal<DataBundleManifest | Release | null>(null);
  private cachedCheck = this.readCheck();
  private message = signal('');
  private dismissedVersion = signal(this.readDismissedVersion());

  readonly checkStatus = this.checkState.asReadonly();
  readonly installStatus = this.installState.asReadonly();
  readonly latestRelease = this.latest.asReadonly();
  readonly latestManifest = computed(() => {
    const release = this.latest();
    return release && 'assets' in release ? release : null;
  });
  readonly statusMessage = this.message.asReadonly();
  readonly activeDataInfo = this.dataLoader.activeDataInfo;
  readonly hasLocalOverride = computed(() => this.activeDataInfo()?.source === 'local-override');
  readonly updateAvailable = computed(() => {
    const active = this.activeDataInfo();
    const manifest = this.latest();
    return (
      this.checkState() === 'available' &&
      !!manifest &&
      !!active &&
      this.dismissedVersion() !== manifest.version &&
      isNewerRelease(manifest, active)
    );
  });

  async checkForUpdates(refresh = false): Promise<void> {
    if (this.checkState() === 'checking') return;
    const active = this.activeDataInfo();
    if (!environment.dataUpdates.githubLatestReleaseApiUrl || !active) {
      this.checkState.set('up-to-date');
      return;
    }

    this.message.set('');
    const cached = this.cachedCheck;
    if (cached && cached.until > Date.now()) {
      if (cached.limited) {
        this.showRateLimit(cached.until);
        return;
      }
      if (!refresh && cached.activeVersion === active.version) {
        const release = cached.release;
        if (!this.latestManifest()) this.latest.set(release);
        this.checkState.set(
          release && isNewerRelease(release, active) ? 'available' : 'up-to-date'
        );
        return;
      }
    }

    this.checkState.set('checking');
    this.latest.set(null);
    try {
      const manifest = await this.fetchLatestManifest();
      this.latest.set(manifest);

      this.saveCheck({
        until: Date.now() + CHECK_INTERVAL,
        limited: false,
        activeVersion: active.version,
        release: manifest && {
          version: manifest.version,
          generatedAt: manifest.generatedAt,
          gitSha: manifest.gitSha,
        },
      });
      this.checkState.set(
        manifest && isNewerRelease(manifest, active) ? 'available' : 'up-to-date'
      );
    } catch (error) {
      const until = rateLimitReset(error);
      if (until) {
        this.saveCheck({ until, limited: true });
        this.showRateLimit(until);
        return;
      }
      this.checkState.set('error');
      this.message.set('The update service is unavailable. You can keep browsing this archive.');
    }
  }

  private showRateLimit(until: number) {
    this.checkState.set('error');
    this.message.set(
      `Update checks are paused. Try again after ${new Date(until).toLocaleTimeString()}.`
    );
  }

  private saveCheck(check: CheckCache) {
    this.cachedCheck = check;
    try {
      this.document.defaultView?.localStorage.setItem(UPDATE_CHECK_KEY, JSON.stringify(check));
    } catch {
      // Keep this page's cache even when storage is blocked.
    }
  }

  private readCheck(): CheckCache | null {
    try {
      const text = this.document.defaultView?.localStorage.getItem(UPDATE_CHECK_KEY);
      if (!text) return null;
      const check: CheckCache = JSON.parse(text);
      if (!Number.isFinite(check.until) || check.until <= Date.now()) return null;
      if (check.limited) return check;
      // A cached offer is display-only. Never take download URLs or checksums from storage.
      if (check.release) {
        const { version, generatedAt, gitSha } = check.release;
        if (
          typeof version !== 'string' ||
          typeof generatedAt !== 'string' ||
          typeof gitSha !== 'string'
        )
          return null;
        check.release = { version, generatedAt, gitSha };
      }
      return check;
    } catch {
      return null;
    }
  }

  dismissAvailableUpdate() {
    const manifest = this.latest();
    if (manifest) {
      this.dismissedVersion.set(manifest.version);
      try {
        this.document.defaultView?.localStorage.setItem(
          DISMISSED_DATA_RELEASE_KEY,
          manifest.version
        );
      } catch {
        // A blocked storage write still dismisses the banner for this page.
      }
    }
  }

  private readDismissedVersion(): string | null {
    try {
      return this.document.defaultView?.localStorage.getItem(DISMISSED_DATA_RELEASE_KEY) ?? null;
    } catch {
      return null;
    }
  }

  async installLatestUpdate(): Promise<void> {
    if (!this.updateAvailable()) return;
    const version = this.latest()?.version;
    if (!this.latestManifest()) await this.checkForUpdates(true);
    const manifest = this.latestManifest();
    if (!manifest || manifest.version !== version || !this.updateAvailable()) {
      return;
    }

    try {
      this.installState.set('downloading');
      this.message.set('');

      const [seasonsText, clubMetadataText] = await Promise.all([
        this.downloadText(manifest.assets.seasons.url),
        this.downloadText(manifest.assets.clubMetadata.url),
      ]);

      this.installState.set('verifying');
      await Promise.all([
        this.verifyAssetIntegrity(seasonsText, manifest.assets.seasons, 'seasons.json'),
        this.verifyAssetIntegrity(
          clubMetadataText,
          manifest.assets.clubMetadata,
          'club-metadata.json'
        ),
      ]);

      const bundle: InstalledDataBundle = {
        manifest,
        seasonsDocument: JSON.parse(seasonsText) as SeasonsDocument,
        clubMetadataDocument: JSON.parse(clubMetadataText) as ClubMetadataDocument,
        installedAt: new Date().toISOString(),
      };

      await this.dataLoader.installOverride(bundle);
      this.installState.set('installed');
      this.checkState.set('up-to-date');
    } catch (error) {
      this.installState.set('error');
      this.message.set(error instanceof Error ? error.message : 'Could not update local data.');
    }
  }

  async clearLocalOverride(): Promise<void> {
    await this.dataLoader.clearOverrideAndReload();
    this.installState.set('idle');
    await this.checkForUpdates();
  }

  private async fetchLatestManifest(): Promise<DataBundleManifest | null> {
    const release = await lastValueFrom(
      this.http.get<GitHubRelease>(environment.dataUpdates.githubLatestReleaseApiUrl)
    );
    const active = this.activeDataInfo();
    if (!active) return null;
    const order = compareReleaseTags(release.tag_name, active.version);
    if (order !== null && order <= 0) return null;

    const manifestAsset = this.findManifestAsset(release.assets);
    if (manifestAsset) {
      return lastValueFrom(this.http.get<DataBundleManifest>(manifestAsset.browser_download_url));
    }

    return this.buildManifestFromReleaseAssets(release);
  }

  private findManifestAsset(assets: readonly GitHubReleaseAsset[]): GitHubReleaseAsset | null {
    return (
      assets.find((asset) => environment.dataUpdates.manifestAssetNames.includes(asset.name)) ??
      null
    );
  }

  private async buildManifestFromReleaseAssets(
    release: GitHubRelease
  ): Promise<DataBundleManifest> {
    const seasonsAsset = this.releaseAssetForDataSlot(
      release.assets,
      environment.dataUpdates.seasonsAssetNames,
      'season data'
    );
    const clubMetadataAsset = this.releaseAssetForDataSlot(
      release.assets,
      environment.dataUpdates.clubMetadataAssetNames,
      'club metadata'
    );
    const releaseTree = await this.fetchReleaseTree(release.tag_name);

    return {
      version: release.tag_name,
      generatedAt: release.published_at,
      gitSha: release.tag_name,
      assets: {
        seasons: this.rawAssetManifest(release.tag_name, releaseTree, seasonsAsset),
        clubMetadata: this.rawAssetManifest(release.tag_name, releaseTree, clubMetadataAsset),
      },
    };
  }

  private releaseAssetForDataSlot(
    assets: readonly GitHubReleaseAsset[],
    names: readonly string[],
    label: string
  ): GitHubReleaseAsset {
    const asset = assets.find((candidate) => names.includes(candidate.name));
    if (!asset) {
      throw new Error(`The latest data release is missing a supported ${label} file.`);
    }

    return asset;
  }

  private async fetchReleaseTree(tagName: string): Promise<GitHubTree> {
    const tree = await lastValueFrom(
      this.http.get<GitHubTree>(
        `${this.githubRepoApiUrl()}/git/trees/${encodeURIComponent(tagName)}?recursive=1`
      )
    );

    if (tree.truncated) {
      throw new Error('The latest data release tree is too large to verify in the browser.');
    }

    return tree;
  }

  private rawAssetManifest(
    tagName: string,
    releaseTree: GitHubTree,
    asset: GitHubReleaseAsset
  ): DataBundleAssetManifest {
    const rawPath = this.rawPathForReleaseAsset(asset.name);
    const treeItem = this.requiredTreeItem(releaseTree.tree, rawPath);

    return {
      url: this.rawGithubUrl(tagName, rawPath),
      gitBlobSha: treeItem.sha,
      size: treeItem.size ?? asset.size,
    };
  }

  private rawPathForReleaseAsset(assetName: string): string {
    const rawPath =
      environment.dataUpdates.rawAssetPathsByName[
        assetName as keyof typeof environment.dataUpdates.rawAssetPathsByName
      ];

    if (!rawPath) {
      throw new Error(
        `The latest data release does not define a browser-safe path for ${assetName}.`
      );
    }

    return rawPath;
  }

  private requiredTreeItem(tree: readonly GitHubTreeItem[], path: string): GitHubTreeItem {
    const item = tree.find((candidate) => candidate.type === 'blob' && candidate.path === path);
    if (!item) {
      throw new Error(`The latest data release is missing ${path}.`);
    }

    return item;
  }

  private rawGithubUrl(tagName: string, path: string): string {
    return `https://raw.githubusercontent.com/dills122/footy-data-kit/${encodeURIComponent(tagName)}/${path}`;
  }

  private downloadText(url: string): Promise<string> {
    return lastValueFrom(this.http.get(url, { responseType: 'text' }));
  }

  private async verifySha256(text: string, expected: string, label: string): Promise<void> {
    const actual = await this.sha256Hex(text);
    if (actual !== expected.toLowerCase()) {
      throw new Error(`${label} checksum mismatch.`);
    }
  }

  private async sha256Hex(text: string): Promise<string> {
    const bytes = new TextEncoder().encode(text);
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  private async verifyAssetIntegrity(
    text: string,
    asset: DataBundleAssetManifest,
    label: string
  ): Promise<void> {
    if (asset.sha256) {
      await this.verifySha256(text, asset.sha256, label);
      return;
    }

    if (asset.gitBlobSha) {
      await this.verifyGitBlobSha(text, asset.gitBlobSha, label);
      return;
    }

    throw new Error(`${label} is missing a verification checksum.`);
  }

  private async verifyGitBlobSha(text: string, expected: string, label: string): Promise<void> {
    const actual = await this.gitBlobSha(text);
    if (actual !== expected.toLowerCase()) {
      throw new Error(`${label} git blob checksum mismatch.`);
    }
  }

  private async gitBlobSha(text: string): Promise<string> {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(text);
    const prefix = encoder.encode(`blob ${bytes.length}\0`);
    const payload = new Uint8Array(prefix.length + bytes.length);
    payload.set(prefix);
    payload.set(bytes, prefix.length);
    const hash = await globalThis.crypto.subtle.digest('SHA-1', payload);
    return Array.from(new Uint8Array(hash))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }

  private githubRepoApiUrl(): string {
    return environment.dataUpdates.githubLatestReleaseApiUrl.replace(/\/releases\/latest$/, '');
  }
}
