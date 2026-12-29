'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFile } = require('node:child_process');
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
const { createSideData } = require('./side-data');
const { buildMarkdown } = require('./markdown');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const isDev = process.argv.includes('--dev');
const CONFIG_FILE = path.join(__dirname, '..', 'config.json');

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) || {};
  } catch (err) {
    console.warn('[config] 读取 config.json 失败，使用默认同步目录:', err.message);
    return {};
  }
}

function resolveSyncDir(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  return value.trim().replace(/^~(?=\/|$)/, os.homedir());
}

const config = readConfig();
const DEFAULT_SYNC_DIR =
  resolveSyncDir(config.syncDir) || path.join(os.homedir(), 'Documents/三端同步/待办数据');
const SYNC_DIR = process.env.WORKBENCH_SYNC_DIR || DEFAULT_SYNC_DIR;
const TRAY_ICON_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAANElEQVR4nGNgGLTAv+b/f2RMtkaSDCKkmaAhFBlArGachgwDAwY+Fog1BK9mfAYRrZHuAAA4fzgAfyHn6gAAAABJRU5ErkJggg==';

let store;
let sideData;
let ballWin = null;
let panelWin = null;
let fullWin = null;
let phrasesWin = null;
let lastFocusWin = null;
let lastFocusInfo = null;
let tray = null;
let dragState = null;
let panelDragState = null;
let syncWatcher = null;
let syncWatchTimer = null;
let currentBallPos = null;
let shortcutInfo = { accelerator: 'Alt+Space', ok: true, error: null };
let fullShortcutInfo = { accelerator: '', ok: true, error: null };
let phrasesShortcutInfo = { accelerator: 'Alt+P', ok: true, error: null };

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
  const settings = store.load().settings;
  settings.ballPos = pos;
  store.saveLocalSettings(settings);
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

function registerShortcuts(panelAcc, fullAcc, phrasesAcc) {
  globalShortcut.unregisterAll();
  shortcutInfo = registerOneShortcut('panel', panelAcc || 'Alt+Space', () => togglePanel());
  fullShortcutInfo = registerOneShortcut('full', fullAcc || '', () => createFullWindow());
  phrasesShortcutInfo = registerOneShortcut('phrases', phrasesAcc || 'Alt+P', () => togglePhrases());
  return { panel: shortcutInfo, full: fullShortcutInfo, phrases: phrasesShortcutInfo };
}

