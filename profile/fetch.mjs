// Refreshes profile/data/github.json: language sizes, latest CI result per project, npm version.
// If anything fails, the last good data stays in place. Nothing is ever made up.
import { readFile, writeFile } from 'node:fs/promises';

const cfg = JSON.parse(await readFile(new URL('./config.json', import.meta.url)));
const file = new URL('./data/github.json', import.meta.url);
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('No GITHUB_TOKEN set, keeping the saved data.');
  process.exit(0);
}
const old = JSON.parse(await readFile(file));
const headers = { authorization: `Bearer ${token}`, 'user-agent': 'profile-cards', accept: 'application/vnd.github+json' };

async function attempt(label, fn, fallback) {
  try { return await fn(); } catch (e) { console.warn(`${label}: ${e.message}, keeping the saved value`); return fallback; }
}
async function json(url, init) {
  const r = await fetch(url, { headers, ...init });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Markup, styles and build files are left out: they say little about what I write.
const code = new Set(['Python', 'TypeScript', 'JavaScript', 'Dart', 'PHP', 'C++', 'C', 'Java', 'Go', 'Rust', 'Kotlin', 'Swift']);
const languages = await attempt('languages', async () => {
  const sum = {};
  let after = null;
  do {
    const query = `query($login:String!,$after:String){user(login:$login){repositories(first:100,after:$after,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){pageInfo{hasNextPage endCursor}nodes{languages(first:20){edges{size node{name}}}}}}}`;
    const res = await json('https://api.github.com/graphql', { method: 'POST', body: JSON.stringify({ query, variables: { login: cfg.username, after } }) });
    if (res.errors) throw new Error(res.errors[0].message);
    const page = res.data.user.repositories;
    for (const repo of page.nodes) for (const e of repo.languages.edges) if (code.has(e.node.name)) sum[e.node.name] = (sum[e.node.name] ?? 0) + e.size;
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  if (!Object.keys(sum).length) throw new Error('no languages returned');
  return Object.fromEntries(Object.entries(sum).sort((a, b) => b[1] - a[1]));
}, old.languages);

const ci = {}, npm = {};
for (const p of cfg.projects) {
  const state = await attempt(`ci ${p.repo}`, async () => {
    const res = await json(`https://api.github.com/repos/${cfg.username}/${p.repo}/actions/workflows/ci.yml/runs?status=completed&event=push&per_page=1`);
    return res.workflow_runs[0]?.conclusion;
  }, old.ci[p.repo]);
  if (state) ci[p.repo] = state;
  if (p.npm) {
    const v = await attempt(`npm ${p.npm}`, async () => (await json(`https://registry.npmjs.org/${p.npm.replace('/', '%2f')}`, { headers: {} }))['dist-tags'].latest, old.npm[p.npm]);
    if (v) npm[p.npm] = v;
  }
}
await writeFile(file, JSON.stringify({ languages, ci, npm }, null, 2) + '\n');
console.log('Saved', { languages: Object.keys(languages).length, ci, npm });
