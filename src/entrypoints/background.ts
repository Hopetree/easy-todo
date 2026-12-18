import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import type { AppData } from '@/types';
import { DATA_STORAGE_KEY } from '@/services/extensionStorage';
import {
  AUTO_BACKUP_ALARM_NAME,
  runBackupIfDue,
  runScheduledBackup,
  syncAutoBackupAlarm,
} from '@/services/backup';

export default defineBackground(() => {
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

  void syncAutoBackupAlarm();
});