function createPhrasesWindow() {
  phrasesWin = new BrowserWindow({
    width: 560,
    height: 240,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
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
  phrasesWin.loadFile(path.join(__dirname, 'renderer', 'phrases.html'));
  phrasesWin.setAlwaysOnTop(true, 'floating');
  phrasesWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  phrasesWin.setHiddenInMissionControl(true);

  phrasesWin.on('blur', () => {
    if (phrasesWin && phrasesWin.isVisible()) phrasesWin.hide();
  });
  phrasesWin.on('close', (e) => {
    e.preventDefault();
    phrasesWin.hide();
  });
  phrasesWin.on('closed', () => {
    phrasesWin = null;
  });
}

let pasteWarningShown = false;
function pasteIntoPreviousApp() {
  execFile('osascript', ['-e', 'delay 0.15\ntell application "System Events" to keystroke "v" using command down'], { timeout: 3000 }, (err) => {
    if (err) {
      console.warn('[phrases] 自动粘贴失败，内容已在剪贴板:', err.message);
      if (!pasteWarningShown) {
        pasteWarningShown = true;
        dialog.showMessageBox({
          type: 'warning',
          title: '需要辅助功能权限',
          message: '自动键入常用语句需要辅助功能权限',
          detail: '请到「系统设置 → 隐私与安全性 → 辅助功能」中允许 FloatWorkbench（或 Electron）控制电脑，之后按 Enter 即可直接粘贴到光标处。当前内容已复制到剪贴板，可手动 ⌘V。',
          buttons: ['知道了'],
        }).catch(() => {});
      }
    }
  });
}

async function togglePhrases() {
  if (!phrasesWin) return;
  if (phrasesWin.isVisible()) {
    phrasesWin.hide();
    return;
  }
  lastFocusWin = null;
  lastFocusInfo = null;
  const focused = BrowserWindow.getFocusedWindow();
  const candidates = focused
    ? [focused]
    : BrowserWindow.getAllWindows().filter((w) =>
        w !== phrasesWin && w !== ballWin && !w.isDestroyed() && w.webContents && w.isVisible());
  for (const w of candidates) {
    try {
      const info = await w.webContents.executeJavaScript(`(() => {
        const el = document.activeElement;
        if (!el || !['INPUT', 'TEXTAREA'].includes(el.tagName)) return null;
        if (!document.hasFocus() && !${Boolean(focused)}) return null;
        return { id: el.id || '', name: el.getAttribute('name') || '', cls: el.className || '', start: el.selectionStart, end: el.selectionEnd };
      })()`);
      if (info) { lastFocusWin = w; lastFocusInfo = info; break; }
    } catch (_) {}
  }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const size = phrasesWin.getBounds();
  const x = Math.round(display.x + (display.width - size.width) / 2);
  const y = Math.round(display.y + Math.max(40, display.height * 0.18));
  phrasesWin.setBounds({ x, y, width: size.width, height: size.height });
  phrasesWin.show();
  phrasesWin.focus();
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
      { label: '常用语句速查', click: () => togglePhrases() },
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

function clampPanelPos(pos) {
  const size = panelWin.getBounds();
  const display = screen.getDisplayMatching({ x: pos.x, y: pos.y, width: size.width, height: size.height });
  const wa = display.workArea;
  return {
    x: Math.round(Math.min(Math.max(pos.x, wa.x + 4), wa.x + wa.width - size.width - 4)),
    y: Math.round(Math.min(Math.max(pos.y, wa.y + 4), wa.y + wa.height - size.height - 4)),
  };
}

function persistPanelPos(pos) {
  const settings = store.load().settings;
  settings.panelPos = pos;
  store.saveLocalSettings(settings);
}

function createPanel() {
  panelWin = new BrowserWindow({
    width: 640,
    height: 760,
    minWidth: 480,
    minHeight: 500,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    movable: true,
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

function positionAndShowPanel() {
  const saved = store.load().settings.panelPos;
  if (saved) {
    const size = panelWin.getBounds();
    const pos = clampPanelPos(saved);
    panelWin.setBounds({ ...pos, width: size.width, height: size.height });
  } else {
    placePanelNearBall();
  }
  // showInactive：呼出时不主动抢当前前台应用的焦点
  panelWin.showInactive();
}

function togglePanel() {
  if (!panelWin) return;
  if (panelWin.isVisible()) {
    panelWin.hide();
  } else {
    positionAndShowPanel();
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
      { label: '常用语句速查', click: () => togglePhrases() },
      { label: '重置悬浮球位置', click: () => resetBallPosition() },
      { type: 'separator' },
      { label: `快捷键：${shortcutInfo.accelerator}  ${shortcutInfo.ok ? '' : '(未生效)'}`, enabled: false },
      { label: `语句速查：${phrasesShortcutInfo.accelerator}  ${phrasesShortcutInfo.ok ? '' : '(未生效)'}`, enabled: false },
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
    syncPath: store.syncDir,
    ...shortcutInfo,
    fullShortcut: fullShortcutInfo.accelerator,
    fullShortcutOk: fullShortcutInfo.ok,
    fullShortcutError: fullShortcutInfo.error,
    phrasesShortcut: phrasesShortcutInfo.accelerator,
    phrasesShortcutOk: phrasesShortcutInfo.ok,
    phrasesShortcutError: phrasesShortcutInfo.error,
  }));

  ipcMain.handle('settings:setShortcuts', (_event, payload) => {
    const p = payload || {};
    const panelAcc = typeof p.panel === 'string' && p.panel.trim() ? p.panel.trim() : 'Alt+Space';
    const fullAcc = typeof p.full === 'string' ? p.full.trim() : '';
    const phrasesAcc = typeof p.phrases === 'string' && p.phrases.trim() ? p.phrases.trim() : 'Alt+P';
    const result = registerShortcuts(panelAcc, fullAcc, phrasesAcc);
    const settings = store.load().settings;
    settings.shortcut = result.panel.ok ? result.panel.accelerator : settings.shortcut;
    settings.fullShortcut = fullAcc;
    settings.phrasesShortcut = result.phrases.ok ? result.phrases.accelerator : settings.phrasesShortcut;
    store.saveLocalSettings(settings);
    broadcastState(_event.sender);
    return result;
  });

  ipcMain.handle('phrases:toggle', () => togglePhrases());
  ipcMain.handle('phrases:load', () => sideData.readPhrases());
  ipcMain.handle('phrases:delete', (_event, text) => {
    if (typeof text !== 'string' || !text) return sideData.readPhrases();
    const list = sideData.readPhrases();
    const i = list.indexOf(text);
    if (i >= 0) list.splice(i, 1);
    return sideData.savePhrases(list);
  });
  ipcMain.handle('phrases:update', (_event, payload) => {
    const list = sideData.readPhrases();
    const i = Number(payload && payload.index);
    const text = payload && payload.text;
    if (!Number.isInteger(i) || i < 0 || i >= list.length || typeof text !== 'string') return list;
    const clean = text.trim();
    if (!clean) return list;
    list[i] = clean;
    return sideData.savePhrases(list);
  });
  ipcMain.handle('note:load', () => sideData.readNote());
  ipcMain.handle('note:save', (_event, text) => sideData.saveNote(text));
  ipcMain.handle('phrases:copy', (_event, text) => {
    if (typeof text !== 'string' || !text) return false;
    clipboard.writeText(text);
    return true;
  });
  ipcMain.handle('phrases:insert', async (_event, text) => {
    if (typeof text !== 'string' || !text) return { ok: false };
    clipboard.writeText(text);
    if (phrasesWin && phrasesWin.isVisible()) phrasesWin.hide();
    const win = lastFocusWin;
    const info = lastFocusInfo;
    lastFocusWin = null;
    lastFocusInfo = null;
    if (win && !win.isDestroyed() && info) {
      try {
        if (!win.isVisible()) win.showInactive();
        win.focus();
        setTimeout(() => {
          if (!win.isDestroyed()) win.webContents.send('phrases:insert-text', { text, info });
        }, 60);
        return { ok: true, target: 'app' };
      } catch (_) {}
    }
    pasteIntoPreviousApp();
    return { ok: true, target: 'system' };
  });
  ipcMain.handle('phrases:close', () => {
    if (phrasesWin && phrasesWin.isVisible()) phrasesWin.hide();
  });
  ipcMain.handle('phrases:resize', (_event, height) => {
    if (!phrasesWin || phrasesWin.isDestroyed()) return;
    const h = Math.round(Math.min(620, Math.max(120, Number(height) || 240)));
    const b = phrasesWin.getBounds();
    if (b.height === h) return;
    phrasesWin.setBounds({ x: b.x, y: b.y, width: b.width, height: h });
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

  ipcMain.handle('panel:drag-start', () => {
    if (!panelWin) return;
    panelDragState = {
      startBounds: panelWin.getBounds(),
      startCursor: screen.getCursorScreenPoint(),
    };
  });

  ipcMain.handle('panel:drag-move', () => {
    if (!panelDragState || !panelWin) return;
    const cursor = screen.getCursorScreenPoint();
    const pos = clampPanelPos({
      x: panelDragState.startBounds.x + (cursor.x - panelDragState.startCursor.x),
      y: panelDragState.startBounds.y + (cursor.y - panelDragState.startCursor.y),
    });
    panelWin.setBounds({ ...pos, width: panelDragState.startBounds.width, height: panelDragState.startBounds.height });
  });

  ipcMain.handle('panel:drag-end', () => {
    if (panelDragState && panelWin) persistPanelPos(clampPanelPos(panelWin.getBounds()));
    panelDragState = null;
  });
}

function watchSyncDir() {
  const watched = new Set([
    'data.json',
    path.basename(sideData.notesPath),
    path.basename(sideData.phrasesPath),
  ]);
  const trigger = () => {
    clearTimeout(syncWatchTimer);
    syncWatchTimer = setTimeout(() => {
      try {
        const res = store.reloadFromDisk();
        if (res.changed) {
          console.info('[sync] 检测到外部数据更新，已刷新');
          broadcastState();
        }
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.webContents || win.webContents.isDestroyed()) continue;
          win.webContents.send('side-data:updated');
        }
      } catch (err) {
        console.error('[sync] 重载失败:', err.message);
      }
    }, 300);
  };
  try {
    syncWatcher = fs.watch(store.syncDir, (_eventType, filename) => {
      if (filename && !watched.has(filename)) return;
      trigger();
    });
    syncWatcher.on('error', (err) => console.error('[sync] 监听异常:', err.message));
  } catch (err) {
    console.error('[sync] 无法监听同步目录:', err.message);
  }
  for (const file of [sideData.notesPath, sideData.phrasesPath]) {
    const dir = path.dirname(file);
    const name = path.basename(file);
    if (dir === store.syncDir) continue;
    try {
      fs.watch(dir, (_eventType, filename) => { if (filename === name) trigger(); });
    } catch (err) {
      console.error('[sync] 无法监听文件:', file, err.message);
    }
  }
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') app.setActivationPolicy('accessory');
  store = createStore({ syncDir: SYNC_DIR, localDir: app.getPath('userData') });
  const legacyNote = (() => {
    try {
      return JSON.parse(fs.readFileSync(path.join(store.syncDir, 'data.json'), 'utf8')).tempNote;
    } catch (_) {
      return null;
    }
  })();
  sideData = createSideData(readConfig(), store.syncDir, legacyNote);
  const state = store.load();
  registerShortcuts(state.settings.shortcut, state.settings.fullShortcut, state.settings.phrasesShortcut);
  setupIpc();
  createBall();
  createPanel();
  createPhrasesWindow();
  createTray();
  watchSyncDir();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (syncWatcher) syncWatcher.close();
  if (syncWatchTimer) clearTimeout(syncWatchTimer);
});

app.on('second-instance', () => {
  if (panelWin) positionAndShowPanel();
});
