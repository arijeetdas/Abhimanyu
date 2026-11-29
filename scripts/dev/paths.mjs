// PATH, environment variables and system checks (Windows-first; macOS/Linux keep printing instructions).
// Rules: only the USER PATH is changed (never the system one), the old value is backed up first,
// nothing is ever removed, and every change is shown and confirmed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PATHS, ROOT } from './config.mjs';
import { isWin, refreshPath, run } from './sh.mjs';
import { locate } from './tools.mjs';
import * as ui from './ui.mjs';

const exists = (p) => !!p && fs.existsSync(p);
const expand = (p) => p.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
const norm = (p) => path.resolve(expand(p)).replace(/[\\/]+$/, '').toLowerCase();
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');

// ─── What Windows has stored (not just this terminal's PATH) ─────────────────

const READ_PS = [
  "$k = Get-Item 'HKCU:\\Environment'",
  '$fs = Get-ItemProperty \'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem\' -ErrorAction SilentlyContinue',
  '[ordered]@{',
  "  userRaw = $k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')",
  "  machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')",
  "  androidHome = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User') + [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine')",
  "  javaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User') + [Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine')",
  '  longPaths = $fs.LongPathsEnabled',
  '} | ConvertTo-Json -Compress',
].join('\n');

/** { userRaw, user[], machine[], androidHome, javaHome, longPaths } or null when it cannot be read. */
export function stored() {
  if (!isWin) return null;
  const r = run('powershell', ['-NoProfile', '-Command', READ_PS], { quiet: true, timeout: 30000 });
  try {
    const j = JSON.parse(r.stdout.trim());
    const split = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean);
    return { ...j, user: split(j.userRaw), machine: split(j.machine) };
  } catch {
    return null;
  }
}

// ─── Where tools usually live ────────────────────────────────────────────────

export function androidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    isWin ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk') : null,
    isWin ? 'C:\\Android\\Sdk' : null,
    process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Android', 'sdk') : path.join(os.homedir(), 'Android', 'Sdk'),
  ].filter(Boolean);
  return candidates.find((p) => exists(path.join(p, 'platform-tools')));
}

/** A JDK 17 folder (JAVA_HOME, Microsoft/Adoptium installs, or the one bundled with Android Studio). */
export function jdkHome() {
  if (exists(path.join(process.env.JAVA_HOME || '', 'bin', isWin ? 'java.exe' : 'java'))) return process.env.JAVA_HOME;
  if (!isWin) return null;
  const roots = ['C:\\Program Files\\Microsoft', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java'];
  for (const r of roots) {
    if (!exists(r)) continue;
    const hit = fs
      .readdirSync(r)
      .filter((d) => /^jdk-?17/i.test(d))
      .sort()
      .reverse()
      .map((d) => path.join(r, d))
      .find((d) => exists(path.join(d, 'bin', 'java.exe')));
    if (hit) return hit;
  }
  const jbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  return exists(path.join(jbr, 'bin', 'java.exe')) ? jbr : null;
}

function known() {
  const home = os.homedir();
  const sdk = androidSdk();
  const jdk = jdkHome();
  const list = [
    { label: 'Git', file: 'git.exe', dirs: ['C:\\Program Files\\Git\\cmd'] },
    { label: 'Node.js', file: 'node.exe', dirs: ['C:\\Program Files\\nodejs'] },
    { label: 'npm global commands', file: null, dirs: [path.join(process.env.APPDATA || '', 'npm')] },
    { label: 'uv', file: 'uv.exe', dirs: [path.join(home, '.local', 'bin'), path.join(home, '.cargo', 'bin')] },
    { label: 'GitHub CLI', file: 'gh.exe', dirs: ['C:\\Program Files\\GitHub CLI'] },
    { label: 'Docker', file: 'docker.exe', dirs: ['C:\\Program Files\\Docker\\Docker\\resources\\bin'] },
    ...(sdk
      ? [
          { label: 'Android adb', file: 'adb.exe', dirs: [path.join(sdk, 'platform-tools')] },
          { label: 'Android emulator', file: 'emulator.exe', dirs: [path.join(sdk, 'emulator')] },
        ]
      : []),
    ...(jdk ? [{ label: 'Java 17', file: 'java.exe', dirs: [path.join(jdk, 'bin')] }] : []),
  ];
  for (const [label, key] of [['VS Code', 'code'], ['Antigravity IDE', 'antigravity'], ['Cursor', 'cursor']]) {
    const f = locate(key);
    if (f && !f.onPath) list.push({ label, file: path.basename(f.cmd), dirs: [f.dir] });
  }
  return list;
}

/**
 * Scan for problems. Returns
 * { missing: [{label, dir}], env: [{name, value, why}], dead: [entry], nodes: [path], userLength }.
 */
export function scan(st = stored()) {
  const res = { missing: [], env: [], dead: [], nodes: [], userLength: 0, readable: !!st };
  if (!isWin || !st) return res;
  const all = [...st.user, ...st.machine];
  const onPath = new Set(all.map(norm));
  const anyHas = (file) => all.some((d) => exists(path.join(expand(d), file)));
  for (const k of known()) {
    const dir = k.dirs.find((d) => (k.file ? exists(path.join(d, k.file)) : exists(d)));
    if (!dir || onPath.has(norm(dir))) continue;
    if (k.file && anyHas(k.file)) continue; // another copy is already on PATH
    res.missing.push({ label: k.label, dir });
  }
  const sdk = androidSdk();
  if (sdk && !st.androidHome && !process.env.ANDROID_HOME) res.env.push({ name: 'ANDROID_HOME', value: sdk, why: 'Expo finds the Android SDK with it' });
  const jdk = jdkHome();
  if (jdk && !st.javaHome && !process.env.JAVA_HOME) res.env.push({ name: 'JAVA_HOME', value: jdk, why: 'Android builds find Java with it' });
  res.dead = st.user.filter((d) => !/%/.test(d) && !exists(expand(d)));
  const w = run('where', ['node'], { quiet: true });
  res.nodes = [...new Set(w.stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => /node(\.exe)?$/i.test(l)).map((l) => path.dirname(l)))];
  res.userLength = st.userRaw.length;
  return res;
}

