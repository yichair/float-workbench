'use strict';

const api = window.desktop;
const isFull = new URLSearchParams(location.search).get('mode') === 'full';
if (isFull) document.body.classList.add('full-mode');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#4f7cff', '#7a5cff', '#22a06b', '#e5484d', '#d98a1c', '#0ea5b7', '#ec4899', '#64748b'];
const STATUS = { todo: '待办', doing: '进行中', done: '已完成' };
const PRIORITY = { 1: '重要', 2: '一般' };
const ICONS = {
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  fullscreen: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/>',
  expand: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
};
const icon = (name, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

let state;
let meta;
let saveTimer = null;
let noteSaveTimer = null;
let toastTimer = null;
let draggedId = null;
let draggedProjectId = null;
let selectedColor = COLORS[0];

const today = new Date();
const ui = {
  tab: 'today',
  date: localDate(today),
  calYear: today.getFullYear(),
  calMonth: today.getMonth(),
  projectFilter: 'all',
  priorityFilter: 'all', // 'all' | '1' 重要 | '2' 一般
  monthProjectIds: [], // 月视图分组多选；空数组表示全部分组
  search: '',
  editTaskId: null,
  editingProjectId: null,
  taskMode: 'quick',
  expandedCards: new Set(),
  editingRequirementId: null,
  settingsSection: 'shortcuts',
  noteMode: 'edit',
  phrases: [],
  phrasesVisible: [],
  phraseSearch: '',
  recordingShortcut: null,
  projectDialogFromTask: false,
  calendarCollapsed: true,
  pastCollapsed: true,
  editingCard: null,
  collapsedGroups: new Set(),
};

/* ---------- 自定义下拉 ---------- */
function optionDot(opt) {
  const c = opt && opt.dataset ? opt.dataset.color : '';
  return c ? `<span class="dot" style="background:${esc(c)}"></span>` : '';
}
function syncSelectUI(sel) {
  const wrap = sel.__selectWrap;
  if (!wrap) return;
  const opt = sel.options[sel.selectedIndex];
  wrap.querySelector('.select-trigger').innerHTML =
    `${optionDot(opt)}<span class="select-value">${esc(opt ? opt.textContent : '')}</span><span class="select-caret">▾</span>`;
  const menu = wrap.__menu;
  if (menu) $$('.select-option', menu).forEach((b) => b.classList.toggle('selected', b.dataset.value === sel.value));
}
function closeAllSelectMenus(except) {
  $$('.select-menu:not(.hidden)').forEach((m) => { if (m !== except) m.classList.add('hidden'); });
  $$('.custom-select.open').forEach((w) => { if (w.__menu !== except) w.classList.remove('open'); });
}
function cleanupSelectMenus() {
  $$('.select-menu').forEach((m) => { if (!m.__owner || !document.body.contains(m.__owner)) m.remove(); });
}
function enhanceSelect(sel) {
  if (!sel) return;
  if (sel.__selectWrap) { syncSelectUI(sel); return; }
  const wrap = document.createElement('div');
  wrap.className = 'custom-select';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'select-trigger';
  sel.insertAdjacentElement('afterend', wrap);
  wrap.appendChild(trigger);

  const menu = document.createElement('div');
  menu.className = 'select-menu hidden';
  document.body.appendChild(menu);
  wrap.__menu = menu;
  menu.__owner = wrap;
  sel.__selectWrap = wrap;

  const renderMenu = () => {
    menu.innerHTML = Array.from(sel.options).map((opt) =>
      `<button type="button" class="select-option ${opt.value === sel.value ? 'selected' : ''}" data-value="${esc(opt.value)}">
        ${optionDot(opt)}<span class="opt-label">${esc(opt.textContent)}</span><span class="opt-check">${opt.value === sel.value ? '✓' : ''}</span>
      </button>`).join('');
  };
  const positionMenu = () => {
    const r = trigger.getBoundingClientRect();
    menu.classList.remove('hidden');
    const mh = menu.offsetHeight, mw = menu.offsetWidth;
    let top = r.bottom + 4;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
    menu.style.top = top + 'px';
    menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8)) + 'px';
    menu.style.minWidth = r.width + 'px';
  };
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = menu.classList.contains('hidden');
    closeAllSelectMenus();
    if (!willOpen) return;
    renderMenu();
    wrap.classList.add('open');
    positionMenu();
  });
  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.select-option');
    if (!opt) return;
    e.stopPropagation();
    sel.value = opt.dataset.value;
    syncSelectUI(sel);
    closeAllSelectMenus();
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  syncSelectUI(sel);
}

function pad(n) { return String(n).padStart(2, '0'); }
function localDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function shiftDate(str, days) {
  const [y, m, d] = str.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}
function weekday(str) {
  const [y, m, d] = str.split('-').map(Number);
  return '日一二三四五六'[new Date(y, m - 1, d).getDay()];
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function nowIso() { return new Date().toISOString(); }
function projectOf(id) { return state.projects.find((p) => p.id === id) || null; }
function taskOf(id) { return state.tasks.find((t) => t.id === id) || null; }
function planOf(date) { return state.dailyPlans[date] || []; }
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

let confirmResolver = null;
function askConfirm(title, message, okText = '删除') {
  $('#confirmTitle').textContent = title;
  $('#confirmMessage').textContent = message;
  $('#confirmOkBtn').textContent = okText;
  $('#confirmDialog').classList.remove('hidden');
  return new Promise((resolve) => { confirmResolver = resolve; });
}
function closeConfirm(result) {
  $('#confirmDialog').classList.add('hidden');
  if (confirmResolver) {
    const resolve = confirmResolver;
    confirmResolver = null;
    resolve(result);
  }
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  state = await api.saveState(state);
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow().catch((e) => toast('保存失败：' + e.message)), 200);
}

