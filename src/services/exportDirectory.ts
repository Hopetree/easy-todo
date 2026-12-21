const DB_NAME = 'easy-todo-file-handles';
const STORE_NAME = 'handles';
const EXPORT_DIRECTORY_KEY = 'default-export-directory';

export type DefaultDirectorySaveResult = 'saved' | 'canceled' | 'fallback';

export interface DefaultDirectorySaveOptions {
  fileName: string;
  content: string;
  mimeType: string;
  extension: string;
}

// 仅 Chromium 系浏览器支持 File System Access API 的目录选择与保存框
export function isExportDirectorySupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function' &&
    typeof window.showSaveFilePicker === 'function'
  );
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('打开本地目录设置存储失败'));
  });
  return dbPromise;
}

export async function getDefaultExportDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb();
    return await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(EXPORT_DIRECTORY_KEY);
      request.onsuccess = () =>
        resolve((request.result as FileSystemDirectoryHandle | undefined) ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setDefaultExportDirectory(
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, EXPORT_DIRECTORY_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('保存默认导出目录失败'));
  });
}

export async function clearDefaultExportDirectory(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(EXPORT_DIRECTORY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // 忽略清理失败
  }
}

export async function pickDefaultExportDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = window.showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('当前浏览器不支持选择默认导出目录');
  }

  const handle = await picker({
    id: 'easy-todo-export-directory',
    mode: 'readwrite',
    startIn: 'downloads',
  });
  await setDefaultExportDirectory(handle);
  return handle;
}

async function ensureDirectoryPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  if (
    typeof handle.queryPermission !== 'function' ||
    typeof handle.requestPermission !== 'function'
  ) {
    return true;
  }

  try {
    const state = await handle.queryPermission({ mode: 'readwrite' });
    if (state === 'granted') return true;
    if (state === 'denied') return false;
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

// 已设置默认导出目录时，在保存框中使用该目录作为起始位置并写入文件
export async function saveFileWithDefaultDirectory(
  options: DefaultDirectorySaveOptions,
): Promise<DefaultDirectorySaveResult> {
  if (!isExportDirectorySupported()) return 'fallback';

  const directory = await getDefaultExportDirectory();
  if (!directory) return 'fallback';

  try {
    if (!(await ensureDirectoryPermission(directory))) return 'fallback';

    const picker = window.showSaveFilePicker;
    if (typeof picker !== 'function') return 'fallback';

    const fileHandle = await picker({
      startIn: directory,
      suggestedName: options.fileName,
      types: [
        {
          description: '导出文件',
          accept: { [options.mimeType]: [options.extension] },
        },
      ],
    });

    const writable = await fileHandle.createWritable();
    try {
      await writable.write(options.content);
    } finally {
      await writable.close();
    }
    return 'saved';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      return 'canceled';
    }
    console.warn('[easy-todo] 使用默认导出目录失败，回退到浏览器默认下载:', e);
    return 'fallback';
  }
}
