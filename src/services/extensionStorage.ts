import { browser } from 'wxt/browser';
import type { AppData, BackupMeta } from '@/types';

// chrome.storage.local 中保存的数据 key
export const DATA_STORAGE_KEY = 'easy-todo-data';
export const BACKUP_META_KEY = 'easy-todo-auto-backup-meta';

// ============================================================
// 数据镜像（localStorage → chrome.storage.local）
// 背景 service worker 无法读取扩展页面的 localStorage，需同步一份到 storage.local
// ============================================================
export function mirrorDataToExtensionStorage(data: AppData): void {
  try {
    const storageArea = browser?.storage?.local;
    if (!storageArea?.set) return;
    void Promise.resolve(storageArea.set({ [DATA_STORAGE_KEY]: data })).catch((e: unknown) => {
      console.warn('[easy-todo] 同步数据到扩展存储失败:', e);
    });
  } catch (e) {
    console.warn('[easy-todo] 同步数据到扩展存储失败:', e);
  }
}

export async function getStoredData(): Promise<AppData | null> {
  try {
    const result = await browser.storage.local.get(DATA_STORAGE_KEY);
    return (result?.[DATA_STORAGE_KEY] as AppData | undefined) ?? null;
  } catch (e) {
    console.warn('[easy-todo] 读取扩展存储数据失败:', e);
    return null;
  }
}

// ============================================================
// 自动备份状态
// ============================================================
export async function getBackupMeta(): Promise<BackupMeta | null> {
  try {
    const result = await browser.storage.local.get(BACKUP_META_KEY);
    return (result?.[BACKUP_META_KEY] as BackupMeta | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function setBackupMeta(meta: BackupMeta): Promise<void> {
  try {
    await browser.storage.local.set({ [BACKUP_META_KEY]: meta });
  } catch (e) {
    console.warn('[easy-todo] 保存备份状态失败:', e);
  }
}

export function onBackupMetaChanged(listener: (meta: BackupMeta | null) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local' || !changes[BACKUP_META_KEY]) return;
    listener((changes[BACKUP_META_KEY].newValue as BackupMeta | undefined) ?? null);
  };
  browser.storage.onChanged.addListener(handler);
  return () => {
    browser.storage.onChanged.removeListener(handler);
  };
}
