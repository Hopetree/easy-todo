import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import type { AppData } from '@/types';
import { DATA_STORAGE_KEY, getStoredData } from '@/services/extensionStorage';
import { initDownloadFilenameDeterminer } from '@/services/backupDownload';
import {
  AUTO_BACKUP_ALARM_NAME,
  BACKUP_IF_DUE_MESSAGE,
  BACKUP_NOW_MESSAGE,
  performBackup,
  recordBackupError,
  runBackupIfDue,
  runScheduledBackup,
  syncAutoBackupAlarm,
} from '@/services/backup';

export default defineBackground(() => {
  initDownloadFilenameDeterminer();

  const syncAndCatchUp = () => {
    void syncAutoBackupAlarm().then(() => runBackupIfDue());
  };

  browser.runtime.onInstalled.addListener(syncAndCatchUp);
  browser.runtime.onStartup.addListener(syncAndCatchUp);

  // 仅在自动备份配置变化时重排定时任务，避免普通数据保存重置 alarm
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const change = changes[DATA_STORAGE_KEY];
    if (!change) return;

    const prev = (change.oldValue as AppData | undefined)?.settings;
    const next = (change.newValue as AppData | undefined)?.settings;
    if (
      prev?.autoBackupEnabled !== next?.autoBackupEnabled ||
      prev?.autoBackupFrequency !== next?.autoBackupFrequency
    ) {
      void syncAutoBackupAlarm();
    }
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === AUTO_BACKUP_ALARM_NAME) {
      void runScheduledBackup();
    }
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = (message as { type?: string } | null)?.type;

    if (type === BACKUP_NOW_MESSAGE) {
      const data = (message as { data?: AppData }).data;
      void (async () => {
        const targetData = data ?? (await getStoredData());
        if (!targetData) {
          const meta = await recordBackupError('未找到可备份的数据', 'manual');
          sendResponse(meta);
          return;
        }
        const meta = await performBackup(targetData, 'manual');
        sendResponse(meta);
      })();
      return true;
    }

    if (type === BACKUP_IF_DUE_MESSAGE) {
      const data = (message as { data?: AppData }).data;
      void (async () => {
        await runBackupIfDue(data ?? null);
        sendResponse({ ok: true });
      })();
      return true;
    }

    return;
  });

  void syncAutoBackupAlarm();
});