function matchesPriority(t) {
  return ui.priorityFilter === 'all' || String(t.priority || 2) === ui.priorityFilter;
}
function matchesFilter(t) {
  if (ui.projectFilter !== 'all' && t.projectId !== (ui.projectFilter === 'none' ? null : ui.projectFilter)) return false;
  if (!matchesPriority(t)) return false;
  const q = ui.search.trim().toLowerCase();
  if (!q) return true;
  return [t.title, t.requirement].join(' ').toLowerCase().includes(q);
}
/** 新任务若在当前的分组 / 优先级 / 搜索筛选之外，清除筛选，避免保存后看似「没保存」 */
function revealNewTasks(tasks) {
  if (tasks.every((t) => matchesFilter(t))) return false;
  ui.search = '';
  ui.priorityFilter = 'all';
  ui.projectFilter = 'all';
  return true;
}
function matchesMonthFilter(t) {
  if (ui.monthProjectIds.length && !ui.monthProjectIds.includes(t.projectId || 'none')) return false;
  if (!matchesPriority(t)) return false;
  const q = ui.search.trim().toLowerCase();
  if (!q) return true;
  return [t.title, t.requirement].join(' ').toLowerCase().includes(q);
}
function priorityFilterHtml() {
  return `<div class="prio-filter" title="按优先级筛选">${[
    ['all', '全部'],
    ['1', '重要'],
    ['2', '一般'],
  ].map(([v, label]) => `<button type="button" class="prio-filter-btn ${ui.priorityFilter === v ? 'active' : ''}" data-priority-filter="${v}">${label}</button>`).join('')}</div>`;
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
function fmtDateVal(v) { return v ? v.slice(5) : ''; }
function taskTimeLabel(t) {
  const s = t.startAt || '', e = t.endAt || '';
  if (!s && !e) return '';
  if (s && e) return s === e ? fmtDateVal(s) : `${fmtDateVal(s)} ~ ${fmtDateVal(e)}`;
  return s ? `${fmtDateVal(s)} 起` : `${fmtDateVal(e)} 止`;
}
function cardHtml(t, slot, opts = {}) {
  const p = projectOf(t.projectId);
  const color = p ? p.color : '#98a3b8';
  const expanded = ui.expandedCards.has(t.id);
  const editingReq = ui.editingRequirementId === t.id;
  const editField = ui.editingCard && ui.editingCard.id === t.id ? ui.editingCard.field : null;
  const tint = slot === 'plan' && p ? `background:${hexToRgba(color, 0.1)};border-left:3px solid ${color};` : '';
  const actionBtn = slot === 'plan'
    ? `<button data-action="unplan" data-id="${t.id}" title="从当天移除">${icon('close')}</button>`
    : '';

  // 标题行：chevron 展开需求，标题点击内联改标题
  const titleHtml = editField === 'title'
    ? `<input type="text" class="card-inline-input card-inline-title" data-inline-field="title" data-id="${t.id}" value="${esc(t.title)}" maxlength="200" />`
    : `<button type="button" class="card-title-text" data-action="edit-title" data-id="${t.id}" title="点击修改标题">${esc(t.title || '未命名任务')}</button>`;
  const titleRow = `<div class="card-title-row">
    <button type="button" class="card-chev" data-action="toggle-expand" data-id="${t.id}" aria-expanded="${expanded}" title="${expanded ? '收起需求内容' : '展开需求内容'}"><span class="chev">${icon('chevron')}</span></button>
    ${titleHtml}
  </div>`;

  // 时间：计划卡片用 planSlots 时间范围；任务池卡片用任务的起止时间
  let timeHtml = '';
  if (opts.timeRange) {
    timeHtml = `<button type="button" class="card-time" data-action="edit-plan-time" data-date="${ui.date}" data-id="${t.id}" data-start="${opts.start}" title="点击修改时间">${opts.timeRange}</button>`;
  } else if (editField === 'time') {
    timeHtml = `<span class="card-inline-time-wrap">
      <input type="date" class="card-inline-input card-inline-time" data-inline-field="startAt" data-id="${t.id}" value="${esc(t.startAt || '')}" title="预期开始时间" />
      <span class="time-sep">~</span>
      <input type="date" class="card-inline-input card-inline-time" data-inline-field="endAt" data-id="${t.id}" value="${esc(t.endAt || '')}" title="预期结束时间" />
    </span>`;
  } else {
    const label = taskTimeLabel(t);
    timeHtml = `<button type="button" class="card-time ${label ? '' : 'card-time-empty'}" data-action="edit-card-time" data-id="${t.id}" title="点击设置开始 / 结束时间">${label || '＋ 起止时间'}</button>`;
  }

  const groupTag = `<span class="group-tag" style="background:${hexToRgba(color, 0.16)};color:${color};border-color:${hexToRgba(color, 0.32)}">${esc(p ? p.name : '未分组')}</span>`;
  const prioHtml = `<button type="button" class="pill p${t.priority} pill-btn" data-action="cycle-priority" data-id="${t.id}" title="点击切换重要 / 一般">${PRIORITY[t.priority]}</button>`;

  // 时间与分组、需求正文仅在展开时展示；正文独占整行，避免被右侧操作区挤窄
  const expandHtml = expanded
    ? `<div class="card-expand markdown-body ${editingReq ? 'editing' : ''}" draggable="false" ${editingReq ? '' : `data-action="edit-requirement" data-id="${t.id}"`}>
        ${editingReq
          ? `<textarea class="card-req-edit" data-id="${t.id}">${esc(t.requirement)}</textarea>`
          : (t.requirement.trim() ? renderMd(t.requirement) : '<span style="display:block;padding-top:3px;opacity:0">&nbsp;</span>')}
      </div>`
    : '';
  const metaHtml = expanded ? `<div class="card-meta">${timeHtml}${groupTag}</div>` : '';
  return `<div class="task-card ${t.status === 'done' ? 'done' : ''}" draggable="true" data-id="${t.id}" data-slot="${slot}" style="${tint}">
    <span class="dot" style="background:${color}" title="${esc(p ? p.name : '未分组')}"></span>
    <input type="checkbox" class="check" data-action="toggle-done" data-id="${t.id}" ${t.status === 'done' ? 'checked' : ''} />
    <div class="card-body">
      ${titleRow}
      ${metaHtml}
    </div>
    <div class="card-actions">
      ${prioHtml}
      <button data-action="edit" data-id="${t.id}" title="编辑需求">${icon('edit')}</button>
      <button class="danger-hover" data-action="delete-task" data-id="${t.id}" title="删除任务">${icon('trash')}</button>
      ${actionBtn}
    </div>
    ${expandHtml}
  </div>`;
}

function renderStatus() {
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
}

function setCalMonthFromDate(str) {
  const [y, m] = str.split('-').map(Number);
  ui.calYear = y;
  ui.calMonth = m - 1;
}
function shiftCalMonth(delta) {
  const d = new Date(ui.calYear, ui.calMonth + delta, 1);
  ui.calYear = d.getFullYear();
  ui.calMonth = d.getMonth();
  render();
}
function slotTime(date, taskId, index) {
  const map = state.planSlots && state.planSlots[date];
  if (map && typeof map === 'object' && /^\d{2}:\d{2}$/.test(map[taskId] || '')) return map[taskId];
  return `${pad(Math.min(23, 9 + (index || 0)))}:00`;
}
function setSlotTime(date, taskId, time) {
  if (!state.planSlots[date] || typeof state.planSlots[date] !== 'object' || Array.isArray(state.planSlots[date])) {
    state.planSlots[date] = {};
  }
  state.planSlots[date][taskId] = time;
}
function taskCoversDate(t, ds) {
  const s = t.startAt ? t.startAt.slice(0, 10) : null;
  const e = t.endAt ? t.endAt.slice(0, 10) : null;
  if (s && e) return ds >= s && ds <= e;
  if (s) return ds === s;
  if (e) return ds === e;
  return false;
}
function dateBarHtml() {
  return `<div class="datebar compact">
    <button type="button" class="date-nav" data-action="prev-day" title="前一天">‹</button>
    <span class="date-label">${ui.date} 周${weekday(ui.date)}</span>
    <button type="button" class="date-nav cal-today" data-action="today-btn" title="回到今天">今</button>
    <button type="button" class="date-nav" data-action="next-day" title="后一天">›</button>
  </div>`;
}
function monthFilterBarHtml() {
  const allActive = ui.monthProjectIds.length === 0;
  const chips = [`<button type="button" class="chip ${allActive ? 'active' : ''}" data-month-filter="all" title="显示全部分组">全部分组</button>`];
  chips.push(...state.projects.map((p) => {
    const active = ui.monthProjectIds.includes(p.id);
    return `<button type="button" class="chip ${active ? 'active' : ''}" data-month-filter="${esc(p.id)}" title="${active ? '点击取消显示' : '点击显示'}分组「${esc(p.name)}」">
      <span class="dot" style="background:${p.color}"></span>${esc(p.name)}${p.archived ? '（归档）' : ''}
    </button>`;
  }));
  const noneActive = ui.monthProjectIds.includes('none');
  chips.push(`<button type="button" class="chip ${noneActive ? 'active' : ''}" data-month-filter="none" title="${noneActive ? '点击取消显示' : '点击显示'}未分组任务">
    <span class="dot" style="background:#98a3b8"></span>未分组
  </button>`);
  return `<div class="project-bar mv-filters">${chips.join('')}</div>`;
}
function monthViewHtml() {
  const y = ui.calYear, m = ui.calMonth;
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const total = Math.ceil((lead + daysInMonth) / 7) * 7;
  const start = new Date(y, m, 1 - lead);
  const todayStr = localDate(new Date());
  const tasks = state.tasks.filter(matchesMonthFilter);
  const cells = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const ds = localDate(d);
    const inMonth = d.getFullYear() === y && d.getMonth() === m;
    const isToday = ds === todayStr;
    const isSelected = ds === ui.date;
    const plannedIds = state.dailyPlans[ds] || [];
    const dayTasks = [
      ...plannedIds.map(taskOf).filter((t) => t && tasks.includes(t)),
      ...tasks.filter((t) => taskCoversDate(t, ds) && !plannedIds.includes(t.id)),
    ];
    const weekend = i % 7 >= 5 ? 'weekend' : '';
    const cls = ['month-cell', weekend, inMonth ? '' : 'other', isToday ? 'today' : '', isSelected ? 'selected' : ''].filter(Boolean).join(' ');
    const chips = dayTasks.slice(0, 3).map((t) => {
      const p = projectOf(t.projectId);
      const c = p ? p.color : '#98a3b8';
      return `<span class="mc-task ${t.status === 'done' ? 'done' : ''}" title="${esc(t.title)}"><i style="background:${c}"></i>${esc(t.title || '未命名任务')}</span>`;
    }).join('');
    const more = dayTasks.length > 3 ? `<span class="mc-more">+${dayTasks.length - 3} 更多</span>` : '';
    cells.push(`<button type="button" class="${cls}" data-action="month-pick-day" data-date="${ds}" title="${ds} · ${dayTasks.length} 项任务，点击查看详情">
      <span class="mc-date">${d.getDate()}</span>
      <div class="mc-tasks">${chips}${more}</div>
    </button>`);
  }
  const weeks = ['一', '二', '三', '四', '五', '六', '日'].map((w, i) => `<span class="mc-week ${i >= 5 ? 'weekend' : ''}">${w}</span>`).join('');
  return `<div class="month-view">
    <div class="mv-head">
      <button type="button" class="cal-nav" data-action="cal-prev" title="上个月">‹</button>
      <span class="cal-title">${y}年${m + 1}月</span>
      <button type="button" class="cal-nav cal-today" data-action="cal-today" title="回到本月">今</button>
      <button type="button" class="cal-nav" data-action="cal-next" title="下个月">›</button>
      <div class="spacer"></div>
      ${priorityFilterHtml()}
      <div class="search-box" style="max-width:150px">${icon('search')}<input class="search-input" id="searchInput" placeholder="搜索任务…" value="${esc(ui.search)}" /></div>
    </div>
    ${monthFilterBarHtml()}
    <div class="mc-grid">${weeks}${cells.join('')}</div>
  </div>`;
}
function planStartOf(t, date, index) {
  if (t.planStart && /^\d{2}:\d{2}$/.test(t.planStart)) return t.planStart;
  return slotTime(date, t.id, index);
}
function slotEndTime(date, start, excludeId) {
  const starts = planOf(date)
    .map(taskOf)
    .filter(Boolean)
    .map((t, i) => ({ t, s: planStartOf(t, date, i) }))
    .filter((x) => x.t.id !== excludeId && x.s > start)
    .map((x) => x.s)
    .sort();
  if (starts.length) return starts[0];
  const [h, m] = start.split(':').map(Number);
  return `${pad((h + 1) % 24)}:${pad(m)}`;
}
function planEndOf(t, date, start, excludeId) {
  if (t.planEnd && /^\d{2}:\d{2}$/.test(t.planEnd) && t.planEnd > start) return t.planEnd;
  return slotEndTime(date, start, excludeId);
}
function timelineBoardHtml() {
  const planned = planOf(ui.date).map(taskOf).filter(Boolean);
  const now = new Date();
  const isToday = ui.date === localDate(now);
  const nowHour = now.getHours();
  const byHour = new Map();
  planned.forEach((t, i) => {
    const start = planStartOf(t, ui.date, i);
    const h = Number(start.split(':')[0]);
    const list = byHour.get(h) || [];
    list.push({ t, start, end: planEndOf(t, ui.date, start, t.id) });
    byHour.set(h, list);
  });
  const rowHtml = (h) => {
    const past = isToday && h < nowHour;
    const entries = byHour.get(h) || [];
    const content = entries.length
      ? entries.map((e) => cardHtml(e.t, 'plan', { timeRange: `${e.start} - ${e.end}`, start: e.start, end: e.end })).join('')
      : '<span class="tl-line"></span>';
    return `<div class="tl-row ${past ? 'past' : ''}" data-hour="${h}">
      <span class="tl-time">${pad(h)}:00</span>
      <span class="tl-bar"></span>
      <div class="tl-content">${content}</div>
    </div>`;
  };
  const pastHours = [];
  const futureRows = [];
  for (let h = 8; h <= 23; h++) {
    if (isToday && h < nowHour) pastHours.push(h);
    else futureRows.push(rowHtml(h));
  }
  const pastCount = pastHours.reduce((n, h) => n + (byHour.get(h) || []).length, 0);
  const collapsed = ui.pastCollapsed && pastHours.length > 0;
  let pastPart = '';
  if (pastHours.length) {
    const range = `${pad(pastHours[0])}:00 – ${pad(pastHours[pastHours.length - 1])}:00`;
    const label = collapsed
      ? `已过去 ${range}${pastCount ? ` · ${pastCount} 项计划` : ''}`
      : '收起';
    pastPart = `<button type="button" class="tl-past-toggle ${collapsed ? 'collapsed' : ''}" data-action="toggle-past" title="${collapsed ? '展开' : '收起'}">
      <span class="tl-past-chev">${icon('chevron', collapsed ? 'fold-down' : 'fold-up')}</span>
      <span>${label}</span>
    </button>`;
    if (!collapsed) pastPart += pastHours.map(rowHtml).join('');
  }
  return `<div class="timeline-board">${pastPart}${futureRows.join('')}</div>`;
}

