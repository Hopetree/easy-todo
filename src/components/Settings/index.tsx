import { useEffect, useState } from 'react';
import type { AppSettings, AutoBackupFrequency, BackupMeta } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import { getBackupMeta, onBackupMetaChanged } from '@/services/extensionStorage';
import {
  AUTO_BACKUP_PATH,
  getAutoBackupPathError,
  normalizeAutoBackupPath,
} from '@/services/backup';
import { CustomSelect } from '@/components/CustomSelect';
import { IconHome } from '@/components/Icon';
import { version } from '@/../package.json';
import styles from './index.module.css';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onBackupNow: () => Promise<BackupMeta>;
  onBack: () => void;
}

function formatBackupTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function Settings({ settings, onUpdateSettings, onBackupNow, onBack }: Props) {
  const s = settings ?? DEFAULT_SETTINGS;
  const [backupMeta, setBackupMeta] = useState<BackupMeta | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [pathInput, setPathInput] = useState(() => s.autoBackupPath ?? AUTO_BACKUP_PATH);
  const pathError = getAutoBackupPathError(pathInput);

  useEffect(() => {
    let active = true;
    void getBackupMeta().then((meta) => {
      if (active) setBackupMeta(meta);
    });
    const unsubscribe = onBackupMetaChanged((meta) => setBackupMeta(meta));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleBackupNow = async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      const meta = await onBackupNow();
      setBackupMeta(meta);
    } finally {
      setBackingUp(false);
    }
  };

  const handlePathChange = (value: string) => {
    setPathInput(value);
    const normalized = normalizeAutoBackupPath(value);
    if (normalized) {
      onUpdateSettings({ autoBackupPath: normalized });
    }
  };

  const backupEnabled = s.autoBackupEnabled ?? DEFAULT_SETTINGS.autoBackupEnabled;
  const backupFrequency = s.autoBackupFrequency ?? DEFAULT_SETTINGS.autoBackupFrequency;
  const backupTriggerLabel =
    backupMeta?.trigger === 'manual'
      ? '手动备份'
      : backupMeta?.trigger === 'alarm'
        ? '自动备份'
        : '备份';
  const backupStatusText =
    backupMeta?.lastStatus === 'success'
      ? `成功 · ${backupTriggerLabel} · ${formatBackupTime(backupMeta.lastBackupAt)}`
      : backupMeta?.lastStatus === 'error'
        ? `失败 · ${backupTriggerLabel} · ${formatBackupTime(backupMeta.lastBackupAt)}`
        : '暂无备份记录';
  const backupSavedPath = backupMeta?.filename ?? backupMeta?.path;

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={onBack}>
          <IconHome size={16} />
        </button>
        <h2 className={styles.title}>设置</h2>
        <div className={styles.spacer} />
        <span className={styles.version}>v{version}</span>
      </header>

      <div className={styles.body}>
        {/* 常规设置 */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>常规设置</h3>
          <div className={styles.card}>
            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>插件标题</span>
                <span className={styles.labelHint}>显示在主页左上角的名称</span>
              </div>
              <input
                className={styles.input}
                type="text"
                value={s.appTitle}
                onChange={(e) => onUpdateSettings({ appTitle: e.target.value })}
                placeholder="Easy Todo"
              />
            </div>
          </div>
        </section>

        {/* 任务默认设置 */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>任务默认设置</h3>
          <div className={styles.card}>
            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>默认展开详情</span>
                <span className={styles.labelHint}>任务创建后是否默认展开备注等详情</span>
              </div>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={s.taskDefaultExpanded}
                  onChange={(e) =>
                    onUpdateSettings({ taskDefaultExpanded: e.target.checked })
                  }
                />
                <span className={styles.toggleSlider} />
              </label>
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>默认优先级</span>
                <span className={styles.labelHint}>新建任务时的初始优先级</span>
              </div>
              <CustomSelect
                className={styles.select}
                value={s.defaultPriority}
                options={[
                  { value: 'high', label: '高' },
                  { value: 'medium', label: '中' },
                  { value: 'low', label: '低' },
                ]}
                onChange={(v) =>
                  onUpdateSettings({
                    defaultPriority: v as AppSettings['defaultPriority'],
                  })
                }
              />
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>默认筛选视图</span>
                <span className={styles.labelHint}>打开插件时默认显示的任务范围</span>
              </div>
              <CustomSelect
                className={styles.select}
                value={s.defaultFilter}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'todo', label: '未完成' },
                  { value: 'done', label: '已完成' },
                ]}
                onChange={(v) =>
                  onUpdateSettings({
                    defaultFilter: v as AppSettings['defaultFilter'],
                  })
                }
              />
            </div>
          </div>
        </section>

        {/* 交互设置 */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>交互设置</h3>
          <div className={styles.card}>
            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>删除前确认</span>
                <span className={styles.labelHint}>删除任务和列表时弹出确认对话框</span>
              </div>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={s.confirmBeforeDelete}
                  onChange={(e) =>
                    onUpdateSettings({ confirmBeforeDelete: e.target.checked })
                  }
                />
                <span className={styles.toggleSlider} />
              </label>
            </div>
          </div>
        </section>

        {/* 自动备份 */}
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>自动备份</h3>
          <div className={styles.card}>
            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>自动备份</span>
                <span className={styles.labelHint}>定时将全部数据导出到浏览器下载目录（浏览器关闭期间暂停，启动后补备份）</span>
              </div>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={backupEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ autoBackupEnabled: e.target.checked })
                  }
                />
                <span className={styles.toggleSlider} />
              </label>
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>备份条件</span>
                <span className={styles.labelHint}>
                  仅当已录入任务或自定义列表时才执行自动备份；仅有默认列表且无任务时不会自动备份，手动备份不受影响。
                </span>
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>备份频率</span>
                <span className={styles.labelHint}>自动备份的执行间隔</span>
              </div>
              <CustomSelect
                className={styles.select}
                value={backupFrequency}
                options={[
                  { value: 'hourly', label: '每小时' },
                  { value: 'daily', label: '每天' },
                  { value: 'weekly', label: '每周' },
                ]}
                onChange={(v) =>
                  onUpdateSettings({
                    autoBackupFrequency: v as AutoBackupFrequency,
                  })
                }
              />
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>备份文件路径</span>
                <span
                  className={`${styles.labelHint} ${pathError ? styles.labelHintError : ''}`}
                >
                  {pathError ?? `相对于浏览器下载目录的路径，例如 ${AUTO_BACKUP_PATH}`}
                </span>
              </div>
              <input
                className={`${styles.input} ${styles.pathInput}`}
                type="text"
                value={pathInput}
                onChange={(e) => handlePathChange(e.target.value)}
                onBlur={() => {
                  const normalized = normalizeAutoBackupPath(pathInput);
                  if (normalized) setPathInput(normalized);
                }}
                placeholder={AUTO_BACKUP_PATH}
              />
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>最近一次备份</span>
                <span
                  className={`${styles.labelHint} ${
                    backupMeta?.lastStatus === 'error'
                      ? styles.labelHintError
                      : backupMeta?.lastStatus === 'success'
                        ? styles.labelHintSuccess
                        : ''
                  }`}
                >
                  {backupStatusText}
                </span>
                {backupMeta?.lastStatus && backupSavedPath && (
                  <span className={styles.labelHint}>文件：{backupSavedPath}</span>
                )}
                {backupMeta?.lastStatus === 'error' && backupMeta.lastError && (
                  <span className={`${styles.labelHint} ${styles.labelHintError}`}>
                    原因：{backupMeta.lastError}
                  </span>
                )}
              </div>
            </div>

            <div className={styles.row}>
              <div className={styles.label}>
                <span className={styles.labelText}>立即备份</span>
                <span className={styles.labelHint}>手动执行一次备份并校验文件落盘</span>
              </div>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleBackupNow}
                disabled={backingUp || !!pathError}
              >
                {backingUp ? '备份中...' : '立即备份'}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
