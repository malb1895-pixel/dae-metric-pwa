import type { LocalFileEntry } from '../types/model';

// 1x1 neutral light-gray PNG data URI used offline when a referenced texture file was not provided
export const FALLBACK_OFFLINE_TEXTURE_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAoMBgQmS3jQAAAAASUVORK5CYII=';

const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'tga',
  'avif',
  'tif',
  'tiff'
]);

export function isImageFileName(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return false;
  return IMAGE_EXTENSIONS.has(fileName.slice(dot + 1).toLowerCase());
}

function normalizePath(raw: string): string {
  let clean = raw.trim();
  // Strip query or fragment
  const hashIdx = clean.indexOf('#');
  if (hashIdx >= 0) clean = clean.slice(0, hashIdx);
  const queryIdx = clean.indexOf('?');
  if (queryIdx >= 0) clean = clean.slice(0, queryIdx);

  // Decode URI components safely
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep original if malformed URI encoding
  }

  // Strip file:// or file:/// prefixes
  clean = clean.replace(/^file:\/\/\/?/i, '');
  // Normalize backslashes & leading ./
  clean = clean.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  return clean.toLowerCase();
}

function extractBasename(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx >= 0 ? normalizedPath.slice(idx + 1) : normalizedPath;
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export class LocalTextureResolver {
  private readonly byRelPath = new Map<string, File>();
  private readonly byBasename = new Map<string, File>();
  private readonly byStem = new Map<string, File>();
  private readonly objectUrls = new Map<File, string>();
  private readonly resolvedNames = new Set<string>();
  private readonly missingNames = new Set<string>();

  constructor(entries: LocalFileEntry[]) {
    for (const entry of entries) {
      if (!isImageFileName(entry.file.name)) continue;
      const rel = normalizePath(entry.relativePath || entry.file.name);
      const base = extractBasename(rel);
      const stem = stripExtension(base);

      if (!this.byRelPath.has(rel)) this.byRelPath.set(rel, entry.file);
      if (!this.byBasename.has(base)) this.byBasename.set(base, entry.file);
      if (!this.byStem.has(stem)) this.byStem.set(stem, entry.file);
    }
  }

  resolve(rawUrl: string): string {
    if (!rawUrl) return FALLBACK_OFFLINE_TEXTURE_DATA_URI;
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
      return trimmed;
    }

    const norm = normalizePath(trimmed);
    const base = extractBasename(norm);
    const stem = stripExtension(base);

    let matchedFile = this.byRelPath.get(norm);

    // Suffix match (e.g., DAE says "model/textures/brick.jpg", user uploaded "textures/brick.jpg")
    if (!matchedFile && norm.includes('/')) {
      for (const [relKey, file] of this.byRelPath.entries()) {
        if (norm.endsWith(`/${relKey}`) || relKey.endsWith(`/${norm}`)) {
          matchedFile = file;
          break;
        }
      }
    }

    if (!matchedFile) {
      matchedFile = this.byBasename.get(base) ?? this.byStem.get(stem);
    }

    if (matchedFile) {
      this.resolvedNames.add(base || matchedFile.name);
      let url = this.objectUrls.get(matchedFile);
      if (!url) {
        url = URL.createObjectURL(matchedFile);
        this.objectUrls.set(matchedFile, url);
      }
      return url;
    }

    this.missingNames.add(base || trimmed);
    return FALLBACK_OFFLINE_TEXTURE_DATA_URI;
  }

  get resolvedCount(): number {
    return this.resolvedNames.size;
  }

  get missingTextures(): string[] {
    return Array.from(this.missingNames).sort();
  }

  dispose(): void {
    for (const url of this.objectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls.clear();
  }
}
