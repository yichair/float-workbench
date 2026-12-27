# FloatWorkbench 设计文档

> 个人工作管理悬浮工作台 · macOS 桌面应用（Electron）
> 版本 1.0 · 2026-12-27

## 1. 背景与目标

个人任务管理常见痛点是「记录工具」与「当前工作窗口」割裂：切到 Todo 应用意味着打断当前编码/文档上下文。本应用定位为**常驻浮层**，始终悬浮在当前窗口之上，不进入 Dock 与 ⌘+Tab 应用切换列表，用悬浮球或全局快捷键瞬时呼出/收起。

核心目标：

| # | 需求 | 实现 |
|---|---|---|
| 1 | 分项目管理当前任务 | 项目 CRUD（名称/颜色/归档），任务归属项目，按项目分组、筛选、统计 |
| 2 | 每日视图，任务拖到当天 | 日期导航 + 当日计划列表 + 任务池，HTML5 拖拽安排/移除/排序，勾选完成 |
| 3 | 悬浮球 / 快捷键快捷开关，不切 Mac 窗口 | 置顶无边框浮层窗口 + `accessory` 激活策略 + 全局快捷键 `⌥Space` |
| 4 | 录入的需求可按 Markdown 导出 | 需求正文以 Markdown 原文保存，支持按全部/项目/日期导出 `.md` 文件及复制 |

非目标：多端同步、团队协作、登录鉴权、日历系统双向集成。数据单机本地存储，避免账号与网络依赖。

## 2. 技术选型

| 维度 | 选择 | 理由 |
|---|---|---|
| 运行形态 | Electron 桌面 APP | 网页无法置顶于其他应用之上，也无法注册全局快捷键；Electron 可用原生窗口属性实现浮层 |
| 前端 | 原生 HTML + CSS + JavaScript | 面板精简、无构建链、启动快，便于直接改代码 |
| 持久化 | 本地 JSON 文件（原子写 + 备份） | 个人量级（数百任务）足够，零原生编译依赖，数据可读可手工备份 |
| 导出 | 主进程生成 Markdown + 系统保存对话框 | 与渲染进程隔离文件权限，导出结果可直接进 Git / 笔记库 |

## 3. 架构设计

```mermaid
flowchart LR
  subgraph OS["macOS"]
    GS["全局快捷键 ⌥Space"]
    CUR["当前前台应用窗口"]
  end
  subgraph APP["FloatWorkbench (Electron 主进程)"]
    BALL["悬浮球窗口<br/>focusable:false · alwaysOnTop"]
    PANEL["主面板窗口<br/>alwaysOnTop · visibleOnAllWorkspaces"]
    STORE["store.js<br/>JSON 原子持久化"]
    MD["markdown.js<br/>导出生成器"]
    IPC["preload.js / contextBridge"]
  end
  UI["renderer<br/>项目管理 / 每日拖拽 / 需求编辑"]
  DISK[("userData/data.json<br/>+ data.json.bak")]

  GS -->|toggle| PANEL
  BALL -->|单击 toggle| PANEL
  BALL -->|拖拽 setBounds| PANEL
  CUR -.浮于其上.-> PANEL
  UI <--> IPC <--> STORE
  IPC <--> MD
  STORE <--> DISK
  MD -->|dialog.showSaveDialog| DISK
```

### 3.1 「不切换窗口」的实现策略（关键设计）

macOS 上普通 Electron 应用点击窗口会激活 App 并出现在 Dock / ⌘+Tab 中。本应用组合以下设置消除切换感：

1. `app.setActivationPolicy('accessory')` — 应用不出现在 Dock、菜单栏应用切换与 ⌘+Tab 列表中。
2. 两个窗口均 `alwaysOnTop: true` + `setAlwaysOnTop(true, 'floating')` — 浮于普通窗口之上，层级低于系统菜单栏与全屏模态。
3. `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` + `setHiddenInMissionControl(true)` — 跨桌面与全屏可见，不进入调度中心。
4. 悬浮球 `focusable: false` — 永远不夺取键盘焦点；拖拽由主进程根据 `screen.getCursorScreenPoint()` 计算增量并 `setBounds`。
5. 主面板呼出时调用 `showInactive()` — 显示但不主动抢当前应用的键盘焦点；用户点击面板内输入框时才临时进入输入态，当前应用窗口仍原样留在下方，不产生「切到另一个窗口」的视觉切换。
6. 可选「失焦自动收起」：点击面板外区域时 `hide()`，进一步贴近浮层交互。

