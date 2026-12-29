// Downloads each project, runs its own test suite, and saves the real counts to profile/data/tests.json.
// If a suite can't run at all, the last good result (with its commit) stays in place.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cfg = JSON.parse(readFileSync(new URL('./config.json', import.meta.url)));
const file = new URL('./data/tests.json', import.meta.url);
const saved = existsSync(file) ? JSON.parse(readFileSync(file)) : { results: {} };
const work = mkdtempSync(join(tmpdir(), 'suites-'));
let fresh = 0;

for (const p of cfg.projects) {
  const dir = join(work, p.repo), report = join(work, `${p.repo}.xml`);
  try {
    execFileSync('git', ['clone', '-q', '--depth', '1', `https://github.com/${cfg.username}/${p.repo}.git`, dir], { timeout: 180_000 });
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().slice(0, 7);
    // A failing test makes the command exit with an error, so judge by the report and not by the exit code.
    try {
      execFileSync('bash', ['-ec', p.run], { cwd: join(dir, p.dir ?? '.'), env: { ...process.env, REPORT: report }, timeout: 900_000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
    } catch (e) { console.log(`${p.repo}: ${String(e.stderr ?? e.message).trim().split('\n').slice(-2).join(' | ').slice(0, 300)}`); }
    const xml = readFileSync(report, 'utf8');
    let passed = 0, ran = 0;
    for (const [, attrs, body = ''] of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
      if (/<skipped\b/.test(body)) continue;
      ran++;
      if (!/<(failure|error)\b/.test(body) && !/\bfailure=/.test(attrs)) passed++;
    }
    if (!ran) throw new Error('the report has no tests');
    saved.results[p.repo] = { passed, ran, commit };
    fresh++;
    console.log(`${p.repo}: ${passed} of ${ran} passed at ${commit}`);
  } catch (e) {
    console.log(`${p.repo}: no new result (${e.message.split('\n')[0]}), keeping the last one`);
  }
}
if (fresh === cfg.projects.length) saved.date = new Date().toISOString().slice(0, 10);
writeFileSync(file, JSON.stringify(saved, null, 2) + '\n');
console.log(`${fresh} of ${cfg.projects.length} suites ran`);