function renderToday() {
  const planIds = planOf(ui.date);
  const planned = planIds.map(taskOf).filter(Boolean);
  const doneN = planned.filter((t) => t.status === 'done').length;
  const pool = state.tasks.filter((t) => !planIds.includes(t.id) && matchesFilter(t));

  const planPart = `
    ${dateBarHtml()}
    <div class="section-head">
      <span>当日计划</span><span>${doneN}/${planned.length} 已完成</span><span class="line"></span>
    </div>
    <div class="dropzone timeline" data-slot="plan">
      ${timelineBoardHtml()}
    </div>`;
  const poolPart = `
    <div class="section-head"><span>任务池</span><span>${pool.length} 项</span><span class="line"></span></div>
    <div class="split">
      ${sideProjectTabs(true)}
      <div class="split-main">
        <div class="toolbar">
          ${priorityFilterHtml()}
          <div class="search-box">${icon('search')}<input class="search-input" id="searchInput" placeholder="搜索任务…" value="${esc(ui.search)}" /></div>
        </div>
        ${newTaskHereBtn()}
        ${quickAddHtml()}
        <div class="dropzone" data-slot="pool">
          ${pool.length ? pool.map((t) => cardHtml(t, 'pool')).join('') : '<div class="empty-tip">没有可安排的任务</div>'}
        </div>
      </div>
    </div>`;
  $('#view').innerHTML = isFull
    ? `<div class="today-columns"><div class="today-col-plan">${planPart}</div><div class="today-col-pool">${poolPart}</div></div>`
    : `${planPart}${poolPart}`;
}

function newTaskHereBtn() {
  if (ui.projectFilter === 'all') {
    return `<button type="button" class="btn sm new-task-btn" data-action="new-task">＋ 新建任务</button>`;
  }
  const pid = ui.projectFilter === 'none' ? '' : ui.projectFilter;
  return `<button type="button" class="btn sm new-task-btn" data-action="new-task-in-project" data-project-id="${pid}">＋ 新建任务</button>`;
}

/** 快捷新建归属：选中某分组即归该分组，全部 / 全部分组 / 未分组视图归未分组 */
function quickAddProjectId() {
  const pid = ui.projectFilter;
  return pid && pid !== 'all' && pid !== 'none' && projectOf(pid) ? pid : null;
}
function quickAddHtml() {
  const pid = quickAddProjectId();
  const label = pid ? (projectOf(pid)?.name || '未分组') : '未分组';
  return `<div class="quick-add">
    <span class="quick-add-plus">＋</span>
    <input id="quickAddInput" class="quick-add-input" type="text" maxlength="200" autocomplete="off" placeholder="输入任务标题，回车快速新建…" />
    <span class="quick-add-hint">${esc(label)} · 一般</span>
  </div>`;
}
async function quickAddTask() {
  const input = $('#quickAddInput');
  const title = input ? input.value.trim() : '';
  if (!title) return;
  const ts = nowIso();
  const task = {
    id: uid(), createdAt: ts, updatedAt: ts,
    title, projectId: quickAddProjectId(), status: 'todo', priority: 2,
    tags: [], startAt: null, endAt: null, planStart: null, planEnd: null, requirement: '',
  };
  state.tasks.unshift(task);
  await saveNow();
  const revealed = revealNewTasks([task]);
  render();
  const next = $('#quickAddInput');
  if (next) next.focus();
  toast(revealed ? '已快速新建（已清除筛选以显示新任务）' : '已快速新建');
}

function sideProjectTabs(includeAll) {
  const tabs = [];
  if (includeAll) {
    tabs.push(`<div class="side-tab-item side-tab-item-all"><button type="button" class="side-tab side-tab-all ${ui.projectFilter === 'all' ? 'active' : ''}" data-filter="all"><span class="tab-color"></span>全部</button></div>`);
  }
  tabs.push(...state.projects.map((p) => `<div class="side-tab-item" data-project-id="${p.id}">
    <button type="button" draggable="true" class="side-tab side-tab-project ${ui.projectFilter === p.id ? 'active' : ''}" data-filter="${p.id}" data-project-id="${p.id}" style="--tab-color:${p.color}" title="单击筛选，双击修改分组名，拖动排序">
      <span class="tab-color" style="background:${p.color}"></span><span class="tab-label">${esc(p.name)}</span>${p.archived ? '<span class="tab-archived">归档</span>' : ''}
    </button>
  </div>`));
  tabs.push(`<div class="side-tab-item">
    <button type="button" class="side-tab side-tab-none ${ui.projectFilter === 'none' ? 'active' : ''}" data-filter="none" style="--tab-color:#98a3b8">
      <span class="tab-color" style="background:#98a3b8"></span><span class="tab-label">未分组</span>
    </button>
  </div>`);
  tabs.push(`<button type="button" class="side-tab side-tab-add" data-action="new-project">＋ 新分组</button>`);
  return `<div class="side-tabs">${tabs.join('')}</div>`;
}

function reorderProjects(fromId, toId, after) {
  const list = state.projects.slice();
  const from = list.findIndex((p) => p.id === fromId);
  if (from < 0 || fromId === toId) return false;
  const [moved] = list.splice(from, 1);
  const to = list.findIndex((p) => p.id === toId);
  if (to < 0) return false;
  list.splice(after ? to + 1 : to, 0, moved);
  if (list.every((p, i) => p.id === state.projects[i].id)) return false;
  state.projects = list;
  return true;
}

function statusGroups(tasks) {
  return ['todo', 'doing', 'done']
    .map((status) => {
      const list = tasks.filter((t) => t.status === status);
      if (!list.length) return '';
      return `<div class="section-head"><span>${STATUS[status]}</span><span>${list.length}</span><span class="line"></span></div>
        <div class="dropzone" data-slot="readonly">${list.map((t) => cardHtml(t, 'pool')).join('')}</div>`;
    })
    .join('');
}

function renderProjects() {
  const side = sideProjectTabs(true);
  if (ui.projectFilter === 'all') {
    $('#view').innerHTML = `<div class="split">${side}<div class="split-main">${allGroupsHtml()}</div></div>`;
    return;
  }
  const tasks = state.tasks.filter(matchesFilter);
  $('#view').innerHTML = `
    <div class="split">
      ${side}
      <div class="split-main">
        <div class="toolbar toolbar-main">
          ${priorityFilterHtml()}
          <div class="search-box">${icon('search')}<input class="search-input" id="searchInput" placeholder="搜索任务…" value="${esc(ui.search)}" /></div>
          <div class="toolbar-actions">
            ${newTaskHereBtn()}
            <button type="button" class="btn sm export-view-btn" data-action="export-view" title="导出当前分组 Markdown">${icon('download')}<span>导出</span></button>
          </div>
        </div>
        ${quickAddHtml()}
        ${statusGroups(tasks) || '<div class="empty-tip">该范围暂无任务，直接输入标题快速新建</div>'}
      </div>
    </div>`;
}

function allGroupsHtml() {
  const tasks = state.tasks.filter(matchesFilter);
  const groups = [...state.projects, { id: null, name: '未分组', color: '#98a3b8' }];
  const sections = groups
    .map((g) => {
      const list = tasks.filter((t) => t.projectId === g.id);
      const pid = g.id || '';
      const key = g.id || '__none__';
      const collapsed = ui.collapsedGroups.has(key);
      return `<div class="section-head group-fold-head">
        <button type="button" class="group-fold-btn" data-action="toggle-group" data-key="${key}" title="${collapsed ? '展开分组' : '收起分组'}">
          <span class="chev">${icon('chevron', collapsed ? 'fold-down' : 'fold-up')}</span>
          <span class="dot" style="background:${g.color};margin:0"></span><span>${esc(g.name)}</span><span>${list.length}</span>
        </button>
        <span class="line"></span>
      </div>
        ${collapsed ? '' : `<div class="dropzone all-group-zone" data-slot="all-group" data-project-id="${pid}">
          ${list.length ? list.map((t) => cardHtml(t, 'pool')).join('') : '<div class="empty-tip empty-tip-sm">拖动任务到此分组</div>'}
        </div>`}`;
    })
    .join('');
  return `
    <div class="toolbar toolbar-main">
      ${priorityFilterHtml()}
      <div class="search-box">${icon('search')}<input class="search-input" id="searchInput" placeholder="搜索任务…" value="${esc(ui.search)}" /></div>
      <div class="toolbar-actions">
        <button type="button" class="btn sm export-view-btn" data-action="export-view" title="导出全部 Markdown">${icon('download')}<span>导出</span></button>
      </div>
    </div>
    ${quickAddHtml()}
    ${sections || '<div class="empty-tip">暂无任务</div>'}`;
}

function noteMetaHtml(note) {
  if (!note || !note.updatedAt) return '自动保存，随数据同步';
  const d = new Date(note.updatedAt);
  const t = Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { hour12: false });
  return `自动保存 · 上次编辑 ${esc(t)}`;
}

async function renderNotes() {
  let note = { text: '', updatedAt: '' };
  try { note = (await api.loadNote()) || note; } catch (_) {}
  if (ui.tab !== 'notes') return;
  const preview = ui.noteMode === 'preview';
  $('#view').innerHTML = `
    <div class="notes-view">
      <div class="toolbar">
        <div class="notes-head">
          <strong>临时笔记</strong>
        </div>
        <div class="spacer"></div>
        <div class="segmented">
          <button type="button" class="seg ${preview ? '' : 'active'}" data-note-mode="edit">编辑</button>
          <button type="button" class="seg ${preview ? 'active' : ''}" data-note-mode="preview">预览</button>
        </div>
        <button type="button" class="btn sm danger" data-action="clear-note" title="清空临时笔记">清空</button>
      </div>
      <textarea id="noteInput" class="note-input ${preview ? 'hidden' : ''}">${esc(note.text)}</textarea>
      <div id="notePreview" class="md-preview note-preview ${preview ? '' : 'hidden'}">${preview ? (note.text.trim() ? renderMd(note.text) : '<span class="hint-text">暂无内容</span>') : ''}</div>
      <div class="notes-foot" id="noteMeta">${noteMetaHtml(note)}</div>
    </div>`;
}

