'use strict';

const STATUS_LABEL = { todo: '待办', doing: '进行中', done: '已完成' };
const PRIORITY_LABEL = { 1: '重要', 2: '一般' };

function formatLocalDateTime(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function indentBlock(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => (line.trim() ? `  ${line}` : ''))
    .join('\n');
}

function taskLine(task, plansByTask) {
  const meta = [];
  if (task.priority === 1) meta.push('`重要`');
  if (task.startAt) meta.push(`\`预期 ${task.startAt}\``);
  if (task.endAt && task.endAt !== task.startAt) meta.push(`\`至 ${task.endAt}\``);
  if (task.planStart || task.planEnd) meta.push(`\`规划执行 ${task.planStart || '?'} - ${task.planEnd || '?'}\``);
  const dates = plansByTask.get(task.id) || [];
  if (dates.length) meta.push(`\`计划 ${dates.join(', ')}\``);
  const suffix = meta.length ? ` ${meta.join(' ')}` : '';
  const check = task.status === 'done' ? 'x' : ' ';
  const lines = [`- [${check}] **${task.title || '未命名任务'}**${suffix}`];
  if (task.requirement && task.requirement.trim()) {
    lines.push('', indentBlock(task.requirement.trim()), '');
  }
  return lines.join('\n');
}

function groupByStatus(tasks, plansByTask) {
  const out = [];
  for (const status of ['todo', 'doing', 'done']) {
    const list = tasks.filter((t) => t.status === status);
    if (!list.length) continue;
    out.push(`### ${STATUS_LABEL[status]} (${list.length})`, '');
    for (const t of list) out.push(taskLine(t, plansByTask));
  }
  return out.join('\n');
}

/**
 * 生成 Markdown 文本
 * @param {object} state
 * @param {{scope:'all'|'project'|'day', projectId?:string, date?:string}} options
 */
function buildMarkdown(state, options = {}) {
  const scope = options.scope || 'all';
  const projectMap = new Map(state.projects.map((p) => [p.id, p]));
  const plansByTask = new Map();
  for (const [date, ids] of Object.entries(state.dailyPlans || {})) {
    for (const id of ids) {
      if (!plansByTask.has(id)) plansByTask.set(id, []);
      plansByTask.get(id).push(date);
    }
  }
  for (const dates of plansByTask.values()) dates.sort();

  let tasks = state.tasks || [];
  let scopeLabel = '全部任务';
  let sections = [];

  if (scope === 'project') {
    const project = projectMap.get(options.projectId) || null;
    tasks = tasks.filter((t) => t.projectId === options.projectId);
    scopeLabel = `分组：${project ? project.name : '未分组'}`;
    sections = [groupByStatus(tasks, plansByTask)];
  } else if (scope === 'day') {
    const date = options.date || new Date().toISOString().slice(0, 10);
    const orderedIds = (state.dailyPlans && state.dailyPlans[date]) || [];
    const byId = new Map(tasks.map((t) => [t.id, t]));
    tasks = orderedIds.map((id) => byId.get(id)).filter(Boolean);
    scopeLabel = `当日计划：${date}`;
    sections = [
      `### 计划任务 (${tasks.length})`,
      '',
      tasks.map((t) => taskLine(t, plansByTask)).join('\n'),
    ];
  } else {
    const groups = [
      ...state.projects.filter((p) => !p.archived || tasks.some((t) => t.projectId === p.id)),
      { id: null, name: '未分组' },
    ];
    for (const group of groups) {
      const list = tasks.filter((t) => t.projectId === group.id);
      if (!list.length) continue;
      const title = group.id ? `## 分组：${group.name}` : '## 未分组';
      sections.push(title, '', groupByStatus(list, plansByTask));
    }
    if (!sections.length) sections.push('_暂无任务_');
  }

  const head = [
    '# 工作管理导出',
    '',
    `> 导出时间：${formatLocalDateTime()}`,
    `> 范围：${scopeLabel} · 共 ${tasks.length} 项`,
    '',
  ];
  return `${head.join('\n')}\n${sections.join('\n').trimEnd()}\n`;
}

module.exports = { buildMarkdown, formatLocalDateTime };
