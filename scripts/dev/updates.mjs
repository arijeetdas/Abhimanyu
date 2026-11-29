// Updates: Node.js, Expo SDK packages, app and backend packages, and tools.
// Policy (RULES.md section 2): small updates (same major version, or what the current Expo SDK expects) are
// offered directly. Big ones (a new Node.js major, a new Expo SDK) are team decisions: they are shown, and
// only done through a guided upgrade on a new branch that ends in a pull request.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { loadState, MIN, PATHS, ROOT, saveState } from './config.mjs';
import { explain } from './diagnose.mjs';
import * as G from './git.mjs';
import { cmpVer, isMac, isWin, run, runAsync, task, which } from './sh.mjs';
import { install } from './tools.mjs';
import * as ui from './ui.mjs';

const { c } = ui;
const exists = (p) => fs.existsSync(p);
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};
const majorOf = (v) => parseInt(String(v).replace(/^v/, ''), 10) || 0;
const hoursSince = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 36e5 : Infinity);
const launcher = isWin ? '.\\dev' : './dev';

/** Packages the team pinned on purpose (RULES.md: three ~0.186). Never moved by an update. */
const PINNED = ['three', '@types/three'];

// ─── Version ranges (enough of semver for engines fields) ────────────────────

function cmpOne(v, cond) {
  const m = cond.match(/^(\^|~|>=|<=|>|<|=)?v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  if (!m) return true;
  const [, op = '=', a, b = '0', p = '0'] = m;
  const d = cmpVer(v, `${a}.${b}.${p}`);
  const [va, vb] = String(v).split('.').map(Number);
  if (op === '^') return d >= 0 && va === Number(a);
  if (op === '~') return d >= 0 && va === Number(a) && vb === Number(b);
  if (op === '>=') return d >= 0;
  if (op === '>') return d > 0;
  if (op === '<=') return d <= 0;
  if (op === '<') return d < 0;
  return d === 0;
}

/** Does version v satisfy a range such as "^22.13.0 || ^24.3.0 || >= 26.0.0"? */
export function satisfies(v, range) {
  if (!range) return true;
  return range.split('||').some((part) =>
    part
      .replace(/(>=|<=|>|<|=|\^|~)\s+/g, '$1')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .every((cond) => cmpOne(String(v).replace(/^v/, ''), cond)),
  );
}

/** Node.js versions the app accepts: from the installed Expo SDK, else frontend/package.json, else MIN. */
export function nodeRange() {
  const expo = readJson(path.join(PATHS.frontend, 'node_modules', 'expo', 'package.json'));
  if (expo?.engines?.node) return { range: expo.engines.node, from: `Expo SDK ${majorOf(expo.version)}` };
  const app = readJson(path.join(PATHS.frontend, 'package.json'));
  if (app?.engines?.node) return { range: app.engines.node, from: 'frontend/package.json' };
  return { range: `>=${MIN.node}`, from: 'the dev script' };
}

/** The team's Node.js major version from .nvmrc (null if there is none). */
export function teamNodeMajor() {
  try {
    return majorOf(fs.readFileSync(PATHS.nvmrc, 'utf8').trim()) || null;
  } catch {
    return null;
  }
}

/** How this Node.js was installed, so it is upgraded the same way. */
export function nodeManager() {
  const exe = process.execPath.toLowerCase();
  const nvmLink = (process.env.NVM_SYMLINK || '').toLowerCase();
  if (process.env.NVM_HOME && nvmLink && exe.startsWith(nvmLink)) return 'nvm-windows';
  if (/fnm/.test(exe) || process.env.FNM_DIR) return 'fnm';
  if (/volta/.test(exe)) return 'volta';
  if (/scoop/.test(exe)) return 'scoop';
  if (/[\\/]\.nvm[\\/]/.test(exe)) return 'nvm';
  if (isWin && /program files( \(x86\))?[\\/]nodejs/.test(exe)) return 'installer';
  if (isMac && /homebrew|cellar/.test(exe)) return 'brew';
  return 'unknown';
}

// ─── Checks (network; run in parallel, cached in .dev/updates.json) ──────────

export function readCache() {
  return readJson(PATHS.updates);
}

function writeCache(data) {
  fs.mkdirSync(PATHS.state, { recursive: true });
  fs.writeFileSync(PATHS.updates, JSON.stringify(data, null, 2) + '\n');
}

/** Forget cached results (after packages changed) so the next check is fresh. */
export function invalidate() {
  fs.rmSync(PATHS.updates, { force: true });
}

function lockHash() {
  const h = createHash('sha1');
  for (const f of [path.join(PATHS.frontend, 'package-lock.json'), path.join(PATHS.backend, 'uv.lock')]) if (exists(f)) h.update(fs.readFileSync(f));
  h.update(process.versions.node);
  return h.digest('hex');
}

async function fetchText(url, ms = 15000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'abhimanyu-dev-toolkit' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function checkNode() {
  const list = JSON.parse(await fetchText('https://nodejs.org/dist/index.json'));
  const cur = process.versions.node;
  const team = teamNodeMajor();
  const newest = (major, ltsOnly = false) => list.find((e) => majorOf(e.version) === major && (!ltsOnly || e.lts))?.version.slice(1) || null;
  const lts = list.find((e) => e.lts);
  return {
    current: cur,
    sameMajor: newest(majorOf(cur)),
    lts: lts?.version.slice(1) || null,
    ltsName: lts?.lts || null,
    team,
    teamLatest: team ? newest(team, true) || newest(team) : null,
  };
}

async function checkExpo() {
  const pkg = readJson(path.join(PATHS.frontend, 'node_modules', 'expo', 'package.json'));
  if (!pkg) return null;
  const [check, tags] = await Promise.all([
    runAsync('npx', ['expo', 'install', '--check', '--json'], { cwd: PATHS.frontend, timeout: 180000, env: { CI: '1' } }),
    runAsync('npm', ['view', 'expo', 'dist-tags', '--json'], { cwd: PATHS.frontend, timeout: 60000 }),
  ]);
  let mismatched = null;
  const brace = check.stdout.indexOf('{');
  if (brace >= 0) {
    try {
      mismatched = JSON.parse(check.stdout.slice(brace)).dependencies.map((d) => ({ name: d.packageName, current: d.actualVersion, to: d.expectedVersionOrRange }));
    } catch {
      mismatched = null;
    }
  } else if (check.ok) mismatched = [];
  let latest = null;
  try {
    latest = JSON.parse(tags.stdout).latest || null;
  } catch {
    /* offline */
  }
  return { installed: pkg.version, sdk: majorOf(pkg.version), latest, latestSdk: latest ? majorOf(latest) : null, mismatched };
}

async function checkAppPackages() {
  if (!exists(path.join(PATHS.frontend, 'node_modules'))) return null;
  const r = await runAsync('npm', ['outdated', '--json'], { cwd: PATHS.frontend, timeout: 120000 }); // exit 1 = something is outdated
  let list;
  try {
    list = JSON.parse(r.stdout || '{}');
  } catch {
    return null;
  }
  // Expo decides the versions of these; "expo install --check" covers them.
  const bundled = new Set(Object.keys(readJson(path.join(PATHS.frontend, 'node_modules', 'expo', 'bundledNativeModules.json')) || {}));
  const expoOwned = (n) => n === 'expo' || n.startsWith('expo-') || n.startsWith('@expo/') || bundled.has(n) || ['react', 'react-dom', 'react-native'].includes(n);
  const safe = [];
  const majors = [];
  for (const [name, v] of Object.entries(list)) {
    if (!v.current || expoOwned(name) || PINNED.includes(name)) continue;
    if (v.wanted && cmpVer(v.wanted, v.current) > 0) safe.push({ name, current: v.current, to: v.wanted });
    if (v.latest && majorOf(v.latest) > majorOf(v.current)) majors.push({ name, current: v.current, to: v.latest });
  }
  return { safe, majors };
}

async function checkBackend() {
  if (!exists(path.join(PATHS.backend, 'pyproject.toml')) || !which('uv')) return null;
  const [tree, self] = await Promise.all([
    runAsync('uv', ['tree', '--outdated', '--depth', '1'], { cwd: PATHS.backend, timeout: 120000 }),
    runAsync('uv', ['self', 'update', '--dry-run'], { timeout: 60000 }),
  ]);
  const pkgs = [...tree.stdout.matchAll(/(?:──|--)\s+([A-Za-z0-9_.-]+)(?:\[[^\]]*\])?\s+v([\d.]+)[^\n]*\(latest: v([\d.]+)\)/g)].map((m) => ({
    name: m[1],
    current: m[2],
    to: m[3],
  }));
  const m = self.output.match(/Would update uv from v([\d.]+) to v([\d.]+)/);
  return { pkgs, uv: m ? { current: m[1], to: m[2] } : null };
}

// Tools the project uses, by winget id. Node.js is handled separately (it needs care), so it is not here.
const WINGET = {
  'Git.Git': 'Git',
  'GitHub.cli': 'GitHub CLI',
  'astral-sh.uv': 'uv',
  'Microsoft.VisualStudioCode': 'VS Code',
  'Google.AntigravityIDE': 'Antigravity IDE',
  'Google.AntigravityCLI': 'Antigravity CLI',
  'Anysphere.Cursor': 'Cursor',
  'Docker.DockerDesktop': 'Docker Desktop',
  'Microsoft.OpenJDK.17': 'Java 17',
  'Google.AndroidStudio': 'Android Studio',
};
const EDITOR_IDS = ['Microsoft.VisualStudioCode', 'Google.AntigravityIDE', 'Anysphere.Cursor'];

async function checkTools() {
  if (!isWin || !which('winget')) return null;
  const r = await runAsync('winget', ['upgrade', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { timeout: 120000 });
  const out = [];
  for (const line of r.stdout.split(/\r?\n/)) {
    for (const [id, name] of Object.entries(WINGET)) {
      const i = line.indexOf(` ${id} `);
      if (i < 0) continue;
      const [current, to] = line.slice(i + id.length + 2).trim().split(/\s+/);
      if (current && to && /\d/.test(to)) out.push({ id, name, current, to });
    }
  }
  return out;
}

/** Check everything (in parallel) unless the cached result is recent and nothing changed since. */
export async function refresh({ maxAgeHours = 24, quiet = false } = {}) {
  const cache = readCache();
  if (cache && hoursSince(cache.checkedAt) < maxAgeHours && cache.lockHash === lockHash()) return cache;
  const spin = quiet ? null : ui.spinner('Checking for updates (Node.js, Expo, packages, tools)');
  const settle = (p) => p.catch(() => null);
  const [node, expo, app, backend, tools] = await Promise.all([settle(checkNode()), settle(checkExpo()), settle(checkAppPackages()), settle(checkBackend()), settle(checkTools())]);
  const data = { checkedAt: new Date().toISOString(), lockHash: lockHash(), node, expo, app, backend, tools };
  writeCache(data);
  spin?.stop(true, node || expo || tools ? 'Checked for updates' : 'Update check skipped (offline?)');
  return data;
}

// ─── What is available ───────────────────────────────────────────────────────

const arrow = (a, b) => `${a} ${ui.sym.to} ${b}`;
const listNames = (xs, n = 3) => xs.slice(0, n).map((x) => `${x.name} ${arrow(x.current, x.to)}`).join(', ') + (xs.length > n ? `, +${xs.length - n} more` : '');

/** Turn the cache into actions: { safe: [...], big: [...], notes: [...] }. */
export function items(u = readCache()) {
  const safe = [];
  const big = [];
  const notes = [];
  if (!u) return { safe, big, notes };
  const { range } = nodeRange();
  const n = u.node;
  const curNode = process.versions.node;
  if (n) {
    const curMajor = majorOf(curNode);
    if (n.team && n.team > curMajor && n.teamLatest && satisfies(n.teamLatest, range)) {
      safe.push({ key: 'node', short: 'Node.js', label: `${arrow(curNode, n.teamLatest)} (the team's version, see .nvmrc)`, warn: true, last: true, run: () => installNode(n.teamLatest) });
    } else if (n.sameMajor && cmpVer(n.sameMajor, curNode) > 0 && satisfies(n.sameMajor, range)) {
      safe.push({ key: 'node', short: 'Node.js', label: `${arrow(curNode, n.sameMajor)} (same major, bug and security fixes)`, last: true, run: () => installNode(n.sameMajor) });
    }
    const top = Math.max(curMajor, n.team || 0);
    if (n.lts && majorOf(n.lts) > top && satisfies(n.lts, range)) {
      big.push({ key: 'node-major', short: 'Node.js LTS', label: `Node.js ${majorOf(n.lts)} LTS available (the team uses ${n.team || curMajor})`, run: () => guidedNodeMajor(n.lts) });
    }
  }
  const e = u.expo;
  if (e?.mismatched?.length) {
    safe.push({ key: 'expo-fix', short: `Expo SDK ${e.sdk} packages`, label: `${e.mismatched.length} differ from what SDK ${e.sdk} expects: ${listNames(e.mismatched)}`, warn: true, project: true, run: expoFix });
  }
  if (e?.latestSdk && e.latestSdk > e.sdk) {
    big.push({ key: 'expo-sdk', short: 'Expo SDK', label: `SDK ${e.latestSdk} available (the app uses SDK ${e.sdk})`, run: () => guidedExpoSdk(e.latestSdk, e.sdk) });
  }
  if (u.app?.safe?.length) safe.push({ key: 'app', short: 'App packages', label: `${u.app.safe.length} update(s) within their ranges: ${listNames(u.app.safe)}`, project: true, run: () => appUpdate(u.app.safe) });
  if (u.app?.majors?.length) notes.push({ short: 'App majors', label: `new major versions (team decision, try on a branch): ${listNames(u.app.majors)}` });
  if (u.backend?.pkgs?.length) safe.push({ key: 'backend', short: 'Backend packages', label: listNames(u.backend.pkgs), project: true, run: () => backendUpdate(u.backend.pkgs) });
  if (u.backend?.uv) safe.push({ key: 'uv', short: 'uv', label: arrow(u.backend.uv.current, u.backend.uv.to), run: uvSelfUpdate });
  for (const t of u.tools || []) {
    if (t.id === 'astral-sh.uv' && u.backend?.uv) continue;
    const editor = EDITOR_IDS.includes(t.id);
    safe.push({
      key: `tool:${t.id}`,
      short: t.name,
      label: arrow(t.current, t.to),
      hint: editor && process.env.TERM_PROGRAM === 'vscode' ? 'close the editor first, or update it from its Help menu' : '',
      unchecked: editor,
      run: () => wingetUpgrade(t),
    });
  }
  return { safe, big, notes };
}

// ─── Doctor and start ────────────────────────────────────────────────────────

const ago = (iso) => {
  const h = hoursSince(iso);
  return h < 1 ? 'less than an hour ago' : h < 48 ? `${Math.round(h)} hour(s) ago` : `${Math.round(h / 24)} days ago`;
};

export function doctorRows(add) {
  const u = readCache();
  if (!u) return add('Updates', 'Update check', 'info', 'not checked yet (needs internet)');
  const { safe, big, notes } = items(u);
  for (const s of safe) add('Updates', s.short, s.warn ? 'warn' : 'info', s.label);
  for (const b of big) add('Updates', b.short, 'info', `${b.label} (team decision)`);
  for (const x of notes) add('Updates', x.short, 'info', x.label);
  if (!safe.length && !big.length) add('Updates', 'Everything', 'ok', 'up to date');
  add('Updates', 'Last checked', 'info', `${ago(u.checkedAt)}${u.node ? '' : ' (Node.js check failed: offline?)'}`);
}

/** Offer the available updates (doctor and setup). Big ones only through the guided flow. */
export async function offer() {
  const u = readCache();
  const { safe, big } = items(u);
  if (!safe.length && !big.length) return;
  if (!ui.interactive() && !process.env.DEV_ANSWERS) {
    ui.hint(`${safe.length + big.length} update(s) available. Run ${launcher} doctor in a terminal to install them.`);
    return;
  }
  ui.section('Updates');
  if (safe.length) {
    const picks = await ui.multiselect(
      'Install these updates? (same major version or what the Expo SDK expects)',
      safe.map((s) => ({ value: s.key, label: `${s.short}: ${ui.strip(s.label)}`, hint: s.hint, checked: !s.unchecked })),
    );
    const chosen = safe.filter((s) => picks.includes(s.key)).sort((a, b) => Number(!!a.last) - Number(!!b.last));
    if (chosen.some((s) => s.project)) G.snapshot('before-update');
    for (const s of chosen) await s.run();
    if (chosen.some((s) => s.project)) {
      invalidate();
      const changed = G.status().map((f) => f.path);
      if (changed.length) ui.hint(`Changed: ${changed.join(', ')}. Test the app, then upload with ${launcher} finish.`);
    }
  }
  for (const b of big) {
    ui.blank();
    ui.info(`${b.short}: ${b.label}`);
    const go = await ui.select('This is a team decision. What now?', [
      { value: 'later', label: 'Not now' },
      { value: 'guided', label: 'Start the guided upgrade on a new branch', hint: 'checks run; ends in a pull request' },
    ]);
    if (go === 'guided') await b.run();
  }
}

/** "dev start": at most one line a day, and refresh the cache in the background (never slows start). */
export function dailyNotice() {
  const u = readCache();
  const st = loadState();
  if ((!u || hoursSince(u.checkedAt) >= 24) && hoursSince(st.updateCheckStartedAt) >= 1) {
    saveState({ updateCheckStartedAt: new Date().toISOString() });
    spawn(process.execPath, [path.join(ROOT, 'scripts', 'dev', 'index.mjs'), 'hook', 'update-check'], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
  if (!u || hoursSince(st.updateNoticeAt) < 24) return;
  const { safe, big } = items(u);
  const all = [...safe, ...big];
  if (!all.length) return;
  ui.info(`${all.length} update${all.length > 1 ? 's' : ''} available (${all.slice(0, 3).map((x) => x.short).join(', ')}${all.length > 3 ? ', ...' : ''}). See them with ${c.accent(`${launcher} doctor`)}`);
  saveState({ updateNoticeAt: new Date().toISOString() });
}

/** Rebuild app packages after Node.js changed major version (native parts are built per Node version). */
export function nodeMajorChanged() {
  const now = majorOf(process.versions.node);
  const before = loadState().nodeMajor;
  saveState({ nodeMajor: now, pendingNode: undefined });
  return before && before !== now ? { before, now } : null;
}

// ─── Doing the updates ───────────────────────────────────────────────────────

async function checkApp({ exportWeb = false } = {}) {
  const results = [];
  const step = async (title, args, done) => results.push((await task(title, 'npx', args, { cwd: PATHS.frontend, done, env: { CI: '1' } })).ok);
  await step('Type-checking the app', ['tsc', '--noEmit'], 'Type-check passed');
  await step('Linting the app', ['expo', 'lint'], 'Lint passed');
  if (exportWeb) await step('Building the website (expo export)', ['expo', 'export', '--platform', 'web'], 'Web build passed');
  if (results.every(Boolean)) ui.ok('App checks passed');
  else ui.warn('Some app checks failed (details above). Fix them before uploading; dev undo can restore the previous state.');
  return results.every(Boolean);
}

const appPkg = () => readJson(path.join(PATHS.frontend, 'package.json')) || {};

/** Put pinned packages back if an update moved them. */
async function keepPinned(before) {
  const after = appPkg();
  for (const name of PINNED) {
    const was = before.dependencies?.[name] || before.devDependencies?.[name];
    const now = after.dependencies?.[name] || after.devDependencies?.[name];
    if (was && now && was !== now) {
      ui.warn(`${name} moved from ${was} to ${now}; the team pins it (RULES.md). Putting it back.`);
      await task(`Restoring ${name}@${was}`, 'npx', ['expo', 'install', `${name}@${was}`], { cwd: PATHS.frontend, env: { CI: '1' } });
    }
  }
}

async function expoFix() {
  const before = appPkg();
  const r = await task('Matching packages to the Expo SDK (npx expo install --fix)', 'npx', ['expo', 'install', '--fix'], { cwd: PATHS.frontend, env: { CI: '1' }, done: 'Packages match the Expo SDK' });
  if (!r.ok) return explain(r.output, { fallbackTitle: 'expo install --fix failed' });
  await keepPinned(before);
  await checkApp();
}

async function appUpdate(list) {
  const before = appPkg();
  const r = await task(`Updating ${list.length} app package(s)`, 'npx', ['expo', 'install', ...list.map((p) => `${p.name}@${p.to}`)], { cwd: PATHS.frontend, env: { CI: '1' }, done: 'App packages updated' });
  if (!r.ok) return explain(r.output, { fallbackTitle: 'Package update failed' });
  await keepPinned(before);
  await checkApp();
}

async function backendUpdate(list) {
  for (const p of list) {
    const r = await task(`Updating ${p.name} to ${p.to}`, 'uv', ['lock', '--upgrade-package', p.name], { cwd: PATHS.backend, done: `${p.name} updated in uv.lock` });
    if (!r.ok) return explain(r.output, { fallbackTitle: `Could not update ${p.name}` });
  }
  const C = await import('./checks.mjs');
  if (!(await C.installBackend())) return;
  const lint = await task('Checking the backend (ruff)', 'uv', ['run', 'ruff', 'check', '.'], { cwd: PATHS.backend, done: 'ruff passed' });
  const tests = await task('Running the backend tests (pytest)', 'uv', ['run', 'pytest', '-q'], { cwd: PATHS.backend, done: 'Tests passed' });
  if (!lint.ok || !tests.ok) ui.warn('Backend checks failed after the update (details above). dev undo can restore the previous state.');
}

async function uvSelfUpdate() {
  const viaWinget = /winget/i.test(which('uv') || '');
  const r = viaWinget ? await wingetUpgrade({ id: 'astral-sh.uv', name: 'uv' }) : await task('Updating uv', 'uv', ['self', 'update'], { done: 'uv updated' });
  return r;
}

async function wingetUpgrade(t) {
  if (EDITOR_IDS.includes(t.id) && process.env.TERM_PROGRAM === 'vscode') {
    ui.warn(`${t.name} is skipped: dev is running inside an editor terminal, and updating the editor would close it.`);
    ui.hint(`Use the editor's Help > Check for Updates, or run ${launcher} doctor from a normal terminal.`);
    return null;
  }
  ui.hint('Windows may ask for permission (UAC). Click "Yes".');
  return task(`Updating ${t.name}`, 'winget', ['upgrade', '--id', t.id, '-e', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements', '--silent'], {
    done: `${t.name} updated`,
    showTailOnFail: false,
  });
}

// ─── Node.js ─────────────────────────────────────────────────────────────────

/** Pick the version to install when Node.js is missing, too old, or behind the team. */
export async function installNodeFor() {
  const u = await refresh({ maxAgeHours: 6 });
  const { range } = nodeRange();
  const n = u.node;
  const target = n && [n.teamLatest, n.sameMajor, n.lts].find((v) => v && satisfies(v, range) && cmpVer(v, process.versions.node) > 0);
  if (target) return installNode(target);
  if (isWin) return install('node');
  ui.info(`Install a Node.js version that matches ${range}: https://nodejs.org/en/download`);
  return false;
}

/** Install a specific Node.js version the same way the current one was installed. */
export async function installNode(version) {
  const mgr = nodeManager();
  const major = majorOf(version);
  if (mgr === 'nvm-windows' || mgr === 'nvm') {
    const r = await task(`Installing Node.js ${version} with nvm`, 'nvm', ['install', version], { done: `Node.js ${version} installed` });
    if (r.ok) run('nvm', ['use', version], { stdin: 'inherit' });
    return newTerminal(version);
  }
  if (mgr === 'fnm') {
    const r = await task(`Installing Node.js ${version} with fnm`, 'fnm', ['install', version], { done: `Node.js ${version} installed` });
    if (r.ok) run('fnm', ['default', version]);
    return newTerminal(version);
  }
  if (mgr === 'volta') {
    await task(`Installing Node.js ${version} with Volta`, 'volta', ['install', `node@${version}`], { done: `Node.js ${version} installed` });
    return newTerminal(version);
  }
  if (mgr === 'installer') return scheduleInstaller(version);
  ui.info(`Install Node.js ${version}:`);
  if (mgr === 'brew') ui.cmd(`brew install node@${major} && brew link --overwrite node@${major}`);
  else if (mgr === 'scoop') ui.cmd(`scoop install nodejs-lts`);
  else if (isWin) ui.cmd(`winget install --id OpenJS.NodeJS.${major} -e`);
  ui.hint('or download it from https://nodejs.org/en/download, then open a new terminal.');
  return false;
}

function newTerminal(version) {
  ui.info(`Open a NEW terminal so it uses Node.js ${version}, then run ${launcher} start (it rebuilds the app packages if needed).`);
  return true;
}

/** The Windows installer file name nodejs.org publishes for this PC. */
export const installerName = (version) => `node-v${version}-${process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' ? 'x86' : 'x64'}.msi`;

/** PowerShell that waits for dev (pid) to close, then runs the Node.js installer with admin approval. */
export function installerScript(msiFile, version, pid) {
  const q = (s) => s.replace(/'/g, "''");
  return [
    `$msi = '${q(msiFile)}'`,
    "Write-Host 'Waiting for the dev script to close...'",
    `Wait-Process -Id ${pid} -ErrorAction SilentlyContinue`,
    `Write-Host 'Installing Node.js ${version}. Windows asks for permission: click Yes.'`,
    'try {',
    "  $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', ('\"' + $msi + '\"'), '/passive', '/norestart') -Verb RunAs -Wait -PassThru",
    '  if ($p.ExitCode -eq 0 -or $p.ExitCode -eq 3010) {',
    `    Write-Host 'Node.js ${version} is installed.' -ForegroundColor Green`,
    "    Write-Host 'Close this window, open a NEW terminal in the project folder and run: dev start'",
    "  } else { Write-Host ('The installer stopped with code ' + $p.ExitCode + '. Install it by hand from https://nodejs.org') -ForegroundColor Yellow }",
    "} catch { Write-Host 'Cancelled. Nothing was changed. Run dev doctor to try again.' -ForegroundColor Yellow }",
    "Read-Host 'Press Enter to close'",
  ].join('\r\n');
}

/**
 * Official installer from nodejs.org, checksum-verified. It replaces node.exe, which this script is running on,
 * so it starts in its own window right after dev closes.
 */
async function scheduleInstaller(version) {
  const name = installerName(version);
  const base = `https://nodejs.org/dist/v${version}/`;
  const file = path.join(PATHS.downloads, name);
  const spin = ui.spinner(`Downloading Node.js ${version} from nodejs.org`);
  try {
    const sums = await fetchText(base + 'SHASUMS256.txt', 20000);
    const want = sums.split('\n').find((l) => l.trim().endsWith(' ' + name))?.trim().split(/\s+/)[0];
    if (!want) throw new Error('no published checksum');
    const res = await fetch(base + name, { signal: AbortSignal.timeout(600000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (createHash('sha256').update(buf).digest('hex') !== want) throw new Error('checksum did not match, file discarded');
    fs.mkdirSync(PATHS.downloads, { recursive: true });
    fs.writeFileSync(file, buf);
    spin.stop(true, `Downloaded and verified Node.js ${version}`);
  } catch (e) {
    spin.stop(false, `Could not download Node.js ${version}: ${e.message}`);
    ui.hint(`Install it by hand: https://nodejs.org/dist/v${version}/${name}`);
    return false;
  }
  const ps1 = path.join(PATHS.downloads, 'install-node.ps1');
  fs.writeFileSync(ps1, installerScript(file, version, process.pid));
  spawn('cmd.exe', ['/c', 'start', '"Node.js upgrade"', 'powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `"${ps1}"`], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsVerbatimArguments: true,
  }).unref();
  saveState({ pendingNode: version });
  ui.blank();
  ui.box(
    [
      `Node.js ${version} installs in a new window as soon as dev closes.`,
      'Stop any running dev servers first (Ctrl+C in their windows).',
      '',
      `Afterwards open a NEW terminal and run ${c.accent(`${launcher} start`)}:`,
      'it reinstalls the app packages for the new Node.js automatically.',
    ],
    { title: 'Node.js upgrade', tone: 'green' },
  );
  process.exit(0);
}

// ─── Guided big upgrades (team decisions, on a branch) ───────────────────────

async function startBranch(name) {
  if (G.status().length) {
    ui.warn(`You have unsaved changes. Upload or undo them first (${launcher} finish), then run ${launcher} doctor again.`);
    return false;
  }
  const W = await import('./workflow.mjs');
  await W.branchMenu(name);
  return (G.branch() || '').endsWith(name);
}

async function guidedExpoSdk(sdk, from) {
  ui.box(
    [
      `Expo SDK ${sdk} is out; the app uses SDK ${from}. A new SDK also moves React Native and many packages.`,
      'RULES.md makes this a team decision: agree first, then upgrade on a branch and merge it by pull request.',
      '',
      'The guided upgrade:',
      `  1. creates a branch from the latest ${c.accent('main')}`,
      `  2. runs npx expo install expo@^${sdk}.0.0 and npx expo install --fix`,
      '  3. keeps three on ~0.186 (RULES.md)',
      '  4. runs expo-doctor, the type-check, lint and a web build',
      '  5. adds a CHANGELOG line; you test, then dev finish opens the pull request',
      '',
      `Read first: https://expo.dev/changelog`,
    ],
    { title: `Expo SDK ${sdk}`, tone: 'yellow' },
  );
  if (!(await ui.confirm('Has the team agreed, and do you want to start now?', false))) return;
  if (!(await startBranch(`expo-sdk-${sdk}`))) return;
  const before = appPkg();
  G.snapshot('before-expo-sdk-upgrade');
  let r = await task(`Installing Expo SDK ${sdk}`, 'npx', ['expo', 'install', `expo@^${sdk}.0.0`], { cwd: PATHS.frontend, env: { CI: '1' }, done: `expo ${sdk} installed` });
  if (!r.ok) return explain(r.output, { fallbackTitle: `Could not install Expo SDK ${sdk}` });
  r = await task('Updating every package to what the new SDK expects', 'npx', ['expo', 'install', '--fix'], { cwd: PATHS.frontend, env: { CI: '1' }, done: 'Packages updated' });
  if (!r.ok) return explain(r.output, { fallbackTitle: 'expo install --fix failed' });
  await keepPinned(before);
  await task('Running expo-doctor', 'npx', ['--yes', 'expo-doctor'], { cwd: PATHS.frontend, done: 'expo-doctor found no problems' });
  await checkApp({ exportWeb: true });
  const W = await import('./workflow.mjs');
  W.addChangelogEntry('changed', `App upgraded to Expo SDK ${sdk} (from SDK ${from}).`);
  invalidate();
  ui.box(
    [
      'Next:',
      `  1. Test it: ${c.accent(`${launcher} run web`)} and ${c.accent(`${launcher} run phone`)} (update Expo Go on your phone to SDK ${sdk})`,
      '  2. Fix anything the checks above reported',
      `  3. Upload: ${c.accent(`${launcher} finish -m "chore(app): upgrade to Expo SDK ${sdk}"`)} (it offers the pull request)`,
      '',
      'Teammates get the new SDK when the pull request is merged and they run dev start.',
    ],
    { title: 'Expo SDK upgrade prepared', tone: 'green' },
  );
}

async function guidedNodeMajor(version) {
  const major = majorOf(version);
  const team = teamNodeMajor();
  ui.box(
    [
      `Node.js ${major} LTS is available; the team uses Node.js ${team || majorOf(process.versions.node)} (.nvmrc).`,
      'Everyone should move together: it is a team decision (RULES.md).',
      '',
      'The guided upgrade:',
      `  1. creates a branch and sets .nvmrc to ${major} (with a CHANGELOG line)`,
      `  2. installs Node.js ${version} on this PC`,
      `  3. you open a new terminal: ${launcher} start rebuilds the app packages; test the app`,
      `  4. ${launcher} finish opens the pull request; after the merge, dev doctor offers Node.js ${major} to everyone`,
    ],
    { title: `Node.js ${major}`, tone: 'yellow' },
  );
  if (!(await ui.confirm('Has the team agreed, and do you want to start now?', false))) return;
  if (!(await startBranch(`node-${major}`))) return;
  fs.writeFileSync(PATHS.nvmrc, `${major}\n`);
  const W = await import('./workflow.mjs');
  W.addChangelogEntry('changed', `Team Node.js version is now ${major} (.nvmrc).`);
  ui.ok(`.nvmrc set to ${major}`);
  await installNode(version);
}
