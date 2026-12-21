import { useEffect, useState } from 'react';
import type { AppData, ImportMode } from '@/types';
import { ImportExport } from '@/components/ImportExport';
import { IconHome } from '@/components/Icon';
import {
  clearDefaultExportDirectory,
  getDefaultExportDirectory,
  isExportDirectorySupported,
  pickDefaultExportDirectory,
} from '@/services/exportDirectory';
import styles from './index.module.css';

interface Props {
  data: AppData;
  onExport: () => void;
  onExportCSV: () => void;
  onImport: (data: AppData, mode: ImportMode) => void;
  onBack: () => void;
}

export function DataPage({ data, onExport, onExportCSV, onImport, onBack }: Props) {
  const exportDirSupported = isExportDirectorySupported();
  const [exportDirName, setExportDirName] = useState<string | null>(null);
  const [exportDirError, setExportDirError] = useState<string | null>(null);

  useEffect(() => {
    if (!exportDirSupported) return;
    let active = true;
    void getDefaultExportDirectory().then((handle) => {
      if (active) setExportDirName(handle?.name ?? null);
    });
    return () => {
      active = false;
    };
  }, [exportDirSupported]);

  const handleChooseExportDir = async () => {
    setExportDirError(null);
    try {
      const handle = await pickDefaultExportDirectory();
      setExportDirName(handle.name);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setExportDirError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleClearExportDir = async () => {
    await clearDefaultExportDirectory();
    setExportDirName(null);
    setExportDirError(null);
  };

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <button className={styles.backBtn} onClick={onBack}>
          <IconHome size={16} />
        </button>
        <h2 className={styles.title}>数据管理</h2>
      </header>

      <div className={styles.body}>
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>导出设置</h3>
          <div className={styles.card}>
            <div className={styles.exportDirRow}>
              <div className={styles.exportDirInfo}>
                <span className={styles.exportDirLabel}>默认导出路径</span>
                <span className={styles.exportDirHint}>
                  {!exportDirSupported
                    ? '当前浏览器不支持设置默认导出路径，导出时使用浏览器默认下载位置'
                    : exportDirName
                      ? `已设置：${exportDirName}（导出时将从此目录打开保存对话框）`
                      : '未设置，导出时使用浏览器默认下载位置'}
                </span>
                {exportDirSupported && exportDirName && (
                  <span className={styles.exportDirHint}>
                    浏览器仅提供目录名称，不暴露完整路径
                  </span>
                )}
                {exportDirError && (
                  <span className={styles.exportDirError}>{exportDirError}</span>
                )}
              </div>
              {exportDirSupported && (
                <div className={styles.exportDirActions}>
                  <button
                    type="button"
                    className={styles.dirBtn}
                    onClick={handleChooseExportDir}
                  >
                    {exportDirName ? '更换目录' : '选择目录'}
                  </button>
                  {exportDirName && (
                    <button
                      type="button"
                      className={styles.clearDirBtn}
                      onClick={handleClearExportDir}
                    >
                      清除
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>导入 / 导出</h3>
          <div className={styles.card}>
            <ImportExport
              data={data}
              onExport={onExport}
              onImport={onImport}
              onExportCSV={onExportCSV}
              variant="full"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
