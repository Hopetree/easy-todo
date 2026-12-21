# AGENTS.md

本文件是本仓库统一的 Agent 指令文件，供 ZCode、Claude Code 及遵循 AGENTS.md 标准的编码工具共同使用。

## 常用命令

```bash
npm run dev           # 开发模式（热更新，Chrome）
npm run dev:firefox   # 开发模式（Firefox）
npm run build         # 生产构建 → dist/chrome-mv3/
npm run build:zip     # 生产构建 + 打包 zip
npm run typecheck     # TypeScript 类型检查
```

加载插件：Chrome 打开 `chrome://extensions/` → 开发者模式 → 加载已解压 → 选择 `dist/chrome-mv3/`。

## 技术栈

- **WXT** (`wxt`) — 浏览器插件框架，Manifest V3，内置 Vite 构建
- **React 18** + **TypeScript 5**，路径别名 `@/` → `./src/`
- **CSS Modules** — 样式隔离，无第三方 UI 库
- **localStorage** — 页面数据持久化方式，key 为 `easy-todo-data`
- **chrome.storage.local** — 数据镜像与自动备份状态，供 MV3 background service worker 读取

## 架构概览

```
entrypoints/popup/           # 插件入口（popup 页面）
  └─ main.tsx → App.tsx
                  ├── ListManager      # 侧边栏：列表的创建/切换/重命名/删除
                  ├── TaskEditor       # 顶部：快速添加任务
                  ├── SearchFilter     # 关键词搜索 + 优先级/状态/标签筛选
                  ├── TaskList         # 任务列表（含 TaskItem 行内编辑）
                  ├── ImportExport     # JSON 导入/导出（合并或覆盖）
                  └── Settings         # 设置页（含自动备份配置）
entrypoints/background.ts    # MV3 service worker：定时自动备份（alarms + downloads）
entrypoints/offscreen/       # offscreen 文档：为 service worker 生成 Blob URL（BLOBS）
hooks/useAppState.ts         # 全局唯一状态管理（无 Router，无 Context）
services/storage.ts          # localStorage 读写 + 不可变原子操作（addList, updateTask 等）
services/extensionStorage.ts # localStorage → chrome.storage.local 数据镜像与备份状态
services/backup.ts           # 自动备份导出、定时任务同步、启动补备份
services/backupDownload.ts   # Blob URL 下载、offscreen 协作、downloads.search 落盘校验
services/importExport.ts     # 文件导出/导入/校验/合并策略
types/index.ts               # TodoTask, TodoList, AppData, FilterOptions 等类型
```

Manifest 权限：`storage`（镜像数据/备份状态）、`alarms`（定时任务）、`downloads`（写入浏览器下载目录）、`offscreen`（为 service worker 创建 Blob URL）。

## 数据流

1. `useAppState` 初始化时从 `localStorage` 加载 `AppData`
2. 所有操作通过 hook 返回的 handler（`handleAddTask`, `handleToggleTask` 等）修改状态
3. `services/storage.ts` 的函数返回**新对象**（不可变），由 `useAppState` 的 `setData` 更新
4. `useEffect` 监听 `data` 变化，自动 debounce 300ms 写入 localStorage，并镜像到 `chrome.storage.local`
5. 导入时写入模式：`merge`（追加不冲突的 ID）或 `overwrite`（完全替换）
6. 自动备份：设置页配置（开关、频率、相对下载目录的文件路径，默认 `easy-todo-backups/easy-todo-autobackup.json`）保存到 `AppData.settings`；background 监听 `chrome.storage.local` 变更同步 alarm，触发时按配置路径导出 JSON 到浏览器下载目录（`conflictAction: overwrite`）；仅当存在已录入数据（有任务、多个列表或修改过默认列表）时才自动备份，默认空数据跳过且不影响手动备份；下载使用 Blob URL（service worker 通过 offscreen 文档创建），并用 `downloads.search` 轮询确认 `state=complete`、文件存在且实际路径与配置一致后才记录成功；通过 `downloads.onDeterminingFilename` 重新声明配置路径，避免被其他下载管理扩展的监听器覆盖；最近一次备份结果（自动/手动、成功/失败、时间、路径、失败原因）保存在 `chrome.storage.local` 的 `easy-todo-auto-backup-meta` 并在设置页展示

## 数据版本

`AppData.version` 当前为 `1`。`loadData()` 中通过检查 `version` 字段进行迁移——无 `version` 的旧数据走 `migrateFrom0()` 补全 `priority`/`tags`/`note` 字段。

## 关键约定

- 所有 ID 使用 `crypto.randomUUID()` 生成（回退到时间戳+随机串）
- 时间格式统一为 ISO 字符串 (`.toISOString()`)
- `wxt.config.ts` 中 `srcDir: 'src'`, `outDir: 'dist'`, `publicDir: 'src/public'`
- 图标放置在 `src/public/icons/`，构建时自动复制到 dist 根目录