> **系统边界说明**：Electron 的 `BrowserWindow` 基于普通 `NSWindow`。当用户在面板内编辑文本时，macOS 可能将该 App 短暂记为 active（但因 `accessory` 策略不会切 Dock/⌘+Tab，原窗口也不会被遮挡切换）。若要求编辑时严格保持前台应用为 non-activating 状态，需要原生 `NSPanel` + `.nonactivatingPanel` 风格（Swift/ObjC 原生模块），本版本不做该复杂度，见第 8 节演进方向。

### 3.2 窗口与交互

- **悬浮球**：56×56 透明圆角，默认位于屏幕右上角菜单栏下方；按住拖动更新位置并持久化；单击切换主面板；右键菜单提供「打开面板 / 重置位置 / 退出」。
- **主面板**：默认 420×620，可调整大小，透明无边框带圆角与阴影；顶栏可拖拽移动；按 `Esc` 收起；提供「今日 / 项目 / 全部」三个视图。

## 4. 数据模型

数据文件：`app.getPath('userData')/data.json`（macOS 通常为 `~/Library/Application Support/float-workbench/data.json`）。每次保存先写 `data.json.tmp` 再 `renameSync` 替换，首次写入前将旧文件备份为 `data.json.bak`。

```ts
interface State {
  version: 1;
  projects: Array<{
    id: string;            // 短随机 ID
    name: string;
    color: string;         // #RRGGBB
    archived: boolean;
    createdAt: string;     // ISO8601
  }>;
  tasks: Array<{
    id: string;
    projectId: string | null;
    title: string;
    requirement: string;   // Markdown 原文
    status: 'todo' | 'doing' | 'done';
    priority: 1 | 2 | 3;   // 1 高 / 2 中 / 3 低
    tags: string[];
    dueDate: string | null;// YYYY-MM-DD
    createdAt: string;
    updatedAt: string;
  }>;
  dailyPlans: Record<string, string[]>; // 'YYYY-MM-DD' -> 有序 taskId 列表
  settings: {
    shortcut: string;      // Electron Accelerator，默认 'Alt+Space'
    hideOnBlur: boolean;
    ballPos: { x: number; y: number } | null;
  };
}
```

不变量：
- `dailyPlans` 中的 taskId 必须存在于 `tasks`；删除任务时同步清理所有日期的引用。
- 同一任务可出现在多个日期（允许「连续几天推进」），也可不属于任何日期（留在任务池）。
- 删除项目时不删除任务，任务 `projectId` 置为 `null`（归入「未分组」）。

## 5. IPC 协议

通过 `preload.js` 的 `contextBridge.exposeInMainWorld('desktop', api)` 暴露最小接口，渲染进程不直接访问 Node：

| 通道 | 方向 | 说明 |
|---|---|---|
| `store:load` | invoke | 读取完整 state，首次运行返回带默认项目的初始化数据 |
| `store:save` | invoke | 校验并原子写入 state |
| `export:markdown` | invoke | `{ scope: 'all' \| 'project' \| 'day', projectId?, date? }` → 弹保存对话框写文件 |
| `export:markdownText` | invoke | 返回 Markdown 字符串 |
| `export:clipboard` | invoke | 生成 Markdown 并写入系统剪贴板 |
| `app:togglePanel` | invoke | 呼出/收起主面板 |
| `app:hidePanel` | invoke | 收起主面板 |
| `app:quit` | invoke | 退出应用 |
| `ball:drag-start` / `ball:drag-move` / `ball:drag-end` / `ball:reset-position` | invoke | 主进程读取全局光标位置移动悬浮球并持久化；重置位置 |
| `settings:setShortcut` | invoke | 重注册全局快捷键，失败返回错误原因 |
| `app:meta` | invoke | 返回版本、数据文件路径与快捷键注册状态 |

## 6. 交互与界面设计

