import type { AppData, ImportMode, TodoTask } from '@/types';
import { DEFAULT_SETTINGS } from '@/types';
import { sanitizeTask } from '@/services/storage';
import { saveFileWithDefaultDirectory } from '@/services/exportDirectory';

const FILE_PREFIX = 'easy-todo-backup';

// ============================================================
// 周报生成
// ============================================================
export function generateWeeklyText(data: AppData): string {
  const lines: string[] = [];
  lines.push('本周工作：');

  // 只显示有任务的列表
  let listIndex = 0;
  data.lists.forEach((list) => {
    const listTasks = data.tasks.filter((t) => t.listId === list.id && !t.archived && !t.suspended);
    if (listTasks.length === 0) return;

    listIndex++;
    lines.push(`${listIndex}、${list.name}`);

    listTasks.forEach((task, i) => {
      lines.push(`  （${i + 1}）${task.title} (${task.progress}%)`);
    });
  });

  if (listIndex === 0) {
    lines.push('（暂无任务）');
  }

  return lines.join('\n');
}

// ============================================================
// CSV 导出
// ============================================================
const CSV_HEADER = ['标题', '列表', '优先级', '完成', '进度', '截止日期', '标签', '备注', '已归档', '已挂起'];
const PRIORITY_LABEL: Record<string, string> = { high: '高', medium: '中', low: '低' };

function buildCSV(tasks: TodoTask[], listMap: Map<string, string>): string {
  const rows = tasks.map((t) => [
    escapeCSV(t.title),
    escapeCSV(listMap.get(t.listId) ?? ''),
    PRIORITY_LABEL[t.priority] ?? t.priority,
    t.completed ? '是' : '否',
    `${t.progress}%`,
    t.dueDate ?? '',
    escapeCSV(t.tags.join('、')),
    escapeCSV(t.note),
    t.archived ? '是' : '否',
    t.suspended ? '是' : '否',
  ]);
  return [CSV_HEADER.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadCSV(csv: string, filename: string): void {
  const bom = '\uFEFF';
  downloadBlob(new Blob([bom + csv], { type: 'text/csv;charset=utf-8' }), filename);
}

// 导出全部任务（数据管理页，支持默认导出目录）
export async function exportCSV(data: AppData): Promise<void> {
  const listMap = new Map(data.lists.map((l) => [l.id, l.name]));
  const csv = `\uFEFF${buildCSV(data.tasks, listMap)}`;
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `easy-todo-${dateStr}.csv`;

  const result = await saveFileWithDefaultDirectory({
    fileName: filename,
    content: csv,
    mimeType: 'text/csv',
    extension: '.csv',
  });
  if (result !== 'fallback') return;

  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}

// 导出指定任务列表
export function exportTasksCSV(tasks: TodoTask[], lists: { id: string; name: string }[]): void {
  const listMap = new Map(lists.map((l) => [l.id, l.name]));
  const csv = buildCSV(tasks, listMap);
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  downloadCSV(csv, `easy-todo-archive-${dateStr}.csv`);
}

function escapeCSV(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

// ============================================================
// 导出 JSON（数据管理页，支持默认导出目录）
// ============================================================
export async function exportData(data: AppData): Promise<void> {
  const payload: AppData = {
    ...data,
    exportedAt: new Date().toISOString(),
  };
  const json = JSON.stringify(payload, null, 2);
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `${FILE_PREFIX}-${dateStr}.json`;

  const result = await saveFileWithDefaultDirectory({
    fileName: filename,
    content: json,
    mimeType: 'application/json',
    extension: '.json',
  });
  if (result !== 'fallback') return;

  downloadBlob(new Blob([json], { type: 'application/json' }), filename);
}

// ============================================================
// 导入
// ============================================================
export function readImportFile(file: File): Promise<AppData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        if (!validateAppData(data)) {
          reject(new Error('文件格式不匹配：缺少必要字段或数据类型不正确'));
          return;
        }
        resolve(data as AppData);
      } catch {
        reject(new Error('文件解析失败：不是有效的 JSON 文件'));
      }
    };
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file);
  });
}

// 规范化导入数据中所有任务
function sanitizeImportedData(data: AppData): AppData {
  return {
    ...data,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings && typeof data.settings === 'object' ? data.settings : {}) },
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
          console.warn('[easy-todo] 导入数据中丢弃无效任务:', t);
        }
        return valid;
      })
      .map((t) => sanitizeTask(t)),
  };
}

export function applyImport(
  current: AppData,
  incoming: AppData,
  mode: ImportMode,
): AppData {
  const sanitized = sanitizeImportedData(incoming);
  if (mode === 'overwrite') {
    return { ...sanitized, version: current.version };
  }
  // merge 模式: 追加不冲突的列表和任务
  const existingListIds = new Set(current.lists.map((l) => l.id));
  const existingTaskIds = new Set(current.tasks.map((t) => t.id));

  const newLists = sanitized.lists.filter((l) => !existingListIds.has(l.id));
  const newTasks = sanitized.tasks.filter((t) => !existingTaskIds.has(t.id));

  return {
    ...current,
    lists: [...current.lists, ...newLists],
    tasks: [...current.tasks, ...newTasks],
  };
}

// ============================================================
// 校验
// ============================================================
function validateAppData(data: unknown): data is AppData {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.lists)) return false;
  if (!Array.isArray(d.tasks)) return false;
  if (typeof d.version !== 'number') return false;
  return true;
}

// 带详细错误信息的校验，用于文本导入时定位问题
export function validateAppDataDetailed(data: unknown): { valid: true; data: AppData } | { valid: false; error: string } {
  if (!data) return { valid: false, error: '内容为空' };
  if (typeof data !== 'object') return { valid: false, error: 'JSON 根节点必须是对象' };
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.lists)) return { valid: false, error: '缺少 lists 数组字段' };
  if (!Array.isArray(d.tasks)) return { valid: false, error: '缺少 tasks 数组字段' };
  if (typeof d.version !== 'number') return { valid: false, error: 'version 字段缺失或不是数字' };
  // 检查 tasks 里是否有脏数据
  const badTasks = d.tasks.filter((t: any) => !t || typeof t.id !== 'string');
  if (badTasks.length > 0) {
    return { valid: false, error: `tasks 中有 ${badTasks.length} 条缺少 id，请检查数据完整性` };
  }
  return { valid: true, data: data as AppData };
}

// 尝试解析 JSON 文本，返回详细错误
export function parseImportJSON(text: string): { valid: true; data: AppData } | { valid: false; error: string } {
  if (!text.trim()) return { valid: false, error: '输入内容为空' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e: any) {
    const match = e.message?.match(/position\s*(\d+)/);
    if (match) {
      const pos = parseInt(match[1]);
      const ctx = text.slice(Math.max(0, pos - 40), pos + 40);
      return { valid: false, error: `JSON 解析失败 (位置 ${pos}): ${ctx}` };
    }
    return { valid: false, error: `JSON 解析失败: ${e.message}` };
  }
  return validateAppDataDetailed(parsed);
}
