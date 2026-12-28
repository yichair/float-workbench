'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SHARED_FILE = 'data.json';
const LOCAL_FILE = 'local.json';
const BASE_FILE = 'sync-base.json';
const BAK_FILE = 'data.json.bak';
const TMP_FILE = '.data.json.tmp';

function uid() {
  return crypto.randomBytes(4).toString('hex');
}

function nowIso() {
  return new Date().toISOString();
}

function defaultSettings() {
  return {
    shortcut: 'Alt+Space',
    fullShortcut: '',
    phrasesShortcut: 'Alt+P',
    hideOnBlur: false,
    ballPos: null,
    panelPos: null,
  };
}

function parsePos(pos) {
  return pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
    ? { x: Math.round(pos.x), y: Math.round(pos.y) }
    : null;
}

function defaultState() {
  return {
    version: 1,
    projects: [],
    tasks: [],
    dailyPlans: {},
    planSlots: {},
    settings: defaultSettings(),
  };
}

/** 规范化数据，避免脏 JSON 导致渲染崩溃 */
function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;

  const projects = Array.isArray(raw.projects)
    ? raw.projects
        .filter((p) => p && typeof p === 'object' && typeof p.id === 'string')
        .map((p) => ({
          id: p.id,
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : '未命名分组',
          color: typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : '#4f7cff',
          archived: Boolean(p.archived),
          createdAt: typeof p.createdAt === 'string' ? p.createdAt : nowIso(),
        }))
    : base.projects;

  const projectIds = new Set(projects.map((p) => p.id));
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter((t) => t && typeof t === 'object' && typeof t.id === 'string')
        .map((t) => ({
          id: t.id,
          projectId: projectIds.has(t.projectId) ? t.projectId : null,
          title: typeof t.title === 'string' ? t.title : '',
          requirement: typeof t.requirement === 'string' ? t.requirement : '',
          status: ['todo', 'doing', 'done'].includes(t.status) ? t.status : 'todo',
          priority: Number(t.priority) === 1 ? 1 : 2,
          tags: [],
          startAt: typeof t.startAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.startAt) ? t.startAt : null,
          endAt: typeof t.endAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.endAt) ? t.endAt : null,
          planStart: typeof t.planStart === 'string' && /^\d{2}:\d{2}$/.test(t.planStart) ? t.planStart : null,
          planEnd: typeof t.planEnd === 'string' && /^\d{2}:\d{2}$/.test(t.planEnd) ? t.planEnd : null,
          createdAt: typeof t.createdAt === 'string' ? t.createdAt : nowIso(),
          updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : nowIso(),
        }))
    : [];

  const taskIds = new Set(tasks.map((t) => t.id));
  const dailyPlans = {};
  if (raw.dailyPlans && typeof raw.dailyPlans === 'object') {
    for (const [date, ids] of Object.entries(raw.dailyPlans)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(ids)) continue;
      const clean = [...new Set(ids.filter((id) => typeof id === 'string' && taskIds.has(id)))];
      if (clean.length) dailyPlans[date] = clean;
    }
  }

  const planSlots = {};
  if (raw.planSlots && typeof raw.planSlots === 'object') {
    for (const [date, slots] of Object.entries(raw.planSlots)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !slots || typeof slots !== 'object' || Array.isArray(slots)) continue;
      const clean = {};
      for (const [tid, s] of Object.entries(slots)) {
        if (/^\d{2}:\d{2}$/.test(s)) clean[tid] = s;
      }
      if (Object.keys(clean).length) planSlots[date] = clean;
    }
  }

  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  return {
    version: 1,
    projects,
    tasks,
    dailyPlans,
    planSlots,
    settings: {
      shortcut: typeof settings.shortcut === 'string' && settings.shortcut ? settings.shortcut : 'Alt+Space',
      fullShortcut: typeof settings.fullShortcut === 'string' ? settings.fullShortcut : '',
      phrasesShortcut: typeof settings.phrasesShortcut === 'string' ? settings.phrasesShortcut : 'Alt+P',
      hideOnBlur: Boolean(settings.hideOnBlur),
      ballPos: parsePos(settings.ballPos),
      panelPos: parsePos(settings.panelPos),
    },
  };
}

function toBusiness(state) {
  return {
    version: 1,
    projects: state.projects || [],
    tasks: state.tasks || [],
    dailyPlans: state.dailyPlans || {},
    planSlots: state.planSlots || {},
  };
}

