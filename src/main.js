'use strict';

const path = require('node:path');
const fs = require('node:fs');
const electron = require('electron');

// 部分 IDE/沙箱会注入 ELECTRON_RUN_AS_NODE=1，导致主进程被当成纯 Node 脚本执行；
// 此时剥离该变量并重新以 GUI 模式拉起自身。
if (typeof electron.app === 'undefined') {
  const { spawn } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.execPath, [path.join(__dirname, '..'), ...process.argv.slice(2)], {
    env,
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  process.exit(0);
}

const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  screen,
  Tray,
  Menu,
  nativeImage,
  dialog,
  clipboard,
} = require('electron');

const { createStore } = require('./store');
const { buildMarkdown } = require('./markdown');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const isDev = process.argv.includes('--dev');
const TRAY_ICON_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAANElEQVR4nGNgGLTAv+b/f2RMtkaSDCKkmaAhFBlArGachgwDAwY+Fog1BK9mfAYRrZHuAAA4fzgAfyHn6gAAAABJRU5ErkJggg==';

let store;
let ballWin = null;
let panelWin = null;
let fullWin = null;
let tray = null;
let dragState = null;
let currentBallPos = null;
let shortcutInfo = { accelerator: 'Alt+Space', ok: true, error: null };
let fullShortcutInfo = { accelerator: '', ok: true, error: null };

function defaultBallPos() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - 72, y: wa.y + 28 };
}

function clampBallPos(pos) {
  const display = screen.getDisplayMatching({ x: pos.x, y: pos.y, width: 56, height: 56 });
  const wa = display.workArea;
  return {
    x: Math.round(Math.min(Math.max(pos.x, wa.x + 4), wa.x + wa.width - 60)),
    y: Math.round(Math.min(Math.max(pos.y, wa.y + 4), wa.y + wa.height - 60)),
  };
}

function persistBallPos(pos) {
  currentBallPos = pos;
  const state = store.load();
  state.settings.ballPos = pos;
  store.save(state);
}

function registerOneShortcut(label, accelerator, handler) {
  if (!accelerator) return { accelerator: '', ok: true, error: null };
  try {
    const ok = globalShortcut.register(accelerator, handler);
    if (!ok) throw new Error('快捷键已被系统或其他应用占用');
    return { accelerator, ok: true, error: null };
  } catch (err) {
    console.error(`[shortcut:${label}] 注册失败:`, accelerator, err.message);
    return { accelerator, ok: false, error: err.message };
  }
}

function registerShortcuts(panelAcc, fullAcc) {
  globalShortcut.unregisterAll();
  shortcutInfo = registerOneShortcut('panel', panelAcc || 'Alt+Space', () => togglePanel());
  fullShortcutInfo = registerOneShortcut('full', fullAcc || '', () => createFullWindow());
  return { panel: shortcutInfo, full: fullShortcutInfo };
}

function createBall() {
  const pos = clampBallPos(store.load().settings.ballPos || defaultBallPos());
  currentBallPos = pos;

  ballWin = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: 56,
    height: 56,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  ballWin.loadFile(path.join(__dirname, 'renderer', 'ball.html'));
  ballWin.setAlwaysOnTop(true, 'floating');
  ballWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  ballWin.setHiddenInMissionControl(true);

  ballWin.webContents.on('context-menu', () => {
    Menu.buildFromTemplate([
      { label: '打开 / 收起工作台', click: () => togglePanel() },
      { label: '打开全屏窗口', click: () => createFullWindow() },
      { label: '重置悬浮球位置', click: () => resetBallPosition() },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]).popup({ window: ballWin });
  });

  ballWin.on('closed', () => {
    ballWin = null;
  });
}

function placePanelNearBall() {
  if (!panelWin || !ballWin) return;
  const b = ballWin.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const size = panelWin.getBounds();

  let x = b.x + 68;
  if (x + size.width > wa.x + wa.width - 8) x = b.x - size.width - 12;
  x = Math.min(Math.max(x, wa.x + 8), wa.x + wa.width - size.width - 8);

  let y = b.y;
  if (y + size.height > wa.y + wa.height - 8) y = wa.y + wa.height - size.height - 8;
  y = Math.min(Math.max(y, wa.y + 8), wa.y + wa.height - size.height - 8);

  panelWin.setBounds({ x: Math.round(x), y: Math.round(y), width: size.width, height: size.height });
}

function createPanel() {
  panelWin = new BrowserWindow({
    width: 520,
    height: 760,
    minWidth: 400,
    minHeight: 500,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    visibleOnAllWorkspaces: true,
    skipTaskbar: true,
    fullscreenable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  panelWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  panelWin.setAlwaysOnTop(true, 'floating');
  panelWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panelWin.setHiddenInMissionControl(true);
  if (isDev) panelWin.webContents.openDevTools({ mode: 'detach' });

  // 点击面板外自动收起（设置项控制）
  panelWin.on('blur', () => {
    if (store.load().settings.hideOnBlur && panelWin && panelWin.isVisible()) panelWin.hide();
  });

  panelWin.on('close', (e) => {
    e.preventDefault();
    panelWin.hide();
  });
  panelWin.on('closed', () => {
    panelWin = null;
  });
}

function togglePanel() {
  if (!panelWin) return;
  if (panelWin.isVisible()) {
    panelWin.hide();
  } else {
    placePanelNearBall();
    // showInactive：呼出时不主动抢当前前台应用的焦点
    panelWin.showInactive();
  }
}

function resetBallPosition() {
  const pos = clampBallPos(defaultBallPos());
  ballWin.setBounds({ ...pos, width: 56, height: 56 });
  persistBallPos(pos);
}

function broadcastState(exceptWebContents) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents || win.webContents.isDestroyed()) continue;
    if (exceptWebContents && win.webContents === exceptWebContents) continue;
    win.webContents.send('state:updated');
  }
}

