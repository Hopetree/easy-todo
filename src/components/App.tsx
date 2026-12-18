import { useState } from 'react';
import { browser } from 'wxt/browser';
import type { AppView } from '@/types';
import { useAppState } from '@/hooks/useAppState';
import { ListManager } from './ListManager';
import { TaskList } from './TaskList';
import { TaskEditor } from './TaskEditor';
import { SearchFilter } from './SearchFilter';
import { Settings } from './Settings';
import { ArchiveView } from './ArchiveView';
import { WeeklyReport } from './WeeklyReport';
import { DataPage } from './DataPage';
import { IconSettings, IconArchive, IconClipboard, IconDownload } from './Icon';
import styles from './App.module.css';

const APP_VIEWS: AppView[] = ['main', 'settings', 'archive', 'weekly', 'data'];

function getInitialView(): AppView {
  const raw = new URLSearchParams(window.location.search).get('view');
  return raw && (APP_VIEWS as string[]).includes(raw) ? (raw as AppView) : 'main';
}

// 数据管理页必须在独立标签页打开：扩展 popup 中打开文件选择器会导致弹窗失焦关闭
function openDataPage(): void {
  const url = new URL('/popup.html?view=data', window.location.href).href;
  void browser.tabs.create({ url }).catch(() => {
    window.open(url, '_blank');
  });
}

export function App() {
  const state = useAppState();
  const [view, setView] = useState<AppView>(getInitialView);
  const isStandalone = new URLSearchParams(window.location.search).has('view');
  const appClass = `${styles.app} ${isStandalone ? styles.standalone : ''}`;

  if (view === 'archive') {
    return (
      <div className={appClass}>
        <ArchiveView
          tasks={state.data.tasks}
          lists={state.data.lists}
          confirmDelete={state.data.settings?.confirmBeforeDelete}
          onRestore={state.handleRestoreTask}
          onDelete={state.handleDeleteTask}
          onBack={() => setView('main')}
        />
      </div>
    );
  }

  if (view === 'weekly') {
    return (
      <div className={appClass}>
        <WeeklyReport
          onGenerateWeekly={state.handleGenerateWeekly}
          onBack={() => setView('main')}
        />
      </div>
    );
  }

  if (view === 'data') {
    return (
      <div className={appClass}>
        <DataPage
          data={state.data}
          onExport={state.handleExport}
          onExportCSV={state.handleExportCSV}
          onImport={state.handleImport}
          onBack={() => setView('main')}
        />
      </div>
    );
  }

  if (view === 'settings') {
    return (
      <div className={appClass}>
        <Settings
          settings={state.data.settings}
          onUpdateSettings={state.handleUpdateSettings}
          onBackupNow={state.handleBackupNow}
          onBack={() => setView('main')}
        />
      </div>
    );
  }

  return (
    <div className={appClass}>
      <header className={styles.header}>
        <h1 className={styles.title}>{state.data.settings?.appTitle ?? 'Easy Todo'}</h1>
        <button
          className={styles.settingsBtn}
          onClick={() => setView('weekly')}
          title="周报"
        >
          <IconClipboard size={18} />
        </button>
        <button
          className={styles.settingsBtn}
          onClick={() => setView('archive')}
          title="归档任务"
        >
          <IconArchive size={18} />
        </button>
        <button
          className={styles.settingsBtn}
          onClick={openDataPage}
          title="数据管理（新标签页打开）"
        >
          <IconDownload size={18} />
        </button>
        <button
          className={styles.settingsBtn}
          onClick={() => setView('settings')}
          title="设置"
        >
          <IconSettings size={18} />
        </button>
      </header>

      <div className={styles.body}>
        <aside className={styles.sidebar}>
          <ListManager
            lists={state.data.lists}
            activeListId={state.activeListId}
            taskCounts={getTaskCounts(state.data.tasks)}
            onSelect={state.setActiveListId}
            onAdd={state.handleAddList}
            onDelete={state.handleDeleteList}
            onRename={state.handleRenameList}
            onReorder={state.handleReorderList}
            confirmDelete={state.data.settings?.confirmBeforeDelete}
          />
        </aside>

        <main className={styles.main}>
          <SearchFilter
            filter={state.filter}
            allTags={state.allTags()}
            onChange={state.setFilter}
          />
          <TaskEditor onAdd={(title) => state.handleAddTask(state.activeListId, title)} />
          <div className={styles.taskListWrapper}>
            <TaskList
              tasks={state.filteredTasks()}
              lists={state.data.lists}
              defaultExpanded={state.data.settings?.taskDefaultExpanded}
              confirmDelete={state.data.settings?.confirmBeforeDelete}
              onToggle={state.handleToggleTask}
              onDelete={state.handleArchiveTask}
              onUpdate={state.handleUpdateTask}
              onReorder={(ids) => state.handleReorderTasks(state.activeListId, ids)}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

function getTaskCounts(tasks: { listId: string; completed: boolean; suspended: boolean; archived: boolean }[]): Record<string, { total: number; done: number; suspended: number }> {
  const counts: Record<string, { total: number; done: number; suspended: number }> = {};
  tasks.forEach((t) => {
    if (t.archived) return;
    if (!counts[t.listId]) counts[t.listId] = { total: 0, done: 0, suspended: 0 };
    counts[t.listId].total += 1;
    if (t.completed) counts[t.listId].done += 1;
    if (t.suspended) counts[t.listId].suspended += 1;
  });
  return counts;
}
