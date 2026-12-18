import type { LocalFileEntry } from '../types/model';
import { isImageFileName } from './textureResolver';

export function normalizeFileList(fileList: FileList | File[]): LocalFileEntry[] {
  const arr = Array.from(fileList);
  return arr.map((file) => {
    const withRel = file as File & { webkitRelativePath?: string };
    const relativePath =
      withRel.webkitRelativePath && withRel.webkitRelativePath.length > 0
        ? withRel.webkitRelativePath
        : file.name;
    return { file, relativePath };
  });
}

async function readEntryRecursively(
  entry: FileSystemEntry,
  parentPath = ''
): Promise<LocalFileEntry[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const relativePath = parentPath ? `${parentPath}/${file.name}` : file.name;
    return [{ file, relativePath }];
  }

  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const collected: FileSystemEntry[] = [];

    // readEntries may return batches of 100 items
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (batch.length === 0) break;
      collected.push(...batch);
    }

    const nextParent = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const nested = await Promise.all(
      collected.map((child) => readEntryRecursively(child, nextParent))
    );
    return nested.flat();
  }

  return [];
}

export async function extractDroppedFiles(
  dataTransfer: DataTransfer
): Promise<LocalFileEntry[]> {
  const items = Array.from(dataTransfer.items || []);
  const hasWebkitEntries = items.some(
    (item) => typeof item.webkitGetAsEntry === 'function'
  );

  if (hasWebkitEntries) {
    const results: LocalFileEntry[] = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry();
      if (entry) {
        results.push(...(await readEntryRecursively(entry)));
      } else {
        const file = item.getAsFile();
        if (file) results.push({ file, relativePath: file.name });
      }
    }
    if (results.length > 0) return results;
  }

  return normalizeFileList(dataTransfer.files);
}

export interface PartitionedImportFiles {
  daeFiles: LocalFileEntry[];
  textureFiles: LocalFileEntry[];
}

export function partitionImportFiles(
  entries: LocalFileEntry[]
): PartitionedImportFiles {
  const daeFiles: LocalFileEntry[] = [];
  const textureFiles: LocalFileEntry[] = [];

  for (const entry of entries) {
    const lower = entry.file.name.toLowerCase();
    if (lower.endsWith('.dae')) {
      daeFiles.push(entry);
    } else if (isImageFileName(entry.file.name)) {
      textureFiles.push(entry);
    }
  }

  return { daeFiles, textureFiles };
}