function setNoteMode(on) {
  ui.noteMode = on ? 'preview' : 'edit';
  $$('[data-note-mode]').forEach((b) => b.classList.toggle('active', (b.dataset.noteMode === 'preview') === on));
  const input = $('#noteInput');
  const pv = $('#notePreview');
  if (!input || !pv) return;
  input.classList.toggle('hidden', on);
  pv.classList.toggle('hidden', !on);
  if (on) {
    const text = input.value;
    pv.innerHTML = text.trim() ? renderMd(text) : '<span class="hint-text">暂无内容</span>';
  }
}

function renderPhrases() {
  const shortcut = meta && meta.phrasesShortcut ? meta.phrasesShortcut : 'Alt+P';
  $('#view').innerHTML = `
    <div class="phrases-view">
      <div class="toolbar">
        <div class="notes-head">
          <strong>常用语句</strong>
          <span class="hint-text">在 phrases.json 中配置 · ${esc(shortcut)} 快速唤起</span>
        </div>
      </div>
      <div class="toolbar">
        <div class="search-box">${icon('search')}<input class="search-input" id="phraseSearchInput" placeholder="搜索常用语句…" value="${esc(ui.phraseSearch)}" /></div>
      </div>
      <div id="phraseList" class="phrase-list"></div>
      <div class="notes-foot" id="phraseFoot"></div>
    </div>`;
  api.loadPhrases().then((list) => {
    ui.phrases = Array.isArray(list) ? list : [];
    renderPhrasesList();
  }).catch(() => toast('常用语句加载失败'));
}

function renderPhrasesList() {
  const box = $('#phraseList');
  if (!box) return;
  const q = ui.phraseSearch.trim().toLowerCase();
  const list = q ? ui.phrases.filter((p) => p.toLowerCase().includes(q)) : ui.phrases;
  ui.phrasesVisible = list;
  box.innerHTML = list.length
    ? list.map((p, i) => `<div class="phrase-row" data-index="${i}" title="${esc(p)}">
        <span class="phrase-text" data-action="edit-phrase" data-index="${i}" data-orig-index="${ui.phrases.indexOf(p)}" title="点击编辑">${esc(p)}</span>
        <span class="phrase-ops">
          <button type="button" class="phrase-op" data-action="copy-phrase" data-index="${i}" title="复制">${icon('copy')}</button>
          <button type="button" class="phrase-op danger" data-action="delete-phrase" data-index="${i}" title="删除">${icon('trash')}</button>
        </span>
      </div>`).join('')
    : '<div class="empty-tip">暂无匹配的常用语句，可在 phrases.json 中添加</div>';
  const foot = $('#phraseFoot');
  if (foot) foot.textContent = `共 ${ui.phrases.length} 条 · 点击文字编辑（Enter 换行，⌘/Ctrl+Enter 保存），点击图标复制或删除`;
}

