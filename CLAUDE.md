# CLAUDE.md

> 本项目的完整 Agent 指导文件统一维护在 **AGENTS.md**（ZCode 与 Claude Code 共用）。请以 `AGENTS.md` 为准，本文件仅保留常用命令速查，避免重复维护导致内容漂移。

## 常用命令

```bash
npm run dev           # 开发模式（热更新，Chrome）
npm run dev:firefox   # 开发模式（Firefox）
npm run build         # 生产构建 → dist/chrome-mv3/
npm run build:zip     # 生产构建 + 打包 zip
npm run typecheck     # TypeScript 类型检查
```

加载插件：Chrome 打开 `chrome://extensions/` → 开发者模式 → 加载已解压 → 选择 `dist/chrome-mv3/`。

完整的技术栈、架构概览、数据流与关键约定见 `AGENTS.md`。