function createFullWindow() {
  if (fullWin && !fullWin.isDestroyed()) {
    if (fullWin.isMinimized()) fullWin.restore();
    fullWin.show();
    fullWin.focus();
    return;
  }
  app.setActivationPolicy('regular');
  if (ballWin && !ballWin.isDestroyed()) ballWin.hide();
  if (panelWin && !panelWin.isDestroyed()) panelWin.hide();

  fullWin = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'FloatWorkbench · 全屏工作台',
    autoHideMenuBar: true,
    backgroundColor: '#fafbfe',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  fullWin.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: { mode: 'full' } });
  fullWin.once('ready-to-show', () => {
    fullWin.show();
    fullWin.setFullScreen(true);
  });
  fullWin.on('closed', () => {
    fullWin = null;
    app.setActivationPolicy('accessory');
    if (ballWin && !ballWin.isDestroyed()) ballWin.show();
  });
}

function closeFullWindow() {
  if (fullWin && !fullWin.isDestroyed()) fullWin.close();
}

function createTray() {
  const icon = nativeImage.createFromDataURL(`data:image/png;base64,${TRAY_ICON_BASE64}`);
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('FloatWorkbench · 个人工作管理台');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开 / 收起工作台', click: () => togglePanel() },
      { label: '打开全屏窗口', click: () => createFullWindow() },
      { label: '重置悬浮球位置', click: () => resetBallPosition() },
      { type: 'separator' },
      { label: `快捷键：${shortcutInfo.accelerator}  ${shortcutInfo.ok ? '' : '(未生效)'}`, enabled: false },
      { label: '退出', click: () => app.quit() },
    ])
  );
  tray.on('click', () => togglePanel());
}

function setupIpc() {
  ipcMain.handle('store:load', () => store.load());

  ipcMain.handle('store:save', (_event, incoming) => {
    const state = store.sanitize(incoming);
    // 悬浮球位置由主进程独占维护，防止 UI 保存旧值导致回退
    state.settings.ballPos = currentBallPos;
    const saved = store.save(state);
    broadcastState(_event.sender);
    return saved;
  });

  ipcMain.handle('app:togglePanel', () => togglePanel());
  ipcMain.handle('app:hidePanel', () => panelWin && panelWin.hide());
  ipcMain.handle('app:openFullWindow', () => createFullWindow());
  ipcMain.handle('app:closeFullWindow', () => closeFullWindow());
  ipcMain.handle('app:quit', () => app.quit());

  ipcMain.handle('app:meta', () => ({
    version: app.getVersion(),
    dataPath: store.filePath,
    ...shortcutInfo,
    fullShortcut: fullShortcutInfo.accelerator,
    fullShortcutOk: fullShortcutInfo.ok,
    fullShortcutError: fullShortcutInfo.error,
  }));

  ipcMain.handle('settings:setShortcuts', (_event, payload) => {
    const p = payload || {};
    const panelAcc = typeof p.panel === 'string' && p.panel.trim() ? p.panel.trim() : 'Alt+Space';
    const fullAcc = typeof p.full === 'string' ? p.full.trim() : '';
    const result = registerShortcuts(panelAcc, fullAcc);
    const state = store.load();
    state.settings.shortcut = result.panel.ok ? result.panel.accelerator : state.settings.shortcut;
    state.settings.fullShortcut = fullAcc;
    store.save(state);
    broadcastState(_event.sender);
    return result;
  });

  ipcMain.handle('export:markdownText', (_event, options) =>
    buildMarkdown(store.load(), options || {})
  );

  ipcMain.handle('export:clipboard', (_event, options) => {
    const text = buildMarkdown(store.load(), options || {});
    clipboard.writeText(text);
    return { ok: true, length: text.length };
  });

  ipcMain.handle('export:markdown', async (_event, options) => {
    const text = buildMarkdown(store.load(), options || {});
    const today = new Date().toISOString().slice(0, 10);
    let suffix = '';
    if (options && options.scope === 'day' && options.date) suffix = `-${options.date}`;
    if (options && options.scope === 'project') suffix = '-project';
    const defaultPath = path.join(app.getPath('documents'), `workbench-${today}${suffix}.md`);
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return { canceled: true };
    try {
      fs.writeFileSync(filePath, text, 'utf8');
      return { canceled: false, filePath };
    } catch (err) {
      return { canceled: false, error: err.message };
    }
  });

  ipcMain.handle('ball:drag-start', () => {
    if (!ballWin) return;
    dragState = {
      startBounds: ballWin.getBounds(),
      startCursor: screen.getCursorScreenPoint(),
    };
  });

  ipcMain.handle('ball:drag-move', () => {
    if (!dragState || !ballWin) return;
    const cursor = screen.getCursorScreenPoint();
    const pos = clampBallPos({
      x: dragState.startBounds.x + (cursor.x - dragState.startCursor.x),
      y: dragState.startBounds.y + (cursor.y - dragState.startCursor.y),
    });
    ballWin.setBounds({ ...pos, width: 56, height: 56 });
    currentBallPos = pos;
  });

  ipcMain.handle('ball:drag-end', () => {
    if (dragState && currentBallPos) persistBallPos(currentBallPos);
    dragState = null;
  });

  ipcMain.handle('ball:reset-position', () => resetBallPosition());
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') app.setActivationPolicy('accessory');
  store = createStore(app.getPath('userData'));
  const state = store.load();
  registerShortcuts(state.settings.shortcut, state.settings.fullShortcut);
  setupIpc();
  createBall();
  createPanel();
  createTray();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('second-instance', () => {
  if (panelWin) {
    placePanelNearBall();
    panelWin.showInactive();
  }
});
