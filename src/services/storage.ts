import type { AppData, TodoList, TodoTask } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import { DATA_STORAGE_KEY, mirrorDataToExtensionStorage } from '@/services/extensionStorage';

const STORAGE_KEY = DATA_STORAGE_KEY;
const CURRENT_VERSION = 1;

function getDefaultData(): AppData {
  const defaultListId = generateId();
  return {
    lists: [
      {
        id: defaultListId,
        name: '默认列表',
        color: '#3b82f6',
        createdAt: new Date().toISOString(),
        sortOrder: 0,
      },
    ],
    tasks: [],
    settings: { ...DEFAULT_SETTINGS },
    version: CURRENT_VERSION,
  };
}

// ============================================================
// ID 生成
// ============================================================
export function generateId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

// ============================================================
// 读
// ============================================================
export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultData();
    let data: AppData = JSON.parse(raw);
    // 简单版本兼容
    if (!data.version) {
      data = migrateFrom0(data);
    }
    // 兜底规范化，防御旧版本/损坏数据导致闪退
    return sanitizeLoadedData(data);
  } catch {
    return getDefaultData();
  }
}

function migrateFrom0(data: Partial<AppData>): AppData {
  return {
    lists: data.lists ?? getDefaultData().lists,
    tasks: (data.tasks ?? []).map((t) => ({
      ...t,
      priority: t.priority ?? ('medium' as const),
      tags: t.tags ?? [],
      note: t.note ?? '',
      progress: t.progress ?? (t.completed ? 100 : 0),
      archived: t.archived ?? false,
      suspended: t.suspended ?? false,
      sortOrder: t.sortOrder ?? 0,
    })),
    settings: { ...DEFAULT_SETTINGS, ...data.settings },
    version: CURRENT_VERSION,
  };
}

// ============================================================
// 数据规范化（防御旧版本/损坏数据导致闪退）
// ============================================================
export function sanitizeTask(t: Partial<TodoTask> & { id: string; listId: string }): TodoTask {
  const now = new Date().toISOString();
  return {
    id: t.id ?? '',
    listId: t.listId ?? '',
    title: typeof t.title === 'string' ? t.title : '',
    completed: typeof t.completed === 'boolean' ? t.completed : false,
    priority: ['high', 'medium', 'low'].includes(t.priority as string) ? t.priority as TodoTask['priority'] : 'medium',
    dueDate: typeof t.dueDate === 'string' ? t.dueDate : null,
    tags: Array.isArray(t.tags) ? t.tags.filter((tag) => typeof tag === 'string') : [],
    note: typeof t.note === 'string' ? t.note : '',
    progress: typeof t.progress === 'number' ? Math.max(0, Math.min(100, Math.round(t.progress))) : 0,
    archived: typeof t.archived === 'boolean' ? t.archived : false,
    suspended: typeof t.suspended === 'boolean' ? t.suspended : false,
    sortOrder: typeof t.sortOrder === 'number' ? t.sortOrder : 0,
    createdAt: typeof t.createdAt === 'string' ? t.createdAt : now,
    updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : now,
  };
}

function sanitizeLoadedData(data: AppData): AppData {
  return {
    ...data,
    version: CURRENT_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
    lists: (data.lists ?? []).map((l) => ({
      id: l.id ?? '',
      name: l.name ?? '',
      color: l.color ?? '#3b82f6',
      createdAt: l.createdAt ?? new Date().toISOString(),
      sortOrder: typeof l.sortOrder === 'number' ? l.sortOrder : 0,
    })),
    tasks: (data.tasks ?? [])
      .filter((t) => {
        const valid = t && typeof t.id === 'string' && typeof t.listId === 'string';
        if (!valid && t) {
          console.warn('[easy-todo] 丢弃无效任务数据:', t);
        }
        return valid;
      })
      .map((t) => sanitizeTask(t)),
  };
}

// ============================================================
// 写
// ============================================================
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function saveData(data: AppData): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Failed to save data:', e);
    }
    void mirrorDataToExtensionStorage(data);
  }, 300);
}

