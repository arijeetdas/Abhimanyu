// "dev setup": one guided pass that installs and configures everything for this PC.
import * as C from './checks.mjs';
import { loadState, needsPython, PATHS, REPO, ROLES, saveState, VERSION } from './config.mjs';
import * as E from './editors.mjs';
import * as G from './git.mjs';
import * as P from './paths.mjs';
import { isWin, run, which } from './sh.mjs';
import { install } from './tools.mjs';
import * as ui from './ui.mjs';
import * as U from './updates.mjs';

const EXTRAS = [
  { value: 'editors', label: 'Code editors + recommended extensions', hint: 'VS Code, Antigravity IDE and/or Cursor' },
  { value: 'gh', label: 'GitHub CLI', hint: 'sign in to GitHub and open pull requests from the terminal' },
  { value: 'agy', label: 'Antigravity CLI (agy)', hint: "Google's coding agent in the terminal (optional)" },
  { value: 'android', label: 'Android emulator tools', hint: 'Android Studio + JDK 17 (~10 GB, optional: phones can use Expo Go)' },
  { value: 'docker', label: 'Docker Desktop', hint: 'run Postgres/Redis/Neo4j locally (optional)' },
];

export async function setup() {
  ui.banner(`Setup ${ui.sym.dot} v${VERSION}`);
  ui.box(
    [
      'This prepares this PC for the Abhimanyu project:',
      `${ui.c.accent(ui.sym.bullet)} checks Git and Node.js, links the folder to GitHub`,
      `${ui.c.accent(ui.sym.bullet)} installs the app (website + mobile) and/or backend toolchain`,
      `${ui.c.accent(ui.sym.bullet)} applies safe team Git settings and a secret-blocking commit hook`,
      '',
      ui.c.gray('Nothing is deleted. You are asked before anything is installed. Safe to re-run anytime.'),
    ],
    { title: 'Welcome' },
  );

  const state = loadState();
  const TOTAL = 8;

  // 1 ─ Roles
  ui.step(1, TOTAL, 'What will you work on?');
  const roles = await ui.multiselect(
    'Pick your areas',
    ROLES.map((r) => ({ ...r, checked: (state.roles || ['frontend']).includes(r.value) })),
    { min: 1 },
  );
  saveState({ roles });

  // 2 ─ Core tools
  ui.step(2, TOTAL, 'Core tools');
  const { range, from } = U.nodeRange();
  if (!U.satisfies(process.versions.node, range)) {
    ui.warn(`Node.js ${process.versions.node} is not supported: ${from} needs ${range}.`);
    if (await ui.confirm('Install a supported Node.js version now?', true)) await U.installNodeFor();
    ui.info('Close this terminal, open a new one, and run dev setup again.');
    return;
  }
  ui.ok(`Node.js ${process.versions.node}`);
  ui.ok(`Git ${run('git', ['--version'], { quiet: true }).stdout.replace(/[^\d.]+/g, ' ').trim().split(' ')[0]}`);

  // 3 ─ Identity
  ui.step(3, TOTAL, 'Your Git identity');
  const id = G.identity();
  if (id.name && id.email) {
    ui.ok(`${id.name} <${id.email}>`);
    if (ui.interactive() && !(await ui.confirm('Is this the account you use on GitHub?', true))) await C.setIdentity();
  } else await C.setIdentity();

  // 4 ─ Repo
  ui.step(4, TOTAL, 'GitHub repository');
  if (!(await C.connectRepo())) {
    ui.fail('Setup cannot continue without the repository. See: dev help start');
    return;
  }
  ui.ok(`Linked to ${REPO.web}`);
  C.applyGitConfig();
  ui.hint('Checking that GitHub lets you in (a sign-in window may open)...');
  const ls = G.git(['ls-remote', '--heads', 'origin'], { timeout: 120000, stdin: 'inherit' });
  if (ls.ok) ui.ok('GitHub access works');
  else {
    const { explain } = await import('./diagnose.mjs');
    explain(ls.output, { fallbackTitle: 'Could not reach the GitHub repo' });
  }

  // 5 ─ App
  ui.step(5, TOTAL, 'App: website + Android/iOS (Expo)');
  const wantApp = roles.includes('frontend') || (await ui.confirm('Also install the app so you can run it locally?', true));
  if (wantApp) {
    const st = C.frontendDeps();
    if (st === 'ok') ui.ok('App dependencies already installed');
    else await C.installFrontend();
    C.syncEnvFile(PATHS.frontend, '.env.local');
    ui.hint('Firebase keys go in frontend/.env.local (empty = demo mode). See: dev help firebase');
    ui.hint('To test on your phone: install "Expo Go" from the Play Store / App Store.');
  } else ui.info('Skipped. Run dev setup again anytime to add it.');

  // 6 ─ Backend
  ui.step(6, TOTAL, 'Backend: Python 3.12 + FastAPI');
  if (needsPython(roles)) {
    if (await C.installBackend()) C.syncEnvFile(PATHS.backend);
  } else ui.info('Skipped (frontend only). Choose a backend/AI/data/ML area to add it.');

  // 7 ─ Extras
  ui.step(7, TOTAL, 'Optional extras');
  const picks = await ui.multiselect(
    'Install or set up any of these?',
    EXTRAS.map((e) => ({ ...e, checked: e.value === 'editors' })),
  );
  for (const p of picks) {
    if (p === 'editors') await E.setupEditors();
    if (p === 'agy' && !which('agy')) await install('agy');
    if (p === 'gh') {
      if (!which('gh')) await install('gh');
      if (which('gh') && !run('gh', ['auth', 'status'], { quiet: true }).ok) {
        ui.info('Sign in to GitHub (a browser window opens):');
        run('gh', ['auth', 'login', '--web', '--git-protocol', 'https'], { stdin: 'inherit' });
        run('gh', ['auth', 'setup-git'], { quiet: true });
      }
    }
    if (p === 'android' && (await P.ensureSpace(12, 'Android Studio and an emulator'))) {
      if (!P.jdkHome()) await install('jdk');
      await install('androidStudio');
      ui.hint('Open Android Studio once > More Actions > Virtual Device Manager > create a Pixel device.');
    }
    if (p === 'docker' && (await P.ensureSpace(5, 'Docker Desktop'))) await install('docker');
  }

  // 8 ─ PATH and updates
  ui.step(8, TOTAL, 'PATH and updates');
  if (isWin) {
    const st = P.stored();
    const s = P.scan(st);
    if (s.missing.length || s.env.length) {
      for (const m of s.missing) ui.warn(`${m.label} is installed but not on PATH (${m.dir})`);
      for (const e of s.env) ui.warn(`${e.name} is not set (${e.why})`);
      if (await ui.confirm('Fix this in your user PATH? (your current PATH is backed up first)', true)) await P.fixAll();
    } else if (st) ui.ok('Every installed tool can be found on PATH');
    if (st && st.longPaths !== 1) {
      ui.warn('Windows long paths are off; deep node_modules folders can fail to install.');
      if (await ui.confirm('Turn them on? (asks for administrator permission)', true)) await P.enableLongPaths();
    }
  }
  if (await ui.confirm('Let me type "dev" from any terminal (adds this folder to your PATH)?', isWin)) await P.addProjectToPath();
  await U.refresh({ maxAgeHours: 6 });
  await U.offer();

  saveState({ setupDone: true, setupVersion: VERSION, setupAt: new Date().toISOString() });

  ui.section('Final check');
  const results = C.collect();
  C.printChecks(results);
  const problems = results.filter((r) => r.status === 'fail');
  ui.blank();
  ui.box(
    problems.length
      ? [ui.c.bold('Almost there.'), `Fix the ${problems.length} problem(s) above with ${ui.c.accent('dev doctor')}.`]
      : [
          ui.c.bold('You are all set!'),
          '',
          `Every time you sit down to work:   ${ui.c.accent(isWin ? '.\\dev start' : './dev start')}`,
          `When you are done:                 ${ui.c.accent(isWin ? '.\\dev finish' : './dev finish')}`,
          `Stuck or curious:                  ${ui.c.accent('dev help')}`,
        ],
    { title: problems.length ? 'Setup finished with problems' : 'Setup complete', tone: problems.length ? 'yellow' : 'green' },
  );
}
