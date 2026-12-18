import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_OFFLINE_TEXTURE_DATA_URI,
  LocalTextureResolver
} from '../core/textureResolver';

describe('LocalTextureResolver', () => {
  let blobCount = 0;

  beforeEach(() => {
    blobCount = 0;
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => `blob:offline-${++blobCount}`),
      revokeObjectURL: vi.fn()
    });
  });

  it('resolves relative paths, Windows backslashes, URI-encoded names, and basename fallbacks', () => {
    const texA = new File(['a'], 'Wood Oak.jpg', { type: 'image/jpeg' });
    const texB = new File(['b'], 'brick_wall.png', { type: 'image/png' });

    const resolver = new LocalTextureResolver([
      { file: texA, relativePath: 'model/textures/Wood Oak.jpg' },
      { file: texB, relativePath: 'brick_wall.png' }
    ]);

    expect(resolver.resolve('model/textures/Wood%20Oak.jpg')).toBe(
      'blob:offline-1'
    );
    expect(resolver.resolve('file:///C:\\Exports\\Model\\brick_wall.png')).toBe(
      'blob:offline-2'
    );
    expect(resolver.resolvedCount).toBe(2);
    expect(resolver.missingTextures).toEqual([]);

    resolver.dispose();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('returns inline fallback data URI when texture is missing so zero network calls occur', () => {
    const resolver = new LocalTextureResolver([]);
    const resolved = resolver.resolve('textures/missing_tile.jpg');
    expect(resolved).toBe(FALLBACK_OFFLINE_TEXTURE_DATA_URI);
    expect(resolver.missingTextures).toEqual(['missing_tile.jpg']);
  });
});
