# 列表页进度条拖拽设计

日期：2026-08-20
状态：已确认（用户已批准设计）

## 背景与目标

目前任务进度只能在编辑模式中用滑条修改，列表页的进度条只是只读展示。目标：允许直接在列表页拖动进度条调整进度，无需进入编辑模式。

## 交互行为（用户已确认）

1. **操作方式**：拖动 + 点击定位（点进度条某处直接跳转）+ 键盘方向键逐格调整
2. **精度粒度**：5% 步进（与编辑模式一致）
3. **视觉热区**：进度条加高到 12px，悬停/聚焦/拖动时浮现 16px 圆形抓手
4. **完成联动**：`progress = 100` 自动标记完成，`progress < 100` 自动取消完成；编辑模式保存时同样生效

## 实现方案

选型：**原生 `<input type="range">` 替换 div 展示条**（方案 A）。

- 原生控件免费提供拖拽、点击跳转、键盘操作与无障碍语义
- CSS 伪元素分别兼容 Chrome（`::-webkit-slider-thumb`）与 Firefox（`::-moz-range-thumb` / `::-moz-range-track`）
- 填充用内联 CSS 变量 `--p` 驱动的 `linear-gradient`

### 改动范围

| 文件 | 改动 |
|---|---|
| `src/components/TaskList/TaskItem.tsx` | 替换 264-271 行只读进度条为可交互 `<input type="range">`（min 0 / max 100 / step 5），`onChange` 内一次 patch `{ progress, completed }`；`saveEdit` 补 `completed: editProgress >= 100` |
| `src/components/TaskList/index.module.css` | 重写 `.progressBar`/`.progressFill` 为 `.progressSlider` 样式（12px 轨道、渐变填充、悬停显示 thumb） |

不触碰：storage、useAppState、归档页、周报（已确认不复用该进度条）。

### 联动规则

- 滑条更新：`onUpdate(task.id, { progress: value, completed: value >= 100 })`
- 编辑模式保存：`onUpdate` patch 中增加 `completed: editProgress >= 100`
- 复选框勾选逻辑不动（勾选→进度 100 / 取消→进度 0，见 `storage.ts:228`），与滑动联动互补

## 边界情况

- 已完成任务（progress=100）仍可拖动，拖下 100 自动取消完成
- 编辑模式精确滑条保持现状，仅保存时应用联动
- 进度条位于 row 之外，不与拖动排序（dragHandle）冲突

## 验证

- `npm run typecheck`
- dev 模式手动验证：拖动步进、点击跳转、键盘调整、100 自动完成/取消、编辑保存联动、刷新持久化