function startPhraseEdit(origIndex, visIndex) {
  const row = $(`.phrase-row[data-index="${visIndex}"]`);
  const textEl = row && row.querySelector('.phrase-text');
  if (!textEl) return;
  const value = ui.phrases[Number(origIndex)];
  if (typeof value !== 'string') return;
  const startHeight = textEl.getBoundingClientRect().height;
  const input = document.createElement('textarea');
  input.className = 'phrase-edit-input';
  input.rows = 1;
  input.value = value;
  textEl.replaceWith(input);
  const autofit = () => {
    input.style.height = 'auto';
    input.style.height = Math.max(input.scrollHeight, startHeight) + 'px';
  };
  autofit();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const next = input.value.replace(/\r\n/g, '\n').trim();
    if (save && next && next !== value) {
      try {
        ui.phrases = (await api.updatePhrase(Number(origIndex), next)) || ui.phrases;
        toast('常用语句已更新');
      } catch (err) { toast('保存失败：' + err.message); }
    }
    renderPhrasesList();
  };
  input.addEventListener('input', autofit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

function render() {
  closeAllSelectMenus();
  cleanupSelectMenus();
  renderStatus();
  if (ui.tab === 'month') $('#view').innerHTML = monthViewHtml();
  else if (ui.tab === 'today') renderToday();
  else if (ui.tab === 'projects') renderProjects();
  else if (ui.tab === 'notes') renderNotes();
  else if (ui.tab === 'phrases') renderPhrases();
  else renderProjects();
}

/* ---------- 智能录入解析 ---------- */
const RELATIVE_DATE = { 今天: 0, 明天: 1, 后天: 2 };
function prioOf(v) { return /^(重要|高|紧急|1)$/.test(v) ? 1 : 2; }
function statusOf(v) {
  return { 待办: 'todo', todo: 'todo', 进行中: 'doing', doing: 'doing', 已完成: 'done', done: 'done' }[v] || 'todo';
}
function normalizeDate(raw) {
  const m = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  const m2 = raw.match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (m2) return `${new Date().getFullYear()}-${pad(Number(m2[1]))}-${pad(Number(m2[2]))}`;
  return null;
}
const DATE_TOKEN = '(?:今天|明天|后天|\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2})';
function parseQuickInput(text, projects) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  let head = lines[0] || '';
  let body = lines.slice(1).join('\n').replace(/^\n+|\n+$/g, '');
  let projectName = null, status = 'todo', priority = 2, startAt = null, endAt = null;

  const toDate = (v) => {
    if (RELATIVE_DATE[v] !== undefined) return shiftDate(localDate(new Date()), RELATIVE_DATE[v]);
    return normalizeDate(v);
  };
  head = head.replace(new RegExp(`(?:预期)?开始(?:时间)?[:：]?\\s*(${DATE_TOKEN})`, 'gi'), (_, v) => { startAt = toDate(v); return ''; });
  head = head.replace(new RegExp(`(?:预期)?(?:结束|截止|deadline|ddl|due)(?:时间)?[:：]?\\s*(${DATE_TOKEN})`, 'gi'), (_, v) => { endAt = toDate(v); return ''; });
  head = head.replace(/@(今天|明天|后天)(?=$|[\s，,。;；#@!！\[【])/g, (_, v) => {
    endAt = shiftDate(localDate(new Date()), RELATIVE_DATE[v]);
    return '';
  });
  head = head.replace(/优先级[:：]\s*(重要|一般|不重要|紧急|高|中|低|[123])/g, (_, v) => { priority = prioOf(v); return ''; });
  head = head.replace(/[!！](重要|一般|不重要|紧急|高|中|低|[123])(?=$|[\s，,。;；#@\[【])/g, (_, v) => { priority = prioOf(v); return ''; });
  head = head.replace(/(?:状态[:：]\s*)?[\[【](待办|进行中|已完成|todo|doing|done)[\]】]/gi, (_, v) => { status = statusOf(v); return ''; });
  head = head.replace(/状态[:：]\s*(待办|进行中|已完成|todo|doing|done)/gi, (_, v) => { status = statusOf(v); return ''; });
  head = head.replace(/(?:标签|tags?)[:：]\s*([^\s，,。;；#@\[【]+(?:\s*[,，]\s*[^\s，,。;；#@\[【]+)*)/gi, '');
  head = head.replace(/#([^\s#，,。;；@!！\[【]+)/g, '');
  head = head.replace(/(?:分组|项目|归属)[:：]\s*([^\s，,。;；#@!！\[【]+)/g, (_, name) => { projectName = name; return ''; });
  head = head.replace(/@([^\s@#!！，,。;；\[【]+)/g, (_, name) => { projectName = name; return ''; });

  let title = head.replace(/^\s*#+\s*/, '').replace(/\s+/g, ' ').trim();
  if (!title && body) {
    const rest = body.split('\n');
    title = rest.shift().replace(/^\s*#+\s*/, '').trim();
    body = rest.join('\n').replace(/^\n+|\n+$/g, '');
  }

  let projectId = null, newProjectName = null;
  if (projectName) {
    const like = projects.find((p) => p.name === projectName) ||
      projects.find((p) => p.name.toLowerCase().includes(projectName.toLowerCase()) || projectName.toLowerCase().includes(p.name.toLowerCase()));
    if (like) projectId = like.id;
    else newProjectName = projectName;
  }
  return {
    title: title || '未命名任务', projectId, newProjectName, status, priority, startAt, endAt,
    requirement: body,
  };
}
function selectedProjectId() {
  const el = $('#projectRadios input[name="projectId"]:checked');
  return el && el.value ? el.value : null;
}
function renderQuickPreview() {
  const box = $('#quickPreview');
  if (!box) return;
  const raw = $('#quickInput').value;
  if (!raw.trim()) {
    box.innerHTML = '<div class="qp-title empty">输入内容后，这里会实时显示自动解析的结果</div>';
    return;
  }
  const r = parseQuickInput(raw, state.projects);
  const pid = r.projectId || (!r.newProjectName ? selectedProjectId() : null);
  const p = pid ? projectOf(pid) : null;
  const projLabel = p ? p.name : (r.newProjectName ? `${r.newProjectName}（将自动新建）` : '未分组');
  const projColor = p ? p.color : (r.newProjectName ? COLORS[0] : '#98a3b8');
  const chips = [
    `<span class="qp-chip"><span class="dot" style="background:${projColor}"></span>${esc(projLabel)}</span>`,
    `<span class="qp-chip">${STATUS[r.status]}</span>`,
    `<span class="qp-chip">优先级 ${PRIORITY[r.priority]}</span>`,
    ...(r.startAt ? [`<span class="qp-chip">预期 ${fmtDateVal(r.startAt)}</span>`] : []),
    ...(r.endAt && r.endAt !== r.startAt ? [`<span class="qp-chip">至 ${fmtDateVal(r.endAt)}</span>`] : []),
  ];
  box.innerHTML = `
    <div class="qp-title">${esc(r.title)}</div>
    <div class="qp-chips">${chips.join('')}</div>
    ${r.requirement ? `<div class="qp-body">需求正文 · ${r.requirement.split('\n').length} 行<div class="markdown-body">${renderMd(r.requirement)}</div></div>` : ''}`;
}
function parseBatchInput(text, projects) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const items = [];
  for (const line of lines) {
    const s = line.trim().replace(/^\s*[-*•\d.、)]+\s*/, '').trim();
    if (!s) continue;
    items.push(parseQuickInput(s, projects));
  }
  return items;
}
function renderBatchPreview() {
  const box = $('#batchPreview');
  if (!box) return;
  const items = parseBatchInput($('#batchInput').value, state.projects);
  if (!items.length) {
    box.innerHTML = '<div class="qp-title empty">每行输入一条任务，自动解析并显示在这里</div>';
    return;
  }
  const rows = items.map((r) => {
    const pid = r.projectId || (!r.newProjectName ? selectedProjectId() : null);
    const p = pid ? projectOf(pid) : null;
    const projLabel = p ? p.name : (r.newProjectName ? `${r.newProjectName}（新建）` : '未分组');
    const chips = [
      `<span class="qp-chip">${esc(projLabel)}</span>`,
      `<span class="qp-chip">${STATUS[r.status]}</span>`,
      `<span class="qp-chip">${PRIORITY[r.priority]}</span>`,
      ...(r.startAt || r.endAt ? [`<span class="qp-chip">${taskTimeLabel(r) || ''}</span>`] : []),
    ];
    return `<div class="bp-item"><span class="bp-title">${esc(r.title)}</span><span class="bp-chips">${chips.join('')}</span></div>`;
  }).join('');
  box.innerHTML = `<div class="qp-title">将创建 ${items.length} 条任务</div><div class="bp-list">${rows}</div>`;
}
function setTaskMode(mode) {
  ui.taskMode = mode;
  $$('#taskModeTabs .mode-tab').forEach((b) => b.classList.toggle('active', b.dataset.taskMode === mode));
  $('#quickPanel').classList.toggle('hidden', mode !== 'quick');
  $('#batchPanel').classList.toggle('hidden', mode !== 'batch');
  $('#detailPanel').classList.toggle('hidden', mode !== 'detail');
  const submitBtn = $('#taskSubmitBtn');
  if (submitBtn) submitBtn.textContent = mode === 'batch' ? '批量保存' : '保存';
  if (mode === 'quick') renderQuickPreview();
  else if (mode === 'batch') renderBatchPreview();
}

function renderProjectRadios(selectedId) {
  const items = [{ id: '', name: '未分组', color: '#98a3b8' }, ...state.projects];
  $('#projectRadios').innerHTML = `<div class="radio-group">
    ${items.map((p) => `<label class="radio-chip project-radio">
      <input type="radio" name="projectId" value="${p.id}" ${p.id === (selectedId || '') ? 'checked' : ''} />
      <span class="radio-dot"></span><span class="dot" style="background:${p.color};margin:0"></span><span>${esc(p.name)}</span>
    </label>`).join('')}
    <button type="button" class="radio-chip radio-chip-add" data-action="new-project-from-task">＋ 新分组</button>
  </div>`;
}

/* ---------- 任务抽屉 ---------- */
function openTaskDrawer(id = null, presetProjectId = null) {
  ui.editTaskId = id;
  const t = id ? taskOf(id) : null;
  const hasPreset = presetProjectId !== null;
  $('#drawerTitle').textContent = t ? '编辑任务' : (hasPreset ? `新建任务 · ${presetProjectId ? (projectOf(presetProjectId)?.name || '未分组') : '未分组'}` : '新建任务');
  $('#deleteTaskBtn').classList.toggle('hidden', !t);
  $('#taskModeTabs').classList.toggle('hidden', Boolean(t));
  setTaskMode(t ? 'detail' : (hasPreset ? 'detail' : 'quick'));
  const form = $('#taskForm');
  const activeProj =
    ui.tab === 'projects' && ui.projectFilter !== 'all' && ui.projectFilter !== 'none' ? ui.projectFilter : null;
  const selectedProj = t ? t.projectId || ''
    : hasPreset ? presetProjectId
    : activeProj || '';
  renderProjectRadios(selectedProj);
  form.elements.title.value = t ? t.title : '';
  form.elements.status.value = t ? t.status : 'todo';
  form.elements.priority.value = t ? String(t.priority === 1 ? 1 : 2) : '2';
  form.elements.startAt.value = t && t.startAt ? t.startAt.slice(0, 10) : '';
  form.elements.endAt.value = t && t.endAt ? t.endAt.slice(0, 10) : '';
  form.elements.planStart.value = t && t.planStart ? t.planStart : '';
  form.elements.planEnd.value = t && t.planEnd ? t.planEnd : '';
  form.elements.requirement.value = t ? t.requirement : '';
  setPreviewMode(false);
  $('#quickInput').value = '';
  renderQuickPreview();
  $('#batchInput').value = '';
  renderBatchPreview();
  $('#taskDrawer').classList.remove('hidden');
  (t ? form.elements.title : $('#quickInput')).focus();
}
function closeTaskDrawer() {
  closeAllSelectMenus();
  $('#taskDrawer').classList.add('hidden');
  ui.editTaskId = null;
  ui.editingCard = null;
}

function renderMd(src) {
  const holders = [];
  let s = esc(src);
  s = s.replace(/```([\s\S]*?)```/g, (_, code) => {
    holders.push(`<pre><code>${code.trim()}</code></pre>`);
    return `\u0000H${holders.length - 1}\u0000`;
  });
  s = s.replace(/^### (.*)$/gm, '<h3>$1</h3>')
    .replace(/^## (.*)$/gm, '<h2>$1</h2>')
    .replace(/^# (.*)$/gm, '<h1>$1</h1>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m.replace(/\n/g, '')}</ul>`)
    .replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/<br>(?=<(?:ul|h[1-3]|pre|blockquote)\b)/g, '');
  s = s.replace(/\u0000H(\d+)\u0000/g, (_, i) => holders[Number(i)]);
  return `<p>${s}</p>`;
}
function setPreviewMode(on) {
  $$('.seg').forEach((b) => b.classList.toggle('active', (b.dataset.mode === 'preview') === on));
  $('[name="requirement"]').classList.toggle('hidden', on);
  const pv = $('#mdPreview');
  pv.classList.toggle('hidden', !on);
  if (on) pv.innerHTML = renderMd($('[name="requirement"]').value) || '<span style="opacity:.6">暂无内容</span>';
}

/* ---------- 分组弹窗 ---------- */
function openProjectDialog(id = null) {
  ui.editingProjectId = id;
  const p = id ? projectOf(id) : null;
  $('#projectDialogTitle').textContent = p ? '编辑分组' : '新建分组';
  $('#deleteProjectBtn').classList.toggle('hidden', !p);
  $('#projectForm').elements.name.value = p ? p.name : '';
  selectedColor = p ? p.color : COLORS[0];
  renderColorPicker();
  $('#projectDialog').classList.remove('hidden');
  $('#projectForm').elements.name.focus();
}
function closeProjectDialog() {
  $('#projectDialog').classList.add('hidden');
  ui.editingProjectId = null;
}
function renderColorPicker() {
  $('#colorPicker').innerHTML = COLORS.map(
    (c) => `<button type="button" class="color-dot ${c === selectedColor ? 'active' : ''}" data-color="${c}" style="background:${c}"></button>`
  ).join('');
}

/* ---------- 导出与设置 ---------- */
async function flushAndExport(kind) {
  await saveNow();
  const scopeMap = {
    all: { scope: 'all' },
    day: { scope: 'day', date: ui.date },
    project: { scope: 'project', projectId: ui.projectFilter === 'none' || ui.projectFilter === 'all' ? null : ui.projectFilter },
  };
  if (kind.startsWith('copy-')) {
    const scope = kind.slice(5);
    const res = await api.copyMarkdown(scopeMap[scope] || scopeMap.all);
    toast(`已复制 Markdown（${res.length} 字符）`);
  } else {
    const res = await api.exportMarkdown(scopeMap[kind] || scopeMap.all);
    if (res.canceled) return;
    if (res.error) toast('导出失败：' + res.error);
    else toast('已导出：' + res.filePath);
  }
}
async function exportCurrentView() {
  let scope;
  if (ui.tab === 'projects') {
    if (ui.projectFilter === 'all') scope = { scope: 'all' };
    else scope = { scope: 'project', projectId: ui.projectFilter === 'none' ? null : ui.projectFilter };
  } else {
    scope = { scope: 'all' };
  }
  await saveNow();
  try {
    const res = await api.exportMarkdown(scope);
    if (res.canceled) return;
    if (res.error) toast('导出失败：' + res.error);
    else toast('已导出：' + res.filePath);
  } catch (err) { toast('导出失败：' + err.message); }
}

const SHORTCUT_DEFS = [
  { key: 'panel', input: '#shortcutInput', icon: 'keyboard', title: '呼出 / 收起悬浮面板', desc: '快速唤起工作台，不切换当前窗口', def: 'Alt+Space' },
  { key: 'full', input: '#fullShortcutInput', icon: 'expand', title: '打开全屏窗口', desc: '切换到全屏工作台', def: '' },
  { key: 'phrases', input: '#phrasesShortcutInput', icon: 'search', title: '常用语句速查', desc: '唤起常用语句列表，↑↓ 选择并键入光标处', def: 'Alt+P' },
];
function acceleratorFromEvent(e) {
  const parts = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Command');
  if (!parts.length) return null;
  const code = e.code || '';
  let key = '';
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^F\d{1,2}$/.test(code)) key = code;
  else if (['Space', 'Enter', 'Tab', 'Backspace', 'Delete', 'Up', 'Down', 'Left', 'Right', 'Home', 'End', 'PageUp', 'PageDown'].includes(code)) key = code;
  else if (e.key && e.key.length === 1) key = e.key.toUpperCase();
  if (!key) return null;
  parts.push(key);
  return parts.join('+');
}
function renderShortcutRows() {
  const box = $('#shortcutRows');
  if (!box) return;
  box.innerHTML = SHORTCUT_DEFS.map((d) => {
    const val = $(d.input).value;
    const rec = ui.recordingShortcut === d.key;
    return `<div class="sc-row">
      <div class="sc-icon">${icon(d.icon)}</div>
      <div class="sc-info">
        <div class="sc-title">${esc(d.title)}</div>
        <div class="sc-desc">${esc(d.desc)}</div>
      </div>
      <button type="button" class="sc-key ${rec ? 'recording' : ''}" data-action="record-shortcut" data-key="${d.key}">${rec ? '请按下快捷键…' : (val ? esc(val) : '未设置')}</button>
      <div class="sc-ops">
        <button type="button" class="sc-op" data-action="record-shortcut" data-key="${d.key}" title="编辑快捷键">${icon('edit')}</button>
        <button type="button" class="sc-op" data-action="reset-shortcut" data-key="${d.key}" title="恢复默认">${icon('reset')}</button>
      </div>
    </div>`;
  }).join('');
}
function renderSettingsSection(section) {
  ui.settingsSection = section || 'shortcuts';
  $$('[data-settings-section]').forEach((b) => b.classList.toggle('active', b.dataset.settingsSection === ui.settingsSection));
  $$('[data-settings-pane]').forEach((p) => p.classList.toggle('hidden', p.dataset.settingsPane !== ui.settingsSection));
  const title = $('#settingsPaneTitle');
  if (title) title.textContent = ui.settingsSection === 'general' ? '通用设置' : '快捷键设置';
}
function openSettings() {
  $('#shortcutInput').value = meta ? meta.accelerator : 'Alt+Space';
  $('#fullShortcutInput').value = meta && meta.fullShortcut ? meta.fullShortcut : '';
  $('#phrasesShortcutInput').value = meta && meta.phrasesShortcut ? meta.phrasesShortcut : 'Alt+P';
  $('#hideOnBlur').checked = Boolean(state.settings.hideOnBlur);
  $('#settingsMsg').textContent = '';
  $('#settingsMsg').className = 'msg';
  ui.recordingShortcut = null;
  renderShortcutRows();
  renderSettingsSection('shortcuts');
  $('#settingsDialog').classList.remove('hidden');
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  const dragHandle = $('#panelDragHandle');
  if (dragHandle && !isFull && api.panelDragStart) {
    let pressed = false, startX = 0, startY = 0, moved = 0;
    dragHandle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.top-actions')) return;
      pressed = true; moved = 0;
      startX = e.clientX; startY = e.clientY;
      dragHandle.setPointerCapture(e.pointerId);
      api.panelDragStart();
    });
    dragHandle.addEventListener('pointermove', (e) => {
      if (!pressed) return;
      moved = Math.max(moved, Math.hypot(e.clientX - startX, e.clientY - startY));
      if (moved > 3) api.panelDragMove();
    });
    const endDrag = async () => {
      if (!pressed) return;
      pressed = false;
      await api.panelDragEnd();
    };
    dragHandle.addEventListener('pointerup', endDrag);
    dragHandle.addEventListener('pointercancel', endDrag);
  }

  let lastProjectTabClick = { id: null, time: 0 };
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('.custom-select') && !e.target.closest('.select-menu')) closeAllSelectMenus();

    const modeTab = e.target.closest('[data-task-mode]');
    if (modeTab) { setTaskMode(modeTab.dataset.taskMode); return; }

    if (e.target.closest('#quickSampleBtn')) {
      const sampleProj = state.projects[0] ? state.projects[0].name : '分组名';
      $('#quickInput').value = `实现变更评审打分接口 @${sampleProj} !重要 预期开始2026-12-30 预期结束2026-12-31 [进行中]\n\n- 支持按规则维度打分\n- 输出总分与改进建议`;
      renderQuickPreview();
      $('#quickInput').focus();
      return;
    }

    if (e.target.closest('#batchSampleBtn')) {
      const sampleProj = state.projects[0] ? state.projects[0].name : '分组名';
      $('#batchInput').value = `实现变更评审打分接口 @${sampleProj} !重要 预期开始2026-12-30 预期结束2026-12-31\n梳理数据表结构\n编写接口文档 @${sampleProj} [进行中] !一般`;
      renderBatchPreview();
      $('#batchInput').focus();
      return;
    }

    const tab = e.target.closest('[data-tab]');
    if (tab) {
      ui.tab = tab.dataset.tab;
      if (ui.tab === 'month') setCalMonthFromDate(ui.date);
      render(); return;
    }

    const monthFilter = e.target.closest('[data-month-filter]');
    if (monthFilter) {
      const key = monthFilter.dataset.monthFilter;
      if (key === 'all') ui.monthProjectIds = [];
      else {
        const i = ui.monthProjectIds.indexOf(key);
        if (i >= 0) ui.monthProjectIds.splice(i, 1);
        else ui.monthProjectIds.push(key);
      }
      render(); return;
    }

    const prioFilter = e.target.closest('[data-priority-filter]');
    if (prioFilter) {
      ui.priorityFilter = prioFilter.dataset.priorityFilter;
      render(); return;
    }

    const filter = e.target.closest('[data-filter]');
    if (filter) {
      const pid = filter.dataset.projectId || null;
      const now = Date.now();
      if (pid && lastProjectTabClick.id === pid && now - lastProjectTabClick.time < 450) {
        lastProjectTabClick = { id: null, time: 0 };
        openProjectDialog(pid);
        return;
      }
      lastProjectTabClick = { id: pid, time: now };
      ui.projectFilter = filter.dataset.filter;
      render(); return;
    }

    const exp = e.target.closest('[data-export]');
    if (exp) {
      $('#exportMenu').classList.add('hidden');
      try { await flushAndExport(exp.dataset.export); } catch (err) { toast('导出失败：' + err.message); }
      return;
    }

    const color = e.target.closest('[data-color]');
    if (color) { selectedColor = color.dataset.color; renderColorPicker(); return; }

    const seg = e.target.closest('[data-mode]');
    if (seg) { setPreviewMode(seg.dataset.mode === 'preview'); return; }

    const noteModeBtn = e.target.closest('[data-note-mode]');
    if (noteModeBtn) { setNoteMode(noteModeBtn.dataset.noteMode === 'preview'); return; }

    const settingsNav = e.target.closest('[data-settings-section]');
    if (settingsNav) { renderSettingsSection(settingsNav.dataset.settingsSection); return; }

    const scBtn = e.target.closest('[data-action="record-shortcut"], [data-action="reset-shortcut"]');
    if (scBtn) {
      const def = SHORTCUT_DEFS.find((d) => d.key === scBtn.dataset.key);
      if (def) {
        if (scBtn.dataset.action === 'reset-shortcut') {
          ui.recordingShortcut = null;
          $(def.input).value = def.def;
        } else {
          ui.recordingShortcut = ui.recordingShortcut === def.key ? null : def.key;
        }
        renderShortcutRows();
      }
      return;
    }

    const el = e.target.closest('[data-action]');
    if (!el) {
      if (e.target === $('#confirmDialog')) { closeConfirm(false); return; }
      if (!e.target.closest('#exportMenu')) $('#exportMenu').classList.add('hidden');
      return;
    }
    const action = el.dataset.action;
    const id = el.dataset.id;

    if (action === 'confirm-cancel') { closeConfirm(false); return; }
    if (action === 'confirm-ok') { closeConfirm(true); return; }
    if (action === 'export-view') { await exportCurrentView(); return; }
    if (action === 'edit-phrase') {
      startPhraseEdit(el.dataset.origIndex, el.dataset.index);
      return;
    }
    if (action === 'copy-phrase') {
      const text = ui.phrasesVisible[Number(el.dataset.index)];
      if (text) {
        await api.copyPhrase(text);
        toast('已复制到剪贴板');
      }
      return;
    }
    if (action === 'delete-phrase') {
      const text = ui.phrasesVisible[Number(el.dataset.index)];
      if (!text) return;
      try {
        ui.phrases = (await api.deletePhrase(text)) || [];
        renderPhrasesList();
        toast('已删除常用语句');
      } catch (err) { toast('删除失败：' + err.message); }
      return;
    }
    if (action === 'clear-note') {
      const input = $('#noteInput');
      if (input && input.value && !(await askConfirm('清空临时笔记', '确定清空临时笔记内容吗？此操作无法撤销。', '清空'))) return;
      clearTimeout(noteSaveTimer);
      const saved = await api.saveNote('');
      if (input) input.value = '';
      const pv = $('#notePreview');
      if (pv && ui.noteMode === 'preview') pv.innerHTML = '<span class="hint-text">暂无内容</span>';
      const meta = $('#noteMeta');
      if (meta) meta.textContent = noteMetaHtml(saved);
      toast('临时笔记已清空');
      return;
    }
    if (action === 'toggle-full') {
      if (isFull) api.closeFullWindow();
      else api.openFullWindow();
      return;
    }
    if (action === 'hide') return isFull ? api.closeFullWindow() : api.hidePanel();
    if (action === 'export-menu') { $('#exportMenu').classList.toggle('hidden'); return; }
    $('#exportMenu').classList.add('hidden');

    if (action === 'toggle-past') { ui.pastCollapsed = !ui.pastCollapsed; render(); return; }
    if (action === 'toggle-group') {
      const key = el.dataset.key;
      if (ui.collapsedGroups.has(key)) ui.collapsedGroups.delete(key);
      else ui.collapsedGroups.add(key);
      render(); return;
    }
    if (action === 'prev-day') { ui.date = shiftDate(ui.date, -1); setCalMonthFromDate(ui.date); render(); return; }
    if (action === 'next-day') { ui.date = shiftDate(ui.date, 1); setCalMonthFromDate(ui.date); render(); return; }
    if (action === 'today-btn') { ui.date = localDate(new Date()); setCalMonthFromDate(ui.date); render(); return; }
    if (action === 'cal-prev') { shiftCalMonth(-1); return; }
    else if (action === 'cal-next') { shiftCalMonth(1); return; }
    else if (action === 'cal-today') { ui.date = localDate(new Date()); setCalMonthFromDate(ui.date); render(); }
    else if (action === 'month-pick-day') {
      ui.date = el.dataset.date;
      setCalMonthFromDate(ui.date);
      ui.tab = 'today';
      render(); return;
    }
    else if (action === 'edit-plan-time') {
      const wrap = document.createElement('span');
      wrap.className = 'tl-time-editor';
      const s = document.createElement('input');
      s.type = 'time'; s.className = 'card-time-edit';
      s.value = el.dataset.start; s.dataset.field = 'planStart'; s.dataset.id = el.dataset.id;
      const e = document.createElement('input');
      e.type = 'time'; e.className = 'card-time-edit';
      e.value = el.dataset.end || ''; e.dataset.field = 'planEnd'; e.dataset.id = el.dataset.id;
      const sep = document.createElement('span'); sep.textContent = ' - '; sep.className = 'time-sep';
      wrap.append(s, sep, e);
      el.replaceWith(wrap);
      s.focus();
      const commit = () => { if (document.body.contains(wrap)) render(); };
      s.addEventListener('change', () => {
        const t = taskOf(s.dataset.id);
        if (t && /^\d{2}:\d{2}$/.test(s.value)) { t.planStart = s.value; t.updatedAt = nowIso(); scheduleSave(); }
      });
      e.addEventListener('change', () => {
        const t = taskOf(e.dataset.id);
        if (t && /^\d{2}:\d{2}$/.test(e.value)) { t.planEnd = e.value; t.updatedAt = nowIso(); scheduleSave(); }
      });
      wrap.addEventListener('focusout', (ev) => {
        if (!wrap.contains(ev.relatedTarget)) setTimeout(commit, 0);
      });
      return;
    }
    else if (action === 'toggle-expand') {
      if (ui.expandedCards.has(id)) ui.expandedCards.delete(id);
      else ui.expandedCards.add(id);
      render();
    }
    else if (action === 'edit-title') {
      ui.editingCard = { id, field: 'title' };
      render();
      const inp = $('.card-inline-title');
      if (inp) { inp.focus(); inp.select(); }
      return;
    }
    else if (action === 'edit-card-time') {
      ui.editingCard = { id, field: 'time' };
      render();
      const inp = $('.card-inline-time');
      if (inp) inp.focus();
      return;
    }
    else if (action === 'cycle-priority') {
      const t = taskOf(id);
      if (t) { t.priority = t.priority === 1 ? 2 : 1; t.updatedAt = nowIso(); scheduleSave(); render(); }
      return;
    }
    else if (action === 'edit-requirement') {
      const box = el.closest('.card-expand');
      const startHeight = box ? box.getBoundingClientRect().height : 0;
      ui.editingRequirementId = id;
      render();
      const ta = $('.card-req-edit');
      if (ta) {
        if (startHeight) {
          const cs = getComputedStyle(ta.parentElement);
          const chrome = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
            + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
          ta.style.height = Math.max(19, startHeight - chrome) + 'px';
        }
        ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      }
      return;
    }
    else if (action === 'toggle-done') {
      const t = taskOf(id);
      if (t) { t.status = t.status === 'done' ? 'todo' : 'done'; t.updatedAt = nowIso(); scheduleSave(); render(); }
    } else if (action === 'unplan') {
      state.dailyPlans[ui.date] = planOf(ui.date).filter((x) => x !== id);
      if (!state.dailyPlans[ui.date].length) delete state.dailyPlans[ui.date];
      scheduleSave(); render();
    } else if (action === 'new-task') openTaskDrawer(null);
    else if (action === 'new-task-in-project') openTaskDrawer(null, el.dataset.projectId || '');
    else if (action === 'edit') openTaskDrawer(id);
    else if (action === 'close-drawer') closeTaskDrawer();
    else if (action === 'delete-task') {
      const t = taskOf(id);
      if (!(await askConfirm('确认删除任务', `确定删除「${t ? t.title : '该任务'}」吗？此操作无法撤销。`, '删除'))) return;
      state.tasks = state.tasks.filter((t) => t.id !== id);
      for (const date of Object.keys(state.dailyPlans)) {
        state.dailyPlans[date] = state.dailyPlans[date].filter((x) => x !== id);
        if (!state.dailyPlans[date].length) delete state.dailyPlans[date];
      }
      for (const date of Object.keys(state.planSlots)) {
        delete state.planSlots[date][id];
        if (!Object.keys(state.planSlots[date]).length) delete state.planSlots[date];
      }
      await saveNow(); closeTaskDrawer(); render(); toast('已删除任务');
    } else if (action === 'new-project') openProjectDialog(null);
    else if (action === 'new-project-from-task') {
      ui.projectDialogFromTask = true;
      openProjectDialog(null);
    }
    else if (action === 'edit-project') openProjectDialog(ui.projectFilter);
    else if (action === 'close-project-dialog') closeProjectDialog();
    else if (action === 'delete-project') {
      const pid = ui.editingProjectId;
      const p = projectOf(pid);
      if (!(await askConfirm('确认删除分组', `删除分组「${p ? p.name : ''}」后，其任务会归入「未分组」，确认继续？`, '删除'))) return;
      state.tasks.forEach((t) => { if (t.projectId === pid) t.projectId = null; });
      state.projects = state.projects.filter((p) => p.id !== pid);
      if (ui.projectFilter === pid) ui.projectFilter = state.projects[0] ? state.projects[0].id : 'none';
      ui.monthProjectIds = ui.monthProjectIds.filter((id) => id !== pid);
      await saveNow(); closeProjectDialog(); render(); toast('已删除分组');
    } else if (action === 'settings') openSettings();
    else if (action === 'close-settings') $('#settingsDialog').classList.add('hidden');
    else if (action === 'save-settings') {
      const panel = $('#shortcutInput').value.trim() || 'Alt+Space';
      const full = $('#fullShortcutInput').value.trim();
      const phrases = $('#phrasesShortcutInput').value.trim() || 'Alt+P';
      const res = await api.setShortcuts({ panel, full, phrases });
      meta = await api.getMeta();
      state.settings.hideOnBlur = $('#hideOnBlur').checked;
      state.settings.shortcut = meta.accelerator;
      state.settings.fullShortcut = meta.fullShortcut || '';
      state.settings.phrasesShortcut = meta.phrasesShortcut || '';
      await saveNow();
      renderStatus();
      const msg = $('#settingsMsg');
      const errs = [];
      if (!res.panel.ok) errs.push('呼出快捷键未生效：' + res.panel.error);
      if (!res.full.ok) errs.push('全屏快捷键未生效：' + res.full.error);
      if (!res.phrases.ok) errs.push('语句速查快捷键未生效：' + res.phrases.error);
      if (errs.length) { msg.className = 'msg'; msg.textContent = '设置已保存，但 ' + errs.join('；'); }
      else { msg.className = 'msg ok'; msg.textContent = '设置已保存，快捷键已生效'; }
    }
  });

  // 输入类事件
  document.addEventListener('input', async (e) => {
    if (e.target.id === 'searchInput') {
      ui.search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const box = $('#searchInput');
      if (box) { box.focus(); box.setSelectionRange(pos, pos); }
    } else if (e.target.id === 'phraseSearchInput') {
      ui.phraseSearch = e.target.value;
      renderPhrasesList();
    } else if (e.target.id === 'quickInput') {
      renderQuickPreview();
    } else if (e.target.id === 'batchInput') {
      renderBatchPreview();
    } else if (e.target.classList.contains('card-req-edit')) {
      const t = taskOf(e.target.dataset.id);
      if (t) { t.requirement = e.target.value; t.updatedAt = nowIso(); scheduleSave(); }
      e.target.style.height = 'auto';
      e.target.style.height = e.target.scrollHeight + 'px';
    }
  });
  document.addEventListener('focusout', (e) => {
    if (e.target.classList.contains('card-req-edit') && ui.editingRequirementId === e.target.dataset.id) {
      ui.editingRequirementId = null;
      render();
      return;
    }
    if (e.target.classList.contains('card-inline-title') && ui.editingCard && ui.editingCard.field === 'title') {
      const t = taskOf(e.target.dataset.id);
      if (t) {
        const v = e.target.value.trim();
        if (v) { t.title = v; t.updatedAt = nowIso(); scheduleSave(); }
      }
      ui.editingCard = null;
      render();
      return;
    }
    if (e.target.classList.contains('card-inline-time')) {
      setTimeout(() => {
        if (ui.editingCard && ui.editingCard.field === 'time' &&
            (!document.activeElement || !document.activeElement.closest('.card-inline-time-wrap'))) {
          ui.editingCard = null;
          render();
        }
      }, 0);
    }
  });
  document.addEventListener('change', async (e) => {
    if (e.target.classList.contains('card-inline-time')) {
      const t = taskOf(e.target.dataset.id);
      if (t) {
        const f = e.target.dataset.inlineField;
        t[f] = e.target.value || null;
        t.updatedAt = nowIso();
        scheduleSave();
      }
      return;
    }
    if (e.target.dataset.action === 'set-plan-time') {
      const date = e.target.dataset.date;
      const tid = e.target.dataset.id;
      const val = e.target.value;
      if (!/^\d{2}:\d{2}$/.test(val)) return;
      setSlotTime(date, tid, val);
      scheduleSave(); render();
    } else if (e.target.id === 'poolProjectFilter') {
      ui.projectFilter = e.target.value; render();
    } else if (e.target.name === 'projectId') {
      if (ui.taskMode === 'quick') renderQuickPreview();
      else if (ui.taskMode === 'batch') renderBatchPreview();
    }
  });

  // 表单提交
  $('#taskForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    let payload;
    if (ui.taskMode === 'quick') {
      const raw = $('#quickInput').value;
      if (!raw.trim()) { toast('先输入任务内容'); return; }
      const r = parseQuickInput(raw, state.projects);
      let projectId = r.projectId;
      if (r.newProjectName) {
        const p = { id: uid(), name: r.newProjectName, color: COLORS[state.projects.length % COLORS.length], archived: false, createdAt: nowIso() };
        state.projects.push(p);
        projectId = p.id;
      } else if (!projectId) {
        projectId = selectedProjectId();
      }
      payload = {
        title: r.title, projectId, status: r.status, priority: r.priority,
        startAt: r.startAt, endAt: r.endAt, requirement: r.requirement, updatedAt: nowIso(),
      };
    } else if (ui.taskMode === 'batch') {
      const items = parseBatchInput($('#batchInput').value, state.projects);
      if (!items.length) { toast('先输入任务列表'); return; }
      const ensureProject = (name) => {
        if (!name) return null;
        let p = state.projects.find((x) => x.name === name);
        if (!p) {
          p = { id: uid(), name, color: COLORS[state.projects.length % COLORS.length], archived: false, createdAt: nowIso() };
          state.projects.push(p);
        }
        return p.id;
      };
      const defaultPid = selectedProjectId();
      const ts = nowIso();
      const created = items.map((r) => ({
        id: uid(), createdAt: ts, updatedAt: ts,
        title: r.title, projectId: r.projectId || ensureProject(r.newProjectName) || defaultPid,
        status: r.status, priority: r.priority, startAt: r.startAt, endAt: r.endAt, requirement: r.requirement,
      }));
      state.tasks.unshift(...created);
      await saveNow();
      closeTaskDrawer();
      const revealed = revealNewTasks(created);
      render();
      toast(`已批量存入 ${created.length} 条任务${revealed ? '（已清除筛选以显示新任务）' : ''}`);
      return;
    } else {
      const f = e.target.elements;
      payload = {
        title: f.title.value.trim(),
        projectId: selectedProjectId(),
        status: f.status.value,
        priority: Number(f.priority.value) === 1 ? 1 : 2,
        startAt: f.startAt.value || null,
        endAt: f.endAt.value || null,
        planStart: f.planStart.value || null,
        planEnd: f.planEnd.value || null,
        requirement: f.requirement.value,
        updatedAt: nowIso(),
      };
      if (!payload.title) return;
    }
    const newTask = ui.editTaskId ? null : { id: uid(), createdAt: nowIso(), ...payload };
    if (ui.editTaskId) {
      Object.assign(taskOf(ui.editTaskId), payload);
    } else {
      state.tasks.unshift(newTask);
    }
    await saveNow();
    closeTaskDrawer();
    const revealed = newTask ? revealNewTasks([newTask]) : false;
    render();
    toast(revealed ? '已保存（已清除筛选以显示新任务）' : '已保存');
  });

  $('#projectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return;
    let savedProject;
    if (ui.editingProjectId) {
      savedProject = projectOf(ui.editingProjectId);
      Object.assign(savedProject, { name, color: selectedColor });
    } else {
      savedProject = { id: uid(), name, color: selectedColor, archived: false, createdAt: nowIso() };
      state.projects.push(savedProject);
      ui.projectFilter = savedProject.id;
    }
    const fromTask = ui.projectDialogFromTask;
    ui.projectDialogFromTask = false;
    await saveNow();
    closeProjectDialog();
    if (fromTask) {
      renderProjectRadios(savedProject.id);
      if (ui.taskMode === 'quick') renderQuickPreview();
      else if (ui.taskMode === 'batch') renderBatchPreview();
      toast('分组已保存');
      return;
    }
    render();
    toast('分组已保存');
  });

  const view = $('#view');
  view.addEventListener('input', (e) => {
    if (e.target.id !== 'noteInput') return;
    const text = e.target.value;
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(async () => {
      try {
        const saved = await api.saveNote(text);
        const meta = $('#noteMeta');
        if (meta) meta.textContent = noteMetaHtml(saved);
      } catch (err) { toast('笔记保存失败：' + err.message); }
    }, 200);
  });

  // 拖拽：分组栏排序 / 今日计划区安排与排序 / 任务池移除安排
  view.addEventListener('dragstart', (e) => {
    const projBtn = e.target.closest('.side-tab-project');
    if (projBtn) {
      draggedProjectId = projBtn.dataset.projectId;
      e.dataTransfer.setData('text/plain', `project:${draggedProjectId}`);
      e.dataTransfer.effectAllowed = 'move';
      projBtn.classList.add('dragging');
      return;
    }
    if (e.target.closest('.card-expand, .card-inline-input, .card-inline-time-wrap')) { e.preventDefault(); return; }
    const card = e.target.closest('.task-card');
    if (!card) return;
    draggedId = card.dataset.id;
    e.dataTransfer.setData('text/plain', draggedId);
    e.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  view.addEventListener('dragend', () => {
    draggedId = null;
    draggedProjectId = null;
    $$('.dragging').forEach((x) => x.classList.remove('dragging'));
    $$('.drag-over').forEach((x) => x.classList.remove('drag-over'));
    $$('.drop-target').forEach((x) => x.classList.remove('drop-target'));
    $$('.drop-before, .drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
  });
  view.addEventListener('dragover', (e) => {
    if (draggedProjectId) {
      const item = e.target.closest('.side-tab-item[data-project-id]');
      if (item && item.dataset.projectId !== draggedProjectId) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = item.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        $$('.side-tab-item').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
        item.classList.add(after ? 'drop-after' : 'drop-before');
      } else {
        $$('.side-tab-item').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      }
      return;
    }
    const zone = e.target.closest('.dropzone');
    if (!zone || !draggedId || zone.dataset.slot === 'readonly') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    $$('.dropzone').forEach((z) => z.classList.toggle('drag-over', z === zone));
    const row = zone.dataset.slot === 'plan' ? e.target.closest('.tl-row') : null;
    $$('.tl-row').forEach((r) => r.classList.toggle('drop-target', r === row));
  });
  view.addEventListener('dragleave', (e) => {
    const zone = e.target.closest('.dropzone');
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('drag-over');
  });
  view.addEventListener('drop', async (e) => {
    if (draggedProjectId) {
      const item = e.target.closest('.side-tab-item[data-project-id]');
      if (!item) return;
      e.preventDefault();
      const fromId = draggedProjectId;
      const toId = item.dataset.projectId;
      const rect = item.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      draggedProjectId = null;
      $$('.side-tab-item').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
      $$('.dragging').forEach((x) => x.classList.remove('dragging'));
      if (reorderProjects(fromId, toId, after)) {
        await saveNow();
        render();
      }
      return;
    }
    const zone = e.target.closest('.dropzone');
    if (!zone || !draggedId || zone.dataset.slot === 'readonly') return;
    e.preventDefault();
    const id = draggedId;
    const arr = planOf(ui.date).slice();
    if (zone.dataset.slot === 'all-group') {
      const t = taskOf(id);
      if (t) {
        const pid = zone.dataset.projectId || null;
        if (t.projectId !== pid) { t.projectId = pid; t.updatedAt = nowIso(); }
      }
    } else if (zone.dataset.slot === 'plan') {
      const row = e.target.closest('.tl-row');
      const hour = row ? Number(row.dataset.hour) : null;
      if (!arr.includes(id)) arr.push(id);
      state.dailyPlans[ui.date] = arr;
      if (hour !== null && hour >= 8 && hour <= 23) {
        setSlotTime(ui.date, id, `${pad(hour)}:00`);
        const t = taskOf(id);
        if (t) {
          t.planStart = `${pad(hour)}:00`;
          t.planEnd = `${pad(Math.min(23, hour + 1))}:00`;
          t.updatedAt = nowIso();
        }
      }
    } else {
      state.dailyPlans[ui.date] = arr.filter((x) => x !== id);
      if (!state.dailyPlans[ui.date].length) delete state.dailyPlans[ui.date];
    }
    await saveNow();
    render();
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'quickAddInput') {
      if (e.key === 'Enter') {
        e.preventDefault();
        quickAddTask().catch((err) => toast('新建失败：' + err.message));
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        e.target.value = ''; e.target.blur();
        return;
      }
    }
    if (e.key === 'Escape' && confirmResolver) {
      e.preventDefault();
      e.stopPropagation();
      closeConfirm(false);
      return;
    }
    if (e.target.classList.contains('card-inline-title')) {
      if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); return; }
      if (e.key === 'Escape') { e.stopPropagation(); ui.editingCard = null; render(); return; }
    }
    if (e.target.classList.contains('card-inline-time') && e.key === 'Escape') {
      e.stopPropagation(); ui.editingCard = null; render(); return;
    }
    if (ui.recordingShortcut) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        ui.recordingShortcut = null;
        renderShortcutRows();
        return;
      }
      const acc = acceleratorFromEvent(e);
      if (acc) {
        const def = SHORTCUT_DEFS.find((d) => d.key === ui.recordingShortcut);
        if (def) $(def.input).value = acc;
        ui.recordingShortcut = null;
        renderShortcutRows();
      }
      return;
    }
    if (e.key !== 'Escape') return;
    if (ui.editingRequirementId) { ui.editingRequirementId = null; render(); return; }
    if ($$('.select-menu:not(.hidden)').length) { closeAllSelectMenus(); return; }
    const overlays = ['#settingsDialog', '#projectDialog', '#taskDrawer'];
    for (const sel of overlays) {
      const el = $(sel);
      if (el && !el.classList.contains('hidden')) { el.classList.add('hidden'); return; }
    }
    if (!$('#exportMenu').classList.contains('hidden')) { $('#exportMenu').classList.add('hidden'); return; }
    if (isFull) api.closeFullWindow();
    else api.hidePanel();
  });
}

async function init() {
  [state, meta] = await Promise.all([api.loadState(), api.getMeta()]);
  bindEvents();
  $('#fullBtn').innerHTML = icon(isFull ? 'minimize' : 'fullscreen');
  $('#topDownloadBtn').innerHTML = icon('download');
  $('[data-action="settings"]').innerHTML = icon('settings');
  $('[data-action="hide"]').innerHTML = icon('close');
  $$('.settings-nav-item').forEach((b) => {
    const span = b.querySelector('span');
    if (!span) return;
    span.innerHTML = icon(b.dataset.settingsSection === 'general' ? 'settings' : 'keyboard');
  });
  if (isFull) {
    $('#fullBtn').title = '关闭全屏窗口，回到悬浮窗';
    const hideBtn = $('[data-action="hide"]');
    if (hideBtn) hideBtn.title = '关闭全屏窗口';
  }
  render();
  if (api.onStateUpdated) {
    api.onStateUpdated(async () => {
      state = await api.loadState();
      if (ui.projectFilter !== 'all' && ui.projectFilter !== 'none' && !projectOf(ui.projectFilter)) {
        ui.projectFilter = 'none';
      }
      const validMonthIds = new Set([...state.projects.map((p) => p.id), 'none']);
      ui.monthProjectIds = ui.monthProjectIds.filter((id) => validMonthIds.has(id));
      const editingNote = ui.tab === 'notes' && ui.noteMode === 'edit'
        && document.activeElement && document.activeElement.id === 'noteInput';
      if (!editingNote) render();
    });
  }
  if (api.onSideDataUpdated) {
    api.onSideDataUpdated(() => {
      const editingNote = document.activeElement && document.activeElement.id === 'noteInput';
      if (ui.tab === 'notes' && !editingNote) renderNotes();
      if (ui.tab === 'phrases') renderPhrases();
    });
  }
  if (api.onPhraseInsert) {
    api.onPhraseInsert(({ text, info }) => {
      const inputs = $$('input, textarea');
      const firstCls = info && info.cls ? String(info.cls).trim().split(/\s+/)[0] : '';
      const el = inputs.find((x) => info && info.id && x.id === info.id)
        || inputs.find((x) => info && info.name && x.getAttribute('name') === info.name)
        || inputs.find((x) => firstCls && x.classList.contains(firstCls));
      if (!el) return;
      const start = Number.isFinite(info.start) ? Math.min(info.start, el.value.length) : el.value.length;
      const end = Number.isFinite(info.end) ? Math.min(info.end, el.value.length) : start;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      const pos = start + text.length;
      el.focus();
      try { el.setSelectionRange(pos, pos); } catch (_) {}
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  if (meta && !meta.ok) toast(`快捷键 ${meta.accelerator} 未生效：${meta.error}`);
  else if (meta && meta.phrasesShortcutOk === false) toast(`语句速查快捷键 ${meta.phrasesShortcut} 未生效：${meta.phrasesShortcutError}`);
}
init();