function hashText(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function same(a, b) {
  return stableStringify(a) === stableStringify(b);
}

function entityVersion(e) {
  return Date.parse(e.updatedAt || e.createdAt || '') || 0;
}

/** 三方合并 id -> 实体对象（projects / tasks） */
function mergeEntities(baseList, localList, remoteList) {
  const toMap = (list) => {
    const m = {};
    for (const item of Array.isArray(list) ? list : []) {
      if (item && typeof item.id === 'string') m[item.id] = item;
    }
    return m;
  };
  const b = toMap(baseList);
  const l = toMap(localList);
  const r = toMap(remoteList);
  const ids = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
  const out = [];
  for (const id of ids) {
    const inB = b[id];
    const inL = l[id];
    const inR = r[id];
    let pick;
    if (inL && inR) {
      if (same(inL, inR)) pick = inL;
      else if (inB && same(inL, inB)) pick = inR;      // 仅远端改
      else if (inB && same(inR, inB)) pick = inL;      // 仅本地改
      else pick = entityVersion(inL) >= entityVersion(inR) ? inL : inR; // 双方都改：LWW
    } else if (inL) {
      if (!inB) pick = inL;                            // 本地新增
      else if (same(inL, inB)) pick = null;            // 本地未改，远端删除
      else pick = inL;                                 // 本地改 vs 远端删：保留修改
    } else if (inR) {
      if (!inB) pick = inR;                            // 远端新增
      else if (same(inR, inB)) pick = null;            // 远端未改，本地删除
      else pick = inR;                                 // 远端改 vs 本地删：保留修改
    }
    if (pick) out.push(pick);
  }
  // 保留本地顺序（支持分组拖动排序），远端新增项按合并顺序补齐
  const byId = new Map(out.map((e) => [e.id, e]));
  const ordered = [];
  const seen = new Set();
  for (const item of Array.isArray(localList) ? localList : []) {
    if (item && typeof item.id === 'string' && byId.has(item.id) && !seen.has(item.id)) {
      ordered.push(byId.get(item.id));
      seen.add(item.id);
    }
  }
  for (const item of out) if (!seen.has(item.id)) ordered.push(item);
  return ordered;
}

/** 三方合并「有序 id 列表」（dailyPlans[date]） */
function mergeOrderedIds(baseArr, localArr, remoteArr) {
  const toSet = (arr) => new Set(Array.isArray(arr) ? arr : []);
  const b = toSet(baseArr);
  const l = toSet(localArr);
  const r = toSet(remoteArr);
  const keep = new Set();
  for (const id of new Set([...b, ...l, ...r])) {
    const inB = b.has(id);
    const inL = l.has(id);
    const inR = r.has(id);
    // 两侧都保留，或仅一侧相对基线新增 → 保留；一侧删除 → 接受删除
    if (inL && inR) keep.add(id);
    else if (!inB) keep.add(id);
  }
  // 保留本地顺序，再补上远端新增项
  const order = [];
  for (const id of Array.isArray(localArr) ? localArr : []) if (keep.has(id)) order.push(id);
  for (const id of Array.isArray(remoteArr) ? remoteArr : []) {
    if (keep.has(id) && !order.includes(id)) order.push(id);
  }
  return [...new Set(order)];
}

/** 三方合并 date -> value 的字典 */
function mergeByDate(baseObj, localObj, remoteObj, valueMerger) {
  const b = baseObj || {};
  const l = localObj || {};
  const r = remoteObj || {};
  const dates = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
  const out = {};
  for (const date of dates) {
    const inB = Object.prototype.hasOwnProperty.call(b, date);
    const inL = Object.prototype.hasOwnProperty.call(l, date);
    const inR = Object.prototype.hasOwnProperty.call(r, date);
    let pick;
    if (inL && inR) {
      if (same(l[date], r[date])) pick = l[date];
      else if (inB && same(l[date], b[date])) pick = r[date];
      else if (inB && same(r[date], b[date])) pick = l[date];
      else pick = valueMerger(b[date], l[date], r[date]);
    } else if (inL) {
      if (!inB || !same(l[date], b[date])) pick = l[date];
    } else if (inR) {
      if (!inB || !same(r[date], b[date])) pick = r[date];
    }
    if (pick !== undefined && (!Array.isArray(pick) || pick.length)) {
      if (Array.isArray(pick) || (typeof pick === 'object' && pick && Object.keys(pick).length)) {
        out[date] = pick;
      }
    }
  }
  return out;
}

/** 三方合并 planSlots[date]（taskId -> HH:MM） */
function mergeSlotMap(baseObj, localObj, remoteObj) {
  const b = baseObj && typeof baseObj === 'object' ? baseObj : {};
  const l = localObj && typeof localObj === 'object' ? localObj : {};
  const r = remoteObj && typeof remoteObj === 'object' ? remoteObj : {};
  const keys = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
  const out = {};
  for (const k of keys) {
    const inB = Object.prototype.hasOwnProperty.call(b, k);
    const inL = Object.prototype.hasOwnProperty.call(l, k);
    const inR = Object.prototype.hasOwnProperty.call(r, k);
    let pick;
    if (inL && inR) {
      if (l[k] === r[k]) pick = l[k];
      else if (inB && l[k] === b[k]) pick = r[k];
      else if (inB && r[k] === b[k]) pick = l[k];
      else pick = l[k];
    } else if (inL) {
      if (!inB || l[k] !== b[k]) pick = l[k];
    } else if (inR) {
      if (!inB || r[k] !== b[k]) pick = r[k];
    }
    if (typeof pick === 'string') out[k] = pick;
  }
  return out;
}

/** 三方合并完整业务状态：base=本机上次基线，local=本次本地状态，remote=磁盘当前状态 */
function mergeStates(base, local, remote) {
  const b = sanitize(base || {});
  const l = sanitize(local || {});
  const r = sanitize(remote || {});
  return sanitize({
    version: 1,
    projects: mergeEntities(b.projects, l.projects, r.projects),
    tasks: mergeEntities(b.tasks, l.tasks, r.tasks),
    dailyPlans: mergeByDate(b.dailyPlans, l.dailyPlans, r.dailyPlans, mergeOrderedIds),
    planSlots: mergeByDate(b.planSlots, l.planSlots, r.planSlots, mergeSlotMap),
  });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJsonAtomic(file, tmp, bak, value) {
  if (fs.existsSync(file) && bak) {
    try {
      fs.copyFileSync(file, bak);
    } catch (err) {
      console.warn('[store] 备份失败:', err.message);
    }
  }
  const text = JSON.stringify(value, null, 2) + '\n';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
  return hashText(text);
}

function createStore({ syncDir, localDir }) {
  fs.mkdirSync(syncDir, { recursive: true });
  fs.mkdirSync(localDir, { recursive: true });

  const sharedPath = path.join(syncDir, SHARED_FILE);
  const tmpPath = path.join(syncDir, TMP_FILE);
  const bakPath = path.join(localDir, BAK_FILE);
  const localPath = path.join(localDir, LOCAL_FILE);
  const basePath = path.join(localDir, BASE_FILE);

  let lastWrittenHash = null;

  function readShared() {
    return sanitize(readJson(sharedPath, null));
  }

  function sharedFileHash() {
    try {
      return hashText(fs.readFileSync(sharedPath, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  function readLocalSettings() {
    const raw = readJson(localPath, null);
    const settings = raw && raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    return sanitize({ settings }).settings;
  }

  function readBase() {
    return sanitize(readJson(basePath, null));
  }

  function saveLocalSettings(settings) {
    const clean = sanitize({ settings }).settings;
    writeJsonAtomic(localPath, path.join(localDir, '.local.json.tmp'), null, { settings: clean });
    return clean;
  }

  function load() {
    const business = readShared();
    return { ...toBusiness(business), settings: readLocalSettings() };
  }

  /** 首次启动迁移 + 建立三方合并基线 */
  function migrateIfNeeded() {
    if (!fs.existsSync(sharedPath)) {
      const legacyPath = path.join(localDir, SHARED_FILE);
      if (fs.existsSync(legacyPath)) {
        const legacy = sanitize(readJson(legacyPath, null));
        writeJsonAtomic(sharedPath, tmpPath, bakPath, toBusiness(legacy));
        saveLocalSettings(legacy.settings);
        console.info('[store] 已将本地数据迁移至同步目录:', sharedPath);
      } else {
        const initial = defaultState();
        writeJsonAtomic(sharedPath, tmpPath, bakPath, toBusiness(initial));
        saveLocalSettings(initial.settings);
      }
    }
    // 基线只代表「本机上次写入磁盘的业务状态」；缺失时以当前共享文件初始化
    if (!fs.existsSync(basePath)) {
      writeJsonAtomic(basePath, path.join(localDir, '.sync-base.json.tmp'), null, toBusiness(readShared()));
    }
  }

  function save(state) {
    const clean = sanitize(state);
    saveLocalSettings(clean.settings);

    const business = toBusiness(clean);
    const base = readBase();
    const remote = readShared();
    const merged = same(toBusiness(remote), toBusiness(base))
      ? sanitize(business)
      : mergeStates(base, business, remote);
    const toWrite = toBusiness(merged);

    // 原子写共享文件（.tmp 与目标同目录，保证 rename 原子且不留跨卷问题）
    lastWrittenHash = writeJsonAtomic(sharedPath, tmpPath, bakPath, toWrite);
    writeJsonAtomic(basePath, path.join(localDir, '.sync-base.json.tmp'), null, toWrite);

    return { ...toWrite, settings: clean.settings };
  }

  /** 外部（坚果云同步）改动检测：若与本机写入一致则忽略，否则返回新状态；不改动基线 */
  function reloadFromDisk() {
    const hash = sharedFileHash();
    if (hash === lastWrittenHash) return { changed: false };
    lastWrittenHash = hash;
    return { changed: true, state: load() };
  }

  migrateIfNeeded();
  lastWrittenHash = sharedFileHash();

  return {
    filePath: sharedPath,
    syncDir,
    localDir,
    load,
    save,
    saveLocalSettings,
    reloadFromDisk,
    sanitize,
    uid,
    nowIso,
  };
}

module.exports = { createStore, sanitize, mergeStates, uid, nowIso };
