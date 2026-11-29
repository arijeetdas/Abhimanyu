// Code editors: VS Code, Antigravity IDE and Cursor. All three are VS Code-family editors, so they share
// the launcher options (-r, --install-extension, --list-extensions) and read .vscode/ in the project.
import fs from 'node:fs';
import path from 'node:path';

import { loadState, ROOT, saveState } from './config.mjs';
import { run, task } from './sh.mjs';
import { install, locate } from './tools.mjs';
import * as ui from './ui.mjs';

/** Order = preference when the person has not picked one. */
export const EDITORS = [
  { id: 'code', tool: 'code', name: 'VS Code', hint: 'the default team editor' },
  { id: 'antigravity', tool: 'antigravity', name: 'Antigravity IDE', hint: "Google's agent-first editor; reads AGENTS.md / GEMINI.md" },
  { id: 'cursor', tool: 'cursor', name: 'Cursor', hint: 'AI editor; reads AGENTS.md' },
];

/** Every editor with where it is: [{ ...editor, found: { cmd, dir, onPath } | null }] */
export function detect() {
  return EDITORS.map((e) => ({ ...e, found: locate(e.tool) }));
}

export const installed = () => detect().filter((e) => e.found);

/** The editor to open files in: the one picked in setup if it is still installed, else the first installed. */
export function preferred() {
  const list = installed();
  return list.find((e) => e.id === loadState().editor) || list[0] || null;
}

export const preferredName = () => preferred()?.name || 'your editor';

/** Open files in the preferred editor, reusing its window. Returns the editor name, or null if none. */
export function openFiles(files = []) {
  const e = preferred();
  if (!e) return null;
  run(e.found.cmd, ['-r', ROOT, ...files.map((f) => path.join(ROOT, f))], { quiet: true });
  return e.name;
}

function recommendations() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, '.vscode', 'extensions.json'), 'utf8')).recommendations || [];
  } catch {
    return [];
  }
}

/** Extension ids a VS Code-family launcher reports (ignores log noise some forks print). */
function listExtensions(cmd) {
  const r = run(cmd, ['--list-extensions'], { quiet: true, timeout: 60000 });
  return new Set(
    r.stdout
      .split(/\r?\n/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => /^[a-z0-9-]+\.[a-z0-9.-]+$/.test(l)),
  );
}

/**
 * Install the team's recommended extensions (.vscode/extensions.json) into one editor.
 * Antigravity and Cursor use the Open VSX marketplace, which may not have every extension: those are reported.
 */
export async function installExtensions(id) {
  const e = detect().find((x) => x.id === id);
  if (!e?.found) return;
  const recs = recommendations();
  if (!recs.length) return;
  const have = listExtensions(e.found.cmd);
  const todo = recs.filter((r) => !have.has(r.toLowerCase()));
  if (!todo.length) return ui.ok(`${e.name}: recommended extensions already installed`);
  const missing = [];
  for (const ext of todo) {
    const r = await task(`${e.name} extension ${ext}`, e.found.cmd, ['--install-extension', ext, '--force'], { done: `${e.name}: installed ${ext}`, showTailOnFail: false });
    if (!r.ok) missing.push(ext);
  }
  if (missing.length) {
    ui.warn(`${e.name} could not install: ${missing.join(', ')}`);
    ui.hint(id === 'code' ? 'Try again later, or install them from the Extensions panel.' : `${e.name} uses the Open VSX marketplace; search for them in its Extensions panel, or skip them (they are helpers, not required).`);
  }
}

/** Setup: pick editors to install/configure and the one dev opens files in. */
export async function setupEditors() {
  const found = detect();
  const picks = await ui.multiselect(
    'Which code editors do you use?',
    found.map((e) => ({
      value: e.id,
      label: e.name,
      hint: e.found ? `installed${e.found.onPath ? '' : ', launcher not on PATH yet'}` : e.hint,
      checked: !!e.found || e.id === 'code',
    })),
  );
  for (const id of picks) {
    const e = found.find((x) => x.id === id);
    if (!e.found && !(await install(e.tool))) continue;
    await installExtensions(id);
  }
  const now = installed();
  if (now.length > 1) {
    const cur = preferred();
    const pick = await ui.select(
      'Which editor should dev open files in (for example to fix a merge conflict)?',
      now.map((e) => ({ value: e.id, label: e.name })),
      { initial: Math.max(0, now.findIndex((e) => e.id === cur?.id)) },
    );
    saveState({ editor: pick });
  } else if (now.length === 1) saveState({ editor: now[0].id });
  if (now.some((e) => e.id === 'antigravity')) {
    ui.hint('Antigravity reads AGENTS.md and GEMINI.md in the project, which point to RULES.md: its agent follows the team rules automatically.');
  }
}

/** Doctor rows for the "Editors" group. */
export function doctorRows(add) {
  const list = detect();
  const pref = preferred();
  for (const e of list) {
    if (!e.found) {
      add('Editors', e.name, 'info', `not installed${e.id === 'code' ? ' (recommended editor)' : ''}`);
      continue;
    }
    const where = e.found.onPath ? `launcher: ${path.basename(e.found.cmd)}` : 'installed, launcher not on PATH (see PATH below)';
    add('Editors', e.name, e.found.onPath ? 'ok' : 'warn', `${where}${pref?.id === e.id ? ' · opens your files' : ''}`);
  }
  const rules = ['AGENTS.md', 'GEMINI.md', 'RULES.md'].filter((f) => !fs.existsSync(path.join(ROOT, f)));
  if (list.some((e) => e.found && e.id !== 'code')) {
    add('Editors', 'Agent rules', rules.length ? 'warn' : 'ok', rules.length ? `missing ${rules.join(', ')} (agents will not see the team rules)` : 'AGENTS.md / GEMINI.md point agents to RULES.md');
  }
}