export function saveDataImmediate(data: AppData): void {
  if (saveTimer) clearTimeout(saveTimer);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to save data:', e);
  }
  void mirrorDataToExtensionStorage(data);
}

// ============================================================
// 原子操作辅助
// ============================================================
export function addList(data: AppData, name: string, color: string): { data: AppData; list: TodoList } {
  const list: TodoList = {
    id: generateId(),
    name,
    color,
    createdAt: new Date().toISOString(),
    sortOrder: data.lists.length,
  };
  return {
    data: { ...data, lists: [...data.lists, list] },
    list,
  };
}

export function addTask(data: AppData, listId: string, title: string, priority?: TodoTask['priority']): { data: AppData; task: TodoTask } {
  const now = new Date().toISOString();
  const task: TodoTask = {
    id: generateId(),
    listId,
    title,
    completed: false,
    priority: priority ?? 'medium',
    dueDate: new Date().toISOString().slice(0, 10),
    tags: [],
    note: '',
    progress: 0,
    archived: false,
    suspended: false,
    sortOrder: data.tasks.length > 0 ? Math.min(...data.tasks.map((t) => t.sortOrder)) - 1 : 0,
    createdAt: now,
    updatedAt: now,
  };
  return {
    data: { ...data, tasks: [...data.tasks, task] },
    task,
  };
}

export function updateTask(data: AppData, taskId: string, patch: Partial<TodoTask>): AppData {
  return {
    ...data,
    tasks: data.tasks.map((t) =>
      t.id === taskId ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t,
    ),
  };
}

// 归档任务（软删除）
export function archiveTask(data: AppData, taskId: string): AppData {
  return {
    ...data,
    tasks: data.tasks.map((t) =>
      t.id === taskId ? { ...t, archived: true, updatedAt: new Date().toISOString() } : t,
    ),
  };
}

// 还原任务（取消归档）
export function restoreTask(data: AppData, taskId: string): AppData {
  return {
    ...data,
    tasks: data.tasks.map((t) =>
      t.id === taskId ? { ...t, archived: false, updatedAt: new Date().toISOString() } : t,
    ),
  };
}

// 永久删除任务
export function deleteTask(data: AppData, taskId: string): AppData {
  return {
    ...data,
    tasks: data.tasks.filter((t) => t.id !== taskId),
  };
}

export function toggleTask(data: AppData, taskId: string): AppData {
  return {
    ...data,
    tasks: data.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const completed = !t.completed;
      return {
        ...t,
        completed,
        progress: completed ? 100 : 0,
        updatedAt: new Date().toISOString(),
      };
    }),
  };
}

export function deleteList(data: AppData, listId: string): AppData {
  const now = new Date().toISOString();
  return {
    ...data,
    lists: data.lists.filter((l) => l.id !== listId),
    tasks: data.tasks.map((t) =>
      t.listId === listId ? { ...t, archived: true, updatedAt: now } : t,
    ),
  };
}

export function renameList(data: AppData, listId: string, name: string): AppData {
  return {
    ...data,
    lists: data.lists.map((l) => (l.id === listId ? { ...l, name } : l)),
  };
}

export function reorderLists(data: AppData, ids: string[]): AppData {
  const orderMap = new Map(ids.map((id, i) => [id, i]));
  return {
    ...data,
    lists: data.lists
      .map((l) => ({ ...l, sortOrder: orderMap.get(l.id) ?? l.sortOrder }))
      .sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

export function reorderTasks(data: AppData, listId: string, ids: string[]): AppData {
  const orderMap = new Map(ids.map((id, i) => [id, i]));
  return {
    ...data,
    tasks: data.tasks.map((t) =>
      t.listId === listId && orderMap.has(t.id)
        ? { ...t, sortOrder: orderMap.get(t.id) ?? t.sortOrder, updatedAt: new Date().toISOString() }
        : t,
    ),
  };
}
