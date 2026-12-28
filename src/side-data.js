'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

function resolvePath(syncDir, value, defaultName) {
  if (typeof value === 'string' && value.trim()) {
    const p = value.trim().replace(/^~(?=\/|$)/, os.homedir());
    return path.isAbsolute(p) ? p : path.resolve(syncDir, p);
  }
  return path.join(syncDir, defaultName);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp`);
  const text = JSON.stringify(value, null, 2) + '\n';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
  return crypto.createHash('sha256').update(text).digest('hex');
}

function normalizePhrases(raw) {
  return Array.isArray(raw)
    ? raw.filter((p) => typeof p === 'string' && p.trim()).map((p) => p.trim())
    : [];
}

function normalizeNote(raw) {
  const note = raw && typeof raw === 'object' ? raw : {};
  return {
    text: typeof note.text === 'string' ? note.text : '',
    updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : '',
  };
}

function createSideData(config, syncDir, legacyNote) {
  const notesPath = resolvePath(syncDir, config.tempNoteFile, 'notes.json');
  const phrasesPath = resolvePath(syncDir, config.phrasesFile, 'phrases.json');

  // 首次升级迁移：旧版 config.json 的 phrases / data.json 的 tempNote
  if (!fs.existsSync(phrasesPath)) {
    const fromConfig = normalizePhrases(config.phrases);
    writeJsonAtomic(phrasesPath, fromConfig);
    if (fromConfig.length) console.info('[side-data] 已将 config.json 的常用语句迁移至:', phrasesPath);
  }
  if (!fs.existsSync(notesPath)) {
    const legacy = normalizeNote(legacyNote);
    writeJsonAtomic(notesPath, legacy);
    if (legacy.text) console.info('[side-data] 已将 data.json 的临时笔记迁移至:', notesPath);
  }

  function readPhrases() {
    return normalizePhrases(readJson(phrasesPath, []));
  }
  function savePhrases(list) {
    const clean = normalizePhrases(list);
    writeJsonAtomic(phrasesPath, clean);
    return clean;
  }
  function readNote() {
    return normalizeNote(readJson(notesPath, null));
  }
  function saveNote(text) {
    const value = { text: typeof text === 'string' ? text : '', updatedAt: new Date().toISOString() };
    writeJsonAtomic(notesPath, value);
    return value;
  }

  return { notesPath, phrasesPath, readPhrases, savePhrases, readNote, saveNote };
}

module.exports = { createSideData, resolvePath, normalizePhrases, normalizeNote };
