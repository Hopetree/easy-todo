import { browser } from 'wxt/browser';
import type { AppData, AutoBackupFrequency, BackupMeta, BackupTrigger } from '@/types';
import { DEFAULT_AUTO_BACKUP_PATH, DEFAULT_SETTINGS } from '@/types';
import { getBackupMeta, getStoredData, setBackupMeta } from '@/services/extensionStorage';
import { downloadBackupFile } from '@/services/backupDownload';

export const AUTO_BACKUP_ALARM_NAME = 'easy-todo-auto-backup';
export const AUTO_BACKUP_PATH = DEFAULT_AUTO_BACKUP_PATH;
export const BACKUP_NOW_MESSAGE = 'easy-todo-backup-now';
export const BACKUP_IF_DUE_MESSAGE = 'easy-todo-backup-if-due';

// 校验并规范化相对下载目录的备份路径；不合法返回错误提示，合法返回 null
export function getAutoBackupPathError(input: string): string | null {
  const raw = input.trim().replace(/\\/g, '/');
  if (!raw) return '请输入备份文件路径';
  if (raw.startsWith('/')) return '必须是相对下载目录的路径，不能以 / 开头';
  if (/^[a-zA-Z]:/.test(raw)) return '不支持绝对路径或盘符';
  if (raw.endsWith('/')) return '请填写完整的文件名';

  const segments = raw.split('/').filter(Boolean);
  if (segments.length === 0) return '请输入有效的备份文件路径';

  for (const segment of segments) {
    if (segment === '.' || segment === '..') return '路径不能包含 . 或 ..';
    if (segment.startsWith('.') || segment.endsWith('.')) return '路径片段不能以 . 开头或结尾';
    if (/[<>:"|?*\u0000-\u001f]/.test(segment)) return '路径包含不支持的字符';
  }
  return null;
}

export function normalizeAutoBackupPath(input: string): string | null {
  if (getAutoBackupPathError(input)) return null;
  return input.trim().replace(/\\/g, '/').split('/').filter(Boolean).join('/');
}

// 判断是否已有用户录入的数据：默认只有「默认列表」且无任务时视为空数据
export function hasBackupData(data: AppData): boolean {
  if (data.tasks.length > 0) return true;
  if (data.lists.length > 1) return true;
  const list = data.lists[0];
  if (!list) return false;
  return list.name !== '默认列表' || list.color !== '#3b82f6';
}

const FREQUENCY_MINUTES: Record<AutoBackupFrequency, number> = {
  hourly: 60,
  daily: 1440,
  weekly: 10080,
};

export function getBackupIntervalMinutes(frequency: AutoBackupFrequency): number {
  return FREQUENCY_MINUTES[frequency] ?? FREQUENCY_MINUTES.daily;
}

let backupInFlight: Promise<BackupMeta> | null = null;

async function executeBackup(data: AppData, trigger: BackupTrigger): Promise<BackupMeta> {
  const startedAt = new Date().toISOString();
  const configuredPath = data.settings?.autoBackupPath ?? AUTO_BACKUP_PATH;
  const normalizedPath = normalizeAutoBackupPath(configuredPath);
  let meta: BackupMeta;

  try {
    if (!normalizedPath) {
      throw new Error('自动备份路径无效，请使用相对于下载目录的路径');
    }

    const payload = JSON.stringify({ ...data, exportedAt: startedAt }, null, 2);
    const result = await downloadBackupFile(payload, normalizedPath);

    if (result.ok) {
      meta = {
        lastBackupAt: new Date().toISOString(),
        lastStatus: 'success',
        trigger,
        path: normalizedPath,
        filename: result.filename,
        downloadId: result.downloadId,
      };
    } else {
      meta = {
        lastBackupAt: new Date().toISOString(),
        lastStatus: 'error',
        lastError: result.error ?? '下载失败',
        trigger,
        path: normalizedPath,
        filename: result.filename,
        downloadId: result.downloadId,
      };
    }
  } catch (e) {
    meta = {
      lastBackupAt: new Date().toISOString(),
      lastStatus: 'error',
      lastError: e instanceof Error ? e.message : String(e),
      trigger,
      path: normalizedPath ?? configuredPath,
    };
  }

  await setBackupMeta(meta);
  return meta;
}

export async function recordBackupError(
  error: string,
  trigger: BackupTrigger,
  path?: string,
): Promise<BackupMeta> {
  const meta: BackupMeta = {
    lastBackupAt: new Date().toISOString(),
    lastStatus: 'error',
    lastError: error,
    trigger,
    path,
  };
  await setBackupMeta(meta);
  return meta;
}

// 同一时间只执行一个备份，避免快速切换设置/手动点击时重复下载
export function performBackup(data: AppData, trigger: BackupTrigger): Promise<BackupMeta> {
  if (backupInFlight) return backupInFlight;

  backupInFlight = executeBackup(data, trigger).finally(() => {
    backupInFlight = null;
  });
  return backupInFlight;
}

export async function requestManualBackup(data: AppData): Promise<BackupMeta> {
  // 页面具备 Blob 能力但浏览器不支持 offscreen（如 Firefox/旧 Chromium）时直接页面内 blob 下载
  if (typeof URL.createObjectURL === 'function' && !browser.offscreen) {
    return performBackup(data, 'manual');
  }

  try {
    const response = (await browser.runtime.sendMessage({
      type: BACKUP_NOW_MESSAGE,
      data,
    })) as BackupMeta | undefined;

    if (response && typeof response.lastStatus === 'string') {
      return response;
    }
  } catch (e) {
    console.warn('[easy-todo] 后台立即备份失败，改为页面内执行:', e);
  }

  return performBackup(data, 'manual');
}

export async function requestBackupIfDue(data: AppData): Promise<void> {
  if (typeof URL.createObjectURL === 'function' && !browser.offscreen) {
    await runBackupIfDue(data);
    return;
  }

  try {
    await browser.runtime.sendMessage({
      type: BACKUP_IF_DUE_MESSAGE,
      data,
    });
  } catch (e) {
    console.warn('[easy-todo] 后台补备份请求失败，改为页面内执行:', e);
    await runBackupIfDue(data);
  }
}

export async function syncAutoBackupAlarm(dataOverride?: AppData | null): Promise<void> {
  try {
    const data = dataOverride ?? await getStoredData();
    const enabled = data?.settings?.autoBackupEnabled ?? DEFAULT_SETTINGS.autoBackupEnabled;

    if (!enabled) {
      await browser.alarms.clear(AUTO_BACKUP_ALARM_NAME);
      return;
    }

    const frequency = data?.settings?.autoBackupFrequency ?? DEFAULT_SETTINGS.autoBackupFrequency;
    const periodInMinutes = getBackupIntervalMinutes(frequency);
    const existing = await browser.alarms.get(AUTO_BACKUP_ALARM_NAME);

    if (!existing || existing.periodInMinutes !== periodInMinutes) {
      await browser.alarms.create(AUTO_BACKUP_ALARM_NAME, { periodInMinutes });
    }
  } catch (e) {
    console.warn('[easy-todo] 同步自动备份定时任务失败:', e);
  }
}

export async function runScheduledBackup(): Promise<void> {
  try {
    const data = await getStoredData();
    if (!data) return;

    const enabled = data.settings?.autoBackupEnabled ?? DEFAULT_SETTINGS.autoBackupEnabled;
    if (!enabled) {
      await browser.alarms.clear(AUTO_BACKUP_ALARM_NAME);
      return;
    }

    // 默认空数据不执行自动备份，手动备份不受影响
    if (!hasBackupData(data)) return;

    await performBackup(data, 'alarm');
  } catch (e) {
    console.warn('[easy-todo] 自动备份执行失败:', e);
    await recordBackupError(e instanceof Error ? e.message : String(e), 'alarm');
  }
}

// 浏览器启动、扩展安装/更新或开启自动备份时检查是否有过期备份需要补一次
export async function runBackupIfDue(dataOverride?: AppData | null): Promise<void> {
  try {
    const data = dataOverride ?? await getStoredData();
    if (!data) return;

    const enabled = data.settings?.autoBackupEnabled ?? DEFAULT_SETTINGS.autoBackupEnabled;
    if (!enabled) return;

    // 默认空数据不执行自动备份，手动备份不受影响
    if (!hasBackupData(data)) return;

    const frequency = data.settings?.autoBackupFrequency ?? DEFAULT_SETTINGS.autoBackupFrequency;
    const intervalMs = getBackupIntervalMinutes(frequency) * 60 * 1000;
    const meta = await getBackupMeta();
    const lastTime = meta?.lastBackupAt ? Date.parse(meta.lastBackupAt) : NaN;

    if (Number.isFinite(lastTime) && Date.now() - lastTime < intervalMs) return;
    await performBackup(data, 'alarm');
  } catch (e) {
    console.warn('[easy-todo] 检查补备份失败:', e);
    await recordBackupError(e instanceof Error ? e.message : String(e), 'alarm');
  }
}