### 6.1 今日视图（默认）
- 顶部日期条：`‹` / `今天` / `›` 与日期选择器，显示当日计划数、完成数。
- **今日计划区**（Drop Zone）：按 `dailyPlans[date]` 顺序显示任务卡片，支持卡片间拖拽排序、勾选完成、点击编辑、右侧 `×` 从当日移除。
- **任务池**：显示未安排到该日的任务（可按项目筛选、搜索），可拖入今日计划区；同样支持从今日计划拖回任务池以移除安排。
- 顶部「+ 新建任务」快速录入标题、项目、需求正文。

### 6.2 项目视图
- 项目标签条（含「全部」「未分组」），支持新建/重命名/换色/归档。
- 按状态分组展示任务；每个任务可直接「安排到今天」，也可拖到悬浮球/切到今日视图拖放。
- 显示项目任务总数与未完成数。

### 6.3 需求编辑
任务详情抽屉包含：标题、所属项目、状态（待办/进行中/已完成）、优先级、标签（逗号分隔）、截止日期、**需求正文（Markdown 文本域 + 预览切换）**。需求正文按原文保存与导出，不做富文本转换。

### 6.4 Markdown 导出格式

```markdown
# 工作管理导出

> 导出时间：2026-12-27 17:10
> 范围：全部任务 · 共 8 项

## 项目：Qcloud_IAAS_Infrastructure

### 待办
- [ ] **实现变更评审打分接口** `高` `截止 2026-12-30` `计划 2026-12-27`

  需求正文原样保留，可包含列表、代码块、表格等 Markdown 语法：

  - 支持按规则维度打分
  - 输出总分与建议

### 已完成
- [x] **梳理数据表结构** `中`

## 未分组
...
```

导出范围可选「全部 / 当前项目 / 当日计划」，文件名默认 `workbench-YYYY-MM-DD.md`（或带项目/日期后缀）。

## 7. 目录结构

```
float-workbench/
├── DESIGN.md                 # 本文档
├── package.json
└── src/
    ├── main.js               # Electron 主进程：窗口、快捷键、IPC、托盘菜单
    ├── preload.js            # contextBridge 安全桥
    ├── store.js              # state 读写、校验、原子持久化
    ├── markdown.js           # Markdown 导出生成
    └── renderer/
        ├── index.html        # 面板 DOM 结构
        ├── style.css         # 浮层样式、明暗主题
        └── app.js            # 状态管理、视图渲染、拖拽与编辑交互
```

## 8. 运行与打包

```bash
cd float-workbench
npm install
npm run start        # 启动；也可加 --dev 打开开发者工具
npm run check        # 语法检查
```

打包分发可用 `electron-builder`（本版本未预置打包脚本，按需添加 `build` 配置与 `dmg`/`zip` target）。首次运行会在 `userData` 下生成 `data.json`，并预置一个示例项目方便上手，可直接删除。

## 9. 风险与演进

| 风险 / 限制 | 说明与对策 |
|---|---|
| 全局快捷键被占用 | `⌥Space` 通常空闲；若注册失败，UI 提示并可在 `data.json` 的 `settings.shortcut` 改成如 `Alt+KeyK`，重启生效 |
| 辅助功能 / 输入监视权限 | 全局快捷键在 macOS 上可能需要系统授权；注册失败时主进程打印明确错误信息 |
| 全屏应用遮挡 | 使用 `visibleOnFullScreen: true` 与 `floating` 层级，但系统级全屏（如视频全屏播放）仍可能覆盖浮层 |
| 严格 non-activating 输入 | 如需编辑时绝对不改变前台应用激活态，用 Swift `NSPanel(.nonactivatingPanel)` 替换 Electron 面板窗口 |
| 数据误删 | 原子写 + `.bak` 备份；建议定期将 `data.json` 纳入个人 Git 或导出 Markdown 存档 |
| IDE 注入 `ELECTRON_RUN_AS_NODE=1` | 某些 IDE/沙箱内启动会把 Electron 当纯 Node 运行；`main.js` 检测到 `electron.app` 不存在时自动剥离该变量并重新拉起 GUI 进程，普通终端不受影响 |

后续可演进：菜单栏图标入口、iCloud/本地 Git 自动备份、需求 Markdown 双向导入、与变更评审打分流程对接。