export function projectOnPath(st = stored()) {
  if (!isWin || !st) return false;
  return [...st.user, ...st.machine].map(norm).includes(norm(ROOT));
}

// ─── Changes (user scope only, backed up first) ──────────────────────────────

function backup(st) {
  fs.mkdirSync(PATHS.backups, { recursive: true });
  const file = path.join(PATHS.backups, `user-path-${stamp()}.txt`);
  fs.writeFileSync(file, `# Your user PATH before dev changed it. To restore: Windows search > "Edit environment variables for your account" > Path.\n${st.userRaw}\n`);
  return file;
}

const WRITE_PS = [
  "$k = 'HKCU:\\Environment'",
  "$cur = (Get-Item $k).GetValue('Path', '', 'DoNotExpandEnvironmentNames')",
  "$parts = @($cur -split ';' | Where-Object { $_ })",
  "foreach ($a in ($env:DEV_PATH_ADD -split ';' | Where-Object { $_ })) {",
  "  $hit = $parts | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\\') -ieq $a.TrimEnd('\\') }",
  '  if (-not $hit) { $parts += $a }',
  '}',
  "Set-ItemProperty -Path $k -Name Path -Value ($parts -join ';') -Type ExpandString",
  // Setting and clearing a variable through .NET broadcasts the change, so new terminals see it.
  "[Environment]::SetEnvironmentVariable('DEV_PATH_REFRESH', '1', 'User')",
  "[Environment]::SetEnvironmentVariable('DEV_PATH_REFRESH', $null, 'User')",
  "'ok'",
].join('\n');

/** Append folders to the user PATH. Returns true on success. */
export function addToUserPath(dirs) {
  if (!isWin || !dirs.length) return false;
  const st = stored();
  if (!st) return false;
  const file = backup(st);
  const r = run('powershell', ['-NoProfile', '-Command', WRITE_PS], { env: { DEV_PATH_ADD: dirs.join(';') } });
  if (!r.ok || !/ok/.test(r.stdout)) {
    ui.warn('Could not update your PATH. Nothing was changed.');
    return false;
  }
  refreshPath();
  ui.ok(`Added to your PATH: ${dirs.join(', ')}`);
  ui.hint(`Previous PATH saved to ${path.relative(ROOT, file)}. Open a NEW terminal to use it everywhere.`);
  return true;
}

export function setUserEnv(name, value) {
  const r = run('powershell', ['-NoProfile', '-Command', "[Environment]::SetEnvironmentVariable($env:DEV_ENV_NAME, $env:DEV_ENV_VALUE, 'User'); 'ok'"], {
    env: { DEV_ENV_NAME: name, DEV_ENV_VALUE: value },
  });
  if (r.ok) {
    process.env[name] = value;
    ui.ok(`${name} = ${value}`);
  } else ui.warn(`Could not set ${name}.`);
  return r.ok;
}

