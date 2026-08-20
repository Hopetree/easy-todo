# 列表页进度条拖拽实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让列表页进度条可直接拖动/点击调整进度，并按进度联动完成状态。

**Architecture:** 用原生 `<input type="range">`（min 0 / max 100 / step 5）替换 TaskItem 中只读的 div 进度条，CSS 伪元素兼容 Chrome/Firefox；`onChange` 一次原子 patch `{ progress, completed }`。编辑模式保存时同样应用完成联动。

**Tech Stack:** React 18 + TypeScript + CSS Modules（WXT）。

## Global Constraints

- 不动 `storage.ts`、`useAppState.ts`、归档页、周报（它们不复用该进度条）
- 步进 5%（与编辑模式一致）；`completed = (progress >= 100)`
- 进度条视觉：12px 高、绿填充分级渐变（`--p` CSS 变量）、悬停/聚焦显示 16px 圆形抓手
- 最终验证：`npm run typecheck` + dev 模式手动验证

---

### Task 1: TaskItem 可交互进度条 + 完成联动

**Files:**
- Modify: `src/components/TaskList/TaskItem.tsx`（进度条块 + `saveEdit`）
- Modify: `src/components/TaskList/index.module.css`（`.progressBar`/`.progressFill` → `.progressSlider`）

- [ ] **Step 1: 替换 TaskItem.tsx 中只读进度条为可交互 slider**

将 264-271 行：

```tsx
      {/* 进度条 */}
      <div className={styles.progressBar}>
        <div
          className={styles.progressFill}
          style={{ width: `${task.progress}%` }}
        />
      </div>
      <span className={styles.progressText}>{task.progress}%</span>
```

替换为：

```tsx
      {/* 进度条（可拖动 / 点击 / 键盘调整） */}
      <input
        type="range"
        className={styles.progressSlider}
        min={0}
        max={100}
        step={5}
        value={task.progress}
        style={{ '--p': `${task.progress}%` } as React.CSSProperties}
        title="调整进度"
        aria-label={`${task.title} 进度 ${task.progress}%`}
        onChange={(e) => {
          const value = Number(e.target.value);
          onUpdate(task.id, { progress: value, completed: value >= 100 });
        }}
      />
      <span className={styles.progressText}>{task.progress}%</span>
```

- [ ] **Step 2: saveEdit 增加完成联动**

在 `saveEdit` 的 `onUpdate(task.id, {...})` patch 对象中，`progress: editProgress,` 之后增加一行：

```tsx
      progress: editProgress,
      completed: editProgress >= 100,
```

- [ ] **Step 3: 重写 CSS**

将 index.module.css 中 `.progressBar` 与 `.progressFill` 两个规则替换为：

```css
.progressSlider {
  -webkit-appearance: none;
  appearance: none;
  display: block;
  width: 100%;
  height: 12px;
  margin-top: 6px;
  border-radius: 6px;
  background: linear-gradient(to right, #22c55e var(--p, 0%), #e2e8f0 var(--p, 0%));
  outline: none;
  cursor: pointer;
}
.progressSlider:focus-visible {
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.3);
}
.progressSlider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #22c55e;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  opacity: 0;
  transition: opacity 0.15s;
}
.progressSlider:hover::-webkit-slider-thumb,
.progressSlider:focus-visible::-webkit-slider-thumb,
.progressSlider:active::-webkit-slider-thumb {
  opacity: 1;
}
.progressSlider::-moz-range-track {
  background: transparent;
  height: 12px;
  border-radius: 6px;
}
.progressSlider::-moz-range-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #22c55e;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
  opacity: 0;
  transition: opacity 0.15s;
}
.progressSlider:hover::-moz-range-thumb,
.progressSlider:focus-visible::-moz-range-thumb,
.progressSlider:active::-moz-range-thumb {
  opacity: 1;
}
```

同时把 `.progressText` 的 `margin-top: 2px` 调整为 `margin-top: 4px`。

- [ ] **Step 4: 类型检查**

Run: `npm run typecheck`
Expected: 无错误输出，exit 0

- [ ] **Step 5: 提交**

```bash
git add src/components/TaskList/TaskItem.tsx src/components/TaskList/index.module.css
git commit -m "feat(task): 列表页进度条支持直接拖动调整并联动完成状态"
```
