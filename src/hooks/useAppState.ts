import { useState, useCallback, useEffect } from 'react';
import type { AppData, AppSettings, TodoList, TodoTask, FilterOptions, ImportMode } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import {
  loadData,
  saveData,
  saveDataImmediate,
  addList,
  addTask,
  updateTask,
  deleteTask,
  archiveTask,
  restoreTask,
  toggleTask,
  deleteList,
  renameList,
  reorderLists,
  reorderTasks,
} from '@/services/storage';
import { applyImport, generateWeeklyText, exportData, exportCSV } from '@/services/importExport';
import { requestBackupIfDue, requestManualBackup, syncAutoBackupAlarm } from '@/services/backup';

export function useAppState() {
  const [data, setData] = useState<AppData>(() => loadData());
  const [activeListId, setActiveListId] = useState<string>(() => {
    const d = loadData();
    return d.lists[0]?.id ?? '';
  });
  const [filter, setFilter] = useState<FilterOptions>(() => {
    const d = loadData();
    const s = d.settings ?? DEFAULT_SETTINGS;
    return {
      keyword: '',
      priority: '',
      completed: s.defaultFilter === 'all' ? '' : s.defaultFilter === 'done' ? 'yes' : 'no',
      tag: '',
      archived: 'no',
      suspended: '',
    };
  });

  // 持久化
  useEffect(() => {
    saveData(data);
  }, [data]);

  // 设置变更立即落盘并镜像，避免 300ms 防抖期间关闭 popup 导致 chrome.storage.local 未更新
  useEffect(() => {
    saveDataImmediate(data);
  }, [data.settings]);

  // 自动备份配置变更时直接同步定时任务，不依赖 background 唤醒时序
  useEffect(() => {
    void syncAutoBackupAlarm(data);
    if (data.settings?.autoBackupEnabled) {
      void requestBackupIfDue(data);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings?.autoBackupEnabled, data.settings?.autoBackupFrequency]);

  // ==========================================================
  // 列表操作
  // ==========================================================
  const handleAddList = useCallback((name: string, color: string) => {
    setData((prev) => {
      const result = addList(prev, name, color);
      if (prev.lists.length === 0) setActiveListId(result.list.id);
      return result.data;
    });
  }, []);

  const handleDeleteList = useCallback(
    (listId: string) => {
      setData((prev) => {
        const newData = deleteList(prev, listId);
        if (listId === activeListId) {
          setActiveListId(newData.lists[0]?.id ?? '');
        }
        return newData;
      });
    },
    [activeListId],
  );

  const handleRenameList = useCallback((listId: string, name: string) => {
    setData((prev) => renameList(prev, listId, name));
  }, []);

  const handleReorderList = useCallback((ids: string[]) => {
    setData((prev) => reorderLists(prev, ids));
  }, []);

  const handleReorderTasks = useCallback((listId: string, ids: string[]) => {
    setData((prev) => reorderTasks(prev, listId, ids));
  }, []);

  // ==========================================================
  // 任务操作
  // ==========================================================
  const handleAddTask = useCallback((listId: string, title: string) => {
    setData((prev) => {
      const priority = prev.settings?.defaultPriority ?? DEFAULT_SETTINGS.defaultPriority;
      return addTask(prev, listId, title, priority).data;
    });
  }, []);

  const handleUpdateTask = useCallback((taskId: string, patch: Partial<TodoTask>) => {
    setData((prev) => updateTask(prev, taskId, patch));
  }, []);

  // 归档（软删除，从列表中移除但不真正删除）
  const handleArchiveTask = useCallback((taskId: string) => {
    setData((prev) => archiveTask(prev, taskId));
  }, []);

  // 还原（取消归档）
  const handleRestoreTask = useCallback((taskId: string) => {
    setData((prev) => restoreTask(prev, taskId));
  }, []);

  // 永久删除
  const handleDeleteTask = useCallback((taskId: string) => {
    setData((prev) => deleteTask(prev, taskId));
  }, []);

  const handleToggleTask = useCallback((taskId: string) => {
    setData((prev) => toggleTask(prev, taskId));
  }, []);

  // ==========================================================
  // 导入导出
  // ==========================================================
  const handleExport = useCallback(() => {
    saveDataImmediate(data);
    exportData(data);
  }, [data]);

  const handleGenerateWeekly = useCallback((): string => {
    return generateWeeklyText(data);
  }, [data]);

  const handleExportCSV = useCallback(() => {
    saveDataImmediate(data);
    exportCSV(data);
  }, [data]);

  const handleImport = useCallback(
    (incoming: AppData, mode: ImportMode) => {
      // 在 setState 之前同步执行，若数据异常可向上抛出错误供 UI 捕获
      const currentData = loadData();
      const newData = applyImport(currentData, incoming, mode);
      saveDataImmediate(newData);

      setData(newData);
      // 修正 activeListId（如果当前列表在覆盖模式中已被删除）
      setActiveListId((prev) => {
        return newData.lists.find((l) => l.id === prev)
          ? prev
          : (newData.lists[0]?.id ?? '');
      });
    },
    [],
  );

  const handleBackupNow = useCallback(async () => {
    saveDataImmediate(data);
    return requestManualBackup(data);
  }, [data]);

  // ==========================================================
  // 设置操作
  // ==========================================================
  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => ({
      ...prev,
      settings: { ...(prev.settings ?? DEFAULT_SETTINGS), ...patch },
    }));
  }, []);

  // ==========================================================
  // 筛选后的任务
  // ==========================================================
  const filteredTasks = useCallback((): TodoTask[] => {
    let tasks = data.tasks.filter((t) => t.listId === activeListId);

    if (filter.keyword) {
      const kw = filter.keyword.toLowerCase();
      tasks = tasks.filter(
        (t) =>
          t.title.toLowerCase().includes(kw) ||
          t.note.toLowerCase().includes(kw),
      );
    }
    if (filter.priority) {
      tasks = tasks.filter((t) => t.priority === filter.priority);
    }
    if (filter.completed === 'yes') {
      tasks = tasks.filter((t) => t.completed);
    } else if (filter.completed === 'no') {
      tasks = tasks.filter((t) => !t.completed);
    }
    if (filter.tag) {
      tasks = tasks.filter((t) => t.tags.includes(filter.tag));
    }
    if (filter.archived === 'yes') {
      tasks = tasks.filter((t) => t.archived);
    } else if (filter.archived === 'no') {
      tasks = tasks.filter((t) => !t.archived);
    }
    if (filter.suspended === 'yes') {
      tasks = tasks.filter((t) => t.suspended);
    } else if (filter.suspended === 'no') {
      tasks = tasks.filter((t) => !t.suspended);
    }
    return tasks;
  }, [data, activeListId, filter]);

  const allTags = useCallback((): string[] => {
    const tags = new Set<string>();
    data.tasks.forEach((t) => {
      if (t.archived) return;
      t.tags.forEach((tag) => tags.add(tag));
    });
    return Array.from(tags).sort();
  }, [data]);

  return {
    data,
    activeListId,
    filter,
    setActiveListId,
    setFilter,
    handleAddList,
    handleDeleteList,
    handleRenameList,
    handleReorderList,
    handleReorderTasks,
    handleAddTask,
    handleUpdateTask,
    handleArchiveTask,
    handleRestoreTask,
    handleDeleteTask,
    handleToggleTask,
    handleExport,
    handleGenerateWeekly,
    handleExportCSV,
    handleImport,
    handleBackupNow,
    handleUpdateSettings,
    filteredTasks,
    allTags,
  };
}