/** Doctor fix: add every missing folder and variable in one go. */
export async function fixAll() {
  const s = scan();
  if (s.missing.length) addToUserPath(s.missing.map((m) => m.dir));
  for (const e of s.env) setUserEnv(e.name, e.value);
  return true;
}

/** Setup: let people type "dev" anywhere (Windows adds the folder; macOS/Linux print an alias). */
export async function addProjectToPath() {
  if (isWin) {
    if (projectOnPath()) return ui.ok(`"dev" already works from any new terminal ${ui.c.gray('(type dev instead of .\\dev)')}`);
    if (addToUserPath([ROOT])) ui.ok(`"dev" works from any new terminal ${ui.c.gray('(you can type dev instead of .\\dev)')}`);
    else ui.warn('You can always run .\\dev from the project folder.');
  } else {
    const rc = process.env.SHELL?.includes('zsh') ? '~/.zshrc' : '~/.bashrc';
    ui.info('To type "dev" from anywhere, add this line to ' + rc + ':');
    ui.cmd(`alias dev="${ROOT}/dev"`);
  }
}

// ─── System: long paths and disk space ───────────────────────────────────────

/** Free space in GB on the drive that holds the project (null if unknown). */
export function freeGb(dir = ROOT) {
  try {
    const s = fs.statfsSync(dir);
    return (s.bavail * s.bsize) / 1024 ** 3;
  } catch {
    return null;
  }
}

/** Before a big install: warn when the drive is nearly full. Returns false if the person cancels. */
export async function ensureSpace(gb, what) {
  const free = freeGb();
  if (free === null || free >= gb) return true;
  ui.warn(`${what} needs about ${gb} GB, but only ${free.toFixed(1)} GB is free on this drive.`);
  ui.hint('Free some space (empty the Recycle Bin, Settings > System > Storage > Cleanup recommendations).');
  return ui.confirm('Try anyway?', false);
}

/** Turn on Windows long paths (needs administrator approval; deep node_modules folders need it). */
export async function enableLongPaths() {
  ui.hint('Windows will ask for administrator permission (UAC). Click "Yes".');
  const cmd =
    "Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile','-Command','New-ItemProperty -Path HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force'";
  const r = run('powershell', ['-NoProfile', '-Command', cmd], { stdin: 'inherit', timeout: 180000 });
  const on = stored()?.longPaths === 1;
  if (on) ui.ok('Windows long paths enabled');
  else ui.warn(r.ok ? 'Long paths are still off (the permission prompt may have been declined).' : 'Could not start the permission prompt.');
  return on;
}

/** Doctor rows for the "PATH & system" group. */
export function doctorRows(add) {
  const free = freeGb();
  if (free !== null) {
    add('PATH & system', 'Free disk space', free < 3 ? 'warn' : 'ok', `${free.toFixed(1)} GB on this drive${free < 3 ? ' (app packages need ~2 GB, Android ~10 GB)' : ''}`);
  }
  if (!isWin) return;
  const st = stored();
  if (!st) return add('PATH & system', 'PATH', 'info', 'could not read your PATH settings');
  if (st.longPaths !== 1) add('PATH & system', 'Long paths', 'warn', 'off (deep node_modules folders can fail to install)', { fix: { label: 'Enable Windows long paths (asks for admin)', run: enableLongPaths } });
  else add('PATH & system', 'Long paths', 'ok', 'enabled');
  const s = scan(st);
  const items = [...s.missing.map((m) => m.label), ...s.env.map((e) => e.name)];
  add('PATH & system', 'PATH', items.length ? 'warn' : 'ok', items.length ? `installed but not on PATH: ${items.join(', ')}` : 'every installed tool can be found', {
    fix: items.length ? { label: 'Add them to your user PATH (backup first)', run: fixAll } : undefined,
  });
  if (s.nodes.length > 1) add('PATH & system', 'Node.js installs', 'warn', `${s.nodes.length} found; the first wins: ${s.nodes[0]}`, { manual: `Uninstall the ones you do not use: ${s.nodes.slice(1).join(', ')}` });
  if (s.dead.length) add('PATH & system', 'Old PATH entries', 'info', `${s.dead.length} point to folders that no longer exist (harmless): ${s.dead.slice(0, 3).join(', ')}${s.dead.length > 3 ? ', ...' : ''}`);
  add('PATH & system', '"dev" from anywhere', projectOnPath(st) ? 'ok' : 'info', projectOnPath(st) ? 'this folder is on PATH' : 'not set up (dev setup offers it)');
}
