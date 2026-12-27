'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function uid() {
  return crypto.randomBytes(4).toString('hex');
}

function nowIso() {
  return new Date().toISOString();
}

function defaultState() {
  return {
    version: 1,
    projects: [],
    tasks: [],
    dailyPlans: {},
    planSlots: {},
    settings: {
      shortcut: 'Alt+Space',
      fullShortcut: '',
      hideOnBlur: false,
      ballPos: null,
    },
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
  const pos = settings.ballPos;
  return {
    version: 1,
    projects,
    tasks,
    dailyPlans,
    planSlots,
    settings: {
      shortcut: typeof settings.shortcut === 'string' && settings.shortcut ? settings.shortcut : 'Alt+Space',
      fullShortcut: typeof settings.fullShortcut === 'string' ? settings.fullShortcut : '',
      hideOnBlur: Boolean(settings.hideOnBlur),
      ballPos:
        pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
          ? { x: Math.round(pos.x), y: Math.round(pos.y) }
          : null,
    },
  };
}

function createStore(userDataDir) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const filePath = path.join(userDataDir, 'data.json');
  const tmpPath = path.join(userDataDir, 'data.json.tmp');
  const bakPath = path.join(userDataDir, 'data.json.bak');

  function load() {
    if (!fs.existsSync(filePath)) {
      const initial = defaultState();
      save(initial);
      return initial;
    }
    try {
      return sanitize(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (err) {
      // 损坏时尝试从备份恢复，避免用户数据全丢
      if (fs.existsSync(bakPath)) {
        try {
          return sanitize(JSON.parse(fs.readFileSync(bakPath, 'utf8')));
        } catch (_) {
          /* fall through */
        }
      }
      console.error('[store] 读取失败，重新初始化:', err.message);
      return defaultState();
    }
  }

  function save(state) {
    const clean = sanitize(state);
    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, bakPath);
      } catch (err) {
        console.warn('[store] 备份失败:', err.message);
      }
    }
    fs.writeFileSync(tmpPath, JSON.stringify(clean, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
    return clean;
  }

  return { filePath, load, save, sanitize, uid, nowIso };
}

module.exports = { createStore, sanitize, uid, nowIso };
