import type { LocalFileEntry, SavedModelSummary } from '../types/model';

const DB_NAME = 'dae-metric-history-db';
const DB_VERSION = 1;
const STORE_NAME = 'models';
const MAX_HISTORY_ITEMS = 15;

interface StoredTextureEntry {
  relativePath: string;
  name: string;
  type: string;
  blob: Blob;
}

interface StoredModelRecord extends SavedModelSummary {
  xmlText: string;
  textures: StoredTextureEntry[];
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function toSummary(rec: StoredModelRecord): SavedModelSummary {
  return {
    id: rec.id,
    fileName: rec.fileName,
    importedAt: rec.importedAt,
    lastOpenedAt: rec.lastOpenedAt,
    fileSizeBytes: rec.fileSizeBytes,
    textureCount: rec.textureCount
  };
}

export async function listModelHistory(): Promise<SavedModelSummary[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openDb();
    const records = await new Promise<StoredModelRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredModelRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .map(toSummary)
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  } catch {
    return [];
  }
}

export async function getMostRecentHistoryId(): Promise<string | null> {
  const list = await listModelHistory();
  return list.length > 0 ? list[0].id : null;
}

export async function saveModelToHistory(
  daeFile: File,
  xmlText: string,
  textureEntries: LocalFileEntry[]
): Promise<SavedModelSummary | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const existingAll = await new Promise<StoredModelRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredModelRecord[]) || []);
      req.onerror = () => reject(req.error);
    });

    const now = Date.now();
    const match = existingAll.find(
      (r) => r.fileName === daeFile.name && r.fileSizeBytes === daeFile.size
    );
    const id = match?.id || `dae-${now}-${Math.random().toString(36).slice(2, 8)}`;

    const textures: StoredTextureEntry[] = textureEntries.map((entry) => ({
      relativePath: entry.relativePath,
      name: entry.file.name,
      type: entry.file.type || 'application/octet-stream',
      blob: entry.file
    }));

    const record: StoredModelRecord = {
      id,
      fileName: daeFile.name,
      importedAt: match?.importedAt ?? now,
      lastOpenedAt: now,
      fileSizeBytes: daeFile.size,
      textureCount: textures.length,
      xmlText,
      textures
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);

      // Prune oldest items beyond MAX_HISTORY_ITEMS
      const others = existingAll
        .filter((r) => r.id !== id)
        .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
      for (const old of others.slice(MAX_HISTORY_ITEMS - 1)) {
        store.delete(old.id);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();
    return toSummary(record);
  } catch {
    return null;
  }
}

export async function getModelFromHistory(id: string): Promise<{
  summary: SavedModelSummary;
  xmlText: string;
  textureEntries: LocalFileEntry[];
} | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const record = await new Promise<StoredModelRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredModelRecord | undefined);
      req.onerror = () => reject(req.error);
    });

    if (!record) {
      db.close();
      return null;
    }

    const updated: StoredModelRecord = {
      ...record,
      lastOpenedAt: Date.now()
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    db.close();

    const textureEntries: LocalFileEntry[] = (record.textures || []).map((tex) => ({
      file: new File([tex.blob], tex.name, { type: tex.type }),
      relativePath: tex.relativePath
    }));

    return {
      summary: toSummary(updated),
      xmlText: record.xmlText,
      textureEntries
    };
  } catch {
    return null;
  }
}

export async function deleteModelFromHistory(id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function clearModelHistory(): Promise<void> {
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage cleanup errors
  }
}
