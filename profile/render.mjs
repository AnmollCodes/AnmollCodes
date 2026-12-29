// Draws every card (light and dark, desktop and mobile) into profile/cards and writes README.md.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const here = (p) => new URL(p, import.meta.url);
const cfg = JSON.parse(await readFile(here('./config.json')));
const data = JSON.parse(await readFile(here('./data/github.json')));
// Test counts come only from the last real run (profile/run-tests.mjs).
const suite = JSON.parse(await readFile(here('./data/tests.json')));
for (const p of cfg.projects) {
  const { passed: tests, ran, commit } = suite.results[p.repo];
  Object.assign(p, { tests, commit, ran: ran === tests ? undefined : ran });
}
cfg.checkedOn = new Date(suite.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const require = createRequire(import.meta.url);
const fontFile = (w) => readFile(require.resolve(`@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`));
const fonts = { 500: await fontFile(500), 800: await fontFile(800) };

// Jaipur blue pottery: cobalt on white glaze, with turquoise kept only for tests that passed.
const themes = {
  light: { card: '#F6F9FD', line: '#D3DEEE', text: '#0B1A33', soft: '#4F6284', tile: '#E9F0F9', ramp: ['#E2EAF5', '#BDD1F1', '#86ABE8', '#2D66CC', '#143C8C'], hot: '#1D56BE', pass: '#0C8C83', slot: '#E2EAF5', bad: '#B23A48' },
  dark: { card: '#0B1322', line: '#1D2C47', text: '#EEF3FB', soft: '#93A7C7', tile: '#121E34', ramp: ['#14213A', '#1A3A73', '#2257B4', '#3B7DE8', '#94BFFF'], hot: '#7DB0FF', pass: '#35C7B8', slot: '#14213A', bad: '#FF8E97' },
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (x) => +x.toFixed(2);
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const shade = (ramp, t) => { const p = Math.max(0, Math.min(1, t)) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(p)); return mix(ramp[i], ramp[i + 1], p - i); };
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 7);
const CW = 0.6; // JetBrains Mono: every letter is 0.6em wide
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// One card. draw() gets helpers and returns the SVG body.
async function card(w, h, t, label, draw) {
  const used = { 500: new Set(), 800: new Set() };
  const text = (x, y, size, str, { fill = t.text, bold = false, anchor = 'start' } = {}) => {
    for (const c of str) used[bold ? 800 : 500].add(c);
    return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}"${bold ? ' style="font-weight:800"' : ''}${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(str)}</text>`;
  };
  const sq = (x, y, s, fill, r = s * 0.16) => `<rect x="${n(x)}" y="${n(y)}" width="${n(s)}" height="${n(s)}" rx="${n(r)}" fill="${fill}"/>`;
  const at = (cls, sec, inner) => `<g class="${cls}" style="animation-delay:${n(sec)}s">${inner}</g>`;
  const body = draw({ text, sq, at });
  const faces = await Promise.all([500, 800].filter((k) => used[k].size).map(async (k) => {
    const buf = await subsetFont(fonts[k], [...used[k]].sort().join(''), { targetFormat: 'woff2' });
    return `@font-face{font-family:J;font-weight:${k};src:url(data:font/woff2;base64,${buf.toString('base64')}) format("woff2")}`;
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><style>${faces.join('')}
text{font-family:J,ui-monospace,monospace;font-weight:500;white-space:pre}
.in{animation:in .5s cubic-bezier(.2,.8,.3,1) both}
.pop{transform-box:fill-box;transform-origin:center;animation:pop 14s linear infinite both}
.wave{animation:wave 9s ease-in-out infinite}
.live{animation:live 2.4s ease-in-out infinite}
@keyframes in{from{opacity:0}to{opacity:1}}
@keyframes pop{0%{opacity:0;transform:scale(.4)}2.5%{opacity:1;transform:scale(1.12)}4%,96%{opacity:1;transform:none}100%{opacity:0;transform:scale(.4)}}
@keyframes wave{0%,9%,100%{opacity:1}4%{opacity:.45}}
@keyframes live{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="16" fill="${t.card}" stroke="${t.line}" stroke-width="2"/>${body}</svg>`;
}

function wrap(str, max) {
  const out = [''];
  for (const word of str.split(' ')) {
    const last = out[out.length - 1];
    if (last && (last + ' ' + word).length > max) out.push(word); else out[out.length - 1] = last ? last + ' ' + word : word;
  }
  return out;
}

// ---------- portrait: 48 x 48 squares, 7 shades ----------
const G = 48;
const { data: px } = await sharp(await sharp(await readFile(here('./avatar.png'))).resize(192, 192).sharpen({ sigma: 2.5, m1: 1.2, m2: 2 }).png().toBuffer()).resize(G, G, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const lum = [];
for (let i = 0; i < G * G; i++) lum.push(px[i * 4 + 3] < 110 ? null : (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255);
const seen = lum.filter((v) => v !== null).sort((a, b) => a - b);
const lo = seen[Math.floor(seen.length * 0.03)], hi = seen[Math.floor(seen.length * 0.95)];
const level = lum.map((v) => (v === null ? null : Math.round(Math.pow(Math.max(0, Math.min(1, (v - lo) / (hi - lo))), 1.05) * 6)));
// Many same-coloured squares as one path keeps the files small.
const cells = (list, s, fill) => (list.length ? `<path fill="${fill}" d="${list.map(([x, y]) => `M${n(x)} ${n(y)}h${n(s)}v${n(s)}h-${n(s)}z`).join('')}"/>` : '');
function portrait(k, t, dark, x0, y0, size) {
  const step = size / G, s = step * 0.84, bands = 24;
  const waves = Array.from({ length: bands }, () => Array.from({ length: 7 }, () => [])), empty = [];
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const v = level[y * G + x], at = [x0 + x * step, y0 + y * step];
    empty.push(at);
    if (v !== null) waves[Math.floor(((x + y) * bands) / (2 * G))][v].push(at);
  }
  const tone = (v) => shade(t.ramp, dark ? 0.2 + (v / 6) * 0.8 : 0.12 + (1 - v / 6) * 0.88);
  return `<g opacity=".5">${cells(empty, s, t.slot)}</g>` + waves.map((w, i) => k.at('in', i * 0.04, k.at('wave', 3 + i * 0.06, w.map((list, v) => cells(list, s, tone(v))).join('')))).join('');
}

// ---------- name in 5 x 7 pixels ----------
const glyphs = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000', G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '111 010 010 010 010 010 111', J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001', S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
};
function pixelName(k, t, x0, y0, width) {
  const cols = []; // each column is 7 booleans
  [...cfg.headerName].forEach((ch, i) => {
    const rows = glyphs[ch].split(' ');
    if (i) cols.push(Array(7).fill(false));
    for (let c = 0; c < rows[0].length; c++) cols.push(rows.map((r) => r[c] === '1'));
  });
  const pad = Array(7).fill(false), all = [pad, ...cols, pad], step = width / all.length, s = step * 0.86;
  let base = '', out = '';
  seed = 7;
  all.forEach((col, x) => {
    let lit = '', noise = '';
    for (let y = -1; y < 8; y++) {
      const X = x0 + x * step, Y = y0 + (y + 1) * step;
      base += k.sq(X, Y, s, t.slot);
      if (col[y]) lit += k.sq(X, Y, s, t.ramp[3]);
      else if (rand() > 0.86) noise += k.sq(X, Y, s, mix(t.slot, t.ramp[1], 0.55));
    }
    out += noise + (lit ? k.at('in', 0.5 + x * 0.045, k.at('wave', 4.4 + x * 0.05, lit)) : '');
  });
  return { svg: base + out, height: step * 9 };
}

const headerAlt = `${cfg.fullName}. ${cfg.role}. ${cfg.line} ${cfg.place}, ${cfg.status}.`;
const header = (t, dark, m) => m
  ? card(640, 690, t, headerAlt, (k) => {
      const name = pixelName(k, t, 40, 340, 560);
      return portrait(k, t, dark, 176, 30, 288) + name.svg
        + k.text(40, 558, 25, cfg.role, { bold: true })
        + wrap(cfg.line, 42).map((l, i) => k.text(40, 594 + i * 28, 21, l)).join('')
        + k.text(40, 660, 20, `${cfg.place}, ${cfg.status.split(',')[0]}`, { fill: t.soft });
    })
  : card(1280, 420, t, headerAlt, (k) => {
      const name = pixelName(k, t, 474, 32, 760), y = 32 + name.height;
      return portrait(k, t, dark, 42, 30, 360) + name.svg
        + k.text(474, y + 48, 27, cfg.role, { bold: true })
        + k.text(474, y + 82, 19, cfg.line)
        + k.sq(474, y + 101, 12, t.ramp[3]) + k.text(496, y + 113, 18, `${cfg.place}, ${cfg.status}`, { fill: t.soft });
    });

const total = cfg.projects.reduce((a, p) => a + p.tests, 0).toLocaleString('en-US');
const headingAlt = `Projects. Each green square is one passing test, ${total} in total. GitHub Actions ran them on ${cfg.checkedOn}. Click to see the run.`;
const heading = (t, _d, m) => m
  ? card(640, 132, t, headingAlt, (k) => k.text(34, 46, 27, 'projects', { bold: true }) + k.sq(34, 66, 18, t.pass) + k.text(62, 82, 21, `= one passing test, ${total} in total`, { fill: t.soft }) + k.text(34, 112, 19, `run by GitHub Actions, ${cfg.checkedOn}`, { fill: t.hot }))
  : card(1280, 72, t, headingAlt, (k) => k.text(40, 45, 24, 'projects', { bold: true }) + k.sq(196, 28, 18, t.pass) + k.text(224, 44, 18, `= one passing test, ${total} in total`, { fill: t.soft }) + k.text(1240, 44, 18, `run by GitHub Actions, ${cfg.checkedOn}, see the log`, { fill: t.hot, anchor: 'end' }));

// ---------- project rows: the same square size on every card, so the amounts compare fairly ----------
const CELL = 12;
function tests(k, t, p, x0, y0, cols, minRows = 0) {
  const ran = p.ran ?? p.tests, s = CELL * 0.82, base = [], waves = [];
  for (let i = 0; i < Math.max(ran, minRows * cols); i++) {
    const x = i % cols, y = Math.floor(i / cols), at = [x0 + x * CELL, y0 + y * CELL];
    base.push(at);
    if (i < p.tests) (waves[Math.floor((x + y) / 2)] ??= []).push(at);
  }
  return cells(base, s, t.slot) + waves.map((w, i) => k.at('pop', i * 0.05, cells(w, s, t.pass))).join('');
}
const passed = (p) => (p.ran ? `${p.tests.toLocaleString('en-US')} of ${p.ran.toLocaleString('en-US')} tests passed` : `${p.tests.toLocaleString('en-US')} tests passed`);
const proof = (p) => [`commit ${p.commit}`, data.ci[p.repo] === 'success' ? 'CI passing' : '', data.npm[p.npm] ? `npm v${data.npm[p.npm]}` : ''].filter(Boolean);
const projectAlt = (p) => `${p.title}: ${p.text} ${p.language}, ${p.tags.join(', ')}. ${passed(p)} at commit ${p.commit}.`;
const project = (p) => (t, _d, m) => {
  const langColor = p.language === 'Python' ? t.ramp[3] : t.ramp[2], ran = p.ran ?? p.tests;
  const arrow = (x, y) => `<path d="M${n(x)} ${y}l12-12m-10 0h10v10" fill="none" stroke="${t.hot}" stroke-width="3"/>`;
  if (m) {
    const cols = 47, lines = wrap(p.text, 41), y = 92 + lines.length * 33, h = Math.ceil(ran / cols) * CELL;
    return card(640, y + 62 + h + 56, t, projectAlt(p), (k) => k.text(34, 54, 29, p.title, { bold: true }) + arrow(34 + p.title.length * 29 * CW + 16, 52)
      + lines.map((l, i) => k.text(34, 98 + i * 33, 23, l, { fill: t.soft })).join('')
      + k.sq(34, y + 14, 16, langColor) + k.text(60, y + 29, 21, [p.language, ...p.tags.slice(0, 2)].join(' / '))
      + tests(k, t, p, 34, y + 56, cols)
      + k.text(34, y + h + 90, 23, passed(p), { bold: true, fill: t.pass })
      + (p.ran ? '' : k.text(606, y + h + 90, 20, proof(p)[1] ?? '', { fill: t.soft, anchor: 'end' })));
  }
  if (p.featured) {
    const h = Math.ceil(ran / 100) * CELL;
    return card(1280, 172 + h + 34, t, projectAlt(p), (k) => k.text(40, 58, 32, p.title, { bold: true }) + arrow(40 + p.title.length * 32 * CW + 18, 56)
      + wrap(p.text, 76).map((l, i) => k.text(40, 94 + i * 28, 19, l, { fill: t.soft })).join('')
      + k.sq(40, 142, 14, langColor) + k.text(62, 155, 18, [p.language, ...p.tags].join('  /  '))
      + k.text(1240, 57, 22, passed(p), { bold: true, fill: t.pass, anchor: 'end' }) + k.text(1240, 155, 18, proof(p).join(' / '), { fill: t.soft, anchor: 'end' })
      + tests(k, t, p, 40, 178, 100));
  }
  return card(1280, 198, t, projectAlt(p), (k) => k.text(40, 50, 25, p.title, { bold: true }) + arrow(40 + p.title.length * 25 * CW + 16, 48)
    + wrap(p.text, 58).map((l, i) => k.text(40, 82 + i * 25, 18.5, l, { fill: t.soft })).join('')
    + k.sq(40, 157, 14, langColor) + k.text(62, 170, 17.5, [p.language, ...p.tags].join('  /  '))
    + tests(k, t, p, 760, 38, 40, 8)
    + k.text(760, 170, 20, passed(p), { bold: true, fill: t.pass }) + k.text(1240, 170, 17, proof(p).join(' / '), { fill: t.soft, anchor: 'end' }));
};

// ---------- git log ----------
const logAlt = 'Experience and recognition, newest first. ' + cfg.log.map((l) => `${l.when}: ${l.msg}`).join('. ');
const log = (t, _d, m) => {
  const W = m ? 640 : 1280, step = m ? 82 : 48, top = m ? 112 : 104, x = m ? 44 : 52, count = cfg.log.length;
  return card(W, top + (count - 1) * step + (m ? 62 : 44), t, logAlt, (k) => {
    let o = k.text(m ? 34 : 40, m ? 52 : 50, m ? 27 : 24, 'experience', { bold: true }) + k.text(m ? 214 : 200, m ? 52 : 49, m ? 20 : 18, 'git log --graph', { fill: t.soft });
    cfg.log.forEach((l, i) => {
      const y = top + i * step, first = i === 0, s = m ? 20 : 16;
      if (i < count - 1) o += k.at('in', i * 0.12, `<rect x="${x - 1.5}" y="${y}" width="3" height="${step}" fill="${t.ramp[2]}"/>`);
      o += k.at('in', i * 0.12, first ? `<g class="live">${k.sq(x - s / 2 - 3, y - s / 2 - 3, s + 6, t.hot)}</g>${k.sq(x - s / 2 + 2, y - s / 2 + 2, s - 4, t.card)}` : k.sq(x - s / 2, y - s / 2, s, t.ramp[3]));
      if (m) {
        const lines = wrap(l.short ?? l.msg, 37);
        lines.slice(0, 2).forEach((line, j) => { o += k.text(74, y + 8 + j * 28, 23, line); });
        o += lines[1] ? k.text(606, y + 36, 19, l.when, { fill: t.soft, anchor: 'end' }) : k.text(74, y + 36, 19, l.when, { fill: t.soft });
      } else {
        let cx = 82;
        o += k.text(cx, y + 6, 18, hash(l.msg), { fill: t.soft }); cx += 7 * 18 * CW + 18;
        if (first) { o += k.text(cx, y + 6, 18, '(HEAD -> main)', { fill: t.hot, bold: true }); cx += 14 * 18 * CW + 14; }
        o += k.text(cx, y + 6, 19, l.msg) + k.text(1240, y + 6, 18, l.when, { fill: t.soft, anchor: 'end' });
      }
    });
    return o;
  });
};

// ---------- skills and languages ----------
function icon(name, x, y, size, fill) {
  const line = (d) => `<path d="${d}" fill="none" stroke="${fill}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const own = {
    linkedin: line('M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8 11v6M8 7.500v.1M12 17v-6M12 14a2.500 2.500 0 0 1 5 0v3'),
    mail: line('M3 5h18v14H3zM3 6l9 7 9-7'),
    calendar: line('M3 5h18v16H3zM3 10h18M8 2v5M16 2v5'),
    play: line('M3 4h18v16H3zM10 9l5 3-5 3z'),
  };
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(size / 24)})" fill="${fill}">${own[name] ?? `<path d="${icons[name].path}"/>`}</g>`;
}
const langTotal = Object.values(data.languages).reduce((a, b) => a + b, 0);
const langs = Object.entries(data.languages).slice(0, 3).map(([name, v]) => [name, Math.round((v / langTotal) * 100)]);
const other = 100 - langs.reduce((a, l) => a + l[1], 0);
if (other > 0) langs.push(['Other', other]);
const stackAlt = `Skills. ${cfg.skills.map((g) => `${g.title}: ${g.text}. ${g.tools.map((x) => x[0]).join(', ')}`).join('. ')}. Code in my public repos: ${langs.map((l) => `${l[0]} ${l[1]}%`).join(', ')}.`;
const stack = (t, _d, m) => {
  const W = m ? 640 : 1280, per = m ? 4 : 8, left = m ? 34 : 40, gap = m ? 10 : 12, tw = (W - left * 2 - gap * (per - 1)) / per, th = m ? 108 : 98, top = m ? 78 : 74;
  const gh = (m ? 74 : 42) + (8 / per) * (th + gap) + (m ? 18 : 20), ly = top + cfg.skills.length * gh + 16, colors = [t.ramp[4], t.ramp[3], t.ramp[2], t.ramp[1]];
  return card(W, ly + (m ? 230 : 134), t, stackAlt, (k) => {
    let o = k.text(left, m ? 50 : 48, m ? 27 : 24, 'skills', { bold: true });
    cfg.skills.forEach((g, gi) => {
      const gy = top + gi * gh;
      o += k.text(left, gy + 24, m ? 23 : 19, g.title, { bold: true, fill: t.hot }) + (m ? k.text(left, gy + 53, 20, g.text, { fill: t.soft }) : k.text(left + g.title.length * 19 * CW + 18, gy + 24, 17, g.text, { fill: t.soft }));
      g.tools.forEach(([name, ic], i) => {
        const x = left + (i % per) * (tw + gap), y = gy + (m ? 74 : 42) + Math.floor(i / per) * (th + gap), fs = m ? (name.length > 9 ? 17 : 19) : 16.5;
        o += k.at('wave', 1 + gi * 0.5 + i * 0.12, `<rect x="${n(x)}" y="${n(y)}" width="${n(tw)}" height="${th}" rx="8" fill="${t.tile}"/>` + icon(ic, x + tw / 2 - 17, y + 18, 34, t.text) + k.text(x + tw / 2, y + th - 16, fs, name, { anchor: 'middle' }));
      });
    });
    o += k.text(left, ly + 6, m ? 21 : 18, m ? 'code in my public repos' : 'code in my public repos, one square per percent (markup left out)', { fill: t.soft });
    const cols = m ? 25 : 50, step = (W - left * 2) / cols, bar = Array.from({ length: cols }, () => '');
    let i = 0;
    langs.forEach(([, pct], c) => { for (let j = 0; j < pct; j++, i++) bar[i % cols] += k.sq(left + (i % cols) * step, ly + 26 + Math.floor(i / cols) * step, step * 0.84, colors[c]); });
    o += bar.map((g, j) => k.at('pop', j * 0.03, g)).join('');
    const y = ly + 26 + (100 / cols) * step + (m ? 34 : 28);
    langs.forEach(([name, pct], c) => {
      const lx = m ? left + (c % 2) * 290 : left + c * 230, yy = y + (m ? Math.floor(c / 2) * 38 : 0);
      o += k.sq(lx, yy - 14, 16, colors[c]) + k.text(lx + 26, yy, m ? 21 : 18, `${name} ${pct}%`);
    });
    return o;
  });
};

const link = (l) => (t, _d, m) => card(300, m ? 200 : 84, t, l.label, (k) => {
  if (m) return icon(l.icon, 104, 30, 92, t.hot) + k.text(150, 174, 40, l.label, { anchor: 'middle' });
  const x = 150 - (42 + l.label.length * 22 * CW) / 2;
  return icon(l.icon, x, 28, 28, t.hot) + k.text(x + 42, 50, 22, l.label, { bold: true });
});

const footerAlt = 'git push origin main. Everything up-to-date.';
const footer = (t, _d, m) => {
  const W = m ? 640 : 1280, left = m ? 34 : 40, cols = m ? 24 : 40, x0 = m ? left : 400, w = m ? 572 : 470;
  return card(W, m ? 150 : 76, t, footerAlt, (k) => {
    const step = w / cols, s = Math.min(18, step * 0.84), y = m ? 66 : 33;
    let o = k.text(left, m ? 44 : 45, m ? 23 : 20, '$ git push origin main', { bold: true });
    for (let i = 0; i < cols; i++) o += k.sq(x0 + i * step, y, s, t.slot) + k.at('pop', i * 0.06, k.sq(x0 + i * step, y, s, shade(t.ramp, 0.3 + (i / cols) * 0.5)));
    return o + (m ? k.text(left, 122, 21, 'Everything up-to-date', { fill: t.soft }) : k.text(1240, 45, 19, 'Everything up-to-date', { fill: t.soft, anchor: 'end' }));
  });
};

// ---------- write files ----------
const cards = { header: [header, headerAlt], heading: [heading, headingAlt, `https://github.com/${cfg.username}/${cfg.username}/actions/workflows/profile-cards.yml`] };
cfg.projects.forEach((p, i) => { cards[`project-${i + 1}`] = [project(p), projectAlt(p), `https://github.com/${cfg.username}/${p.repo}`]; });
Object.assign(cards, { log: [log, logAlt], stack: [stack, stackAlt] });
cfg.links.forEach((l, i) => { cards[`link-${i + 1}`] = [link(l), l.label, l.url, '24%']; });
cards.footer = [footer, footerAlt];

await rm(here('./cards'), { recursive: true, force: true });
await mkdir(here('./cards'), { recursive: true });
let bytes = 0;
for (const [name, [draw]] of Object.entries(cards)) for (const mode of ['light', 'dark']) for (const m of [false, true]) {
  const svg = await draw(themes[mode], mode === 'dark', m);
  bytes += svg.length;
  await writeFile(here(`./cards/${name}-${mode}${m ? '-mobile' : ''}.svg`), svg);
}
const pic = (name) => {
  const [, alt, url, width = '100%'] = cards[name], f = `profile/cards/${name}`;
  const p = `<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="${f}-dark-mobile.svg"><source media="(max-width: 767px)" srcset="${f}-light-mobile.svg"><source media="(prefers-color-scheme: dark)" srcset="${f}-dark.svg"><img src="${f}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
  return url ? `<a href="${url}">${p}</a>` : p;
};
const names = Object.keys(cards), by = (s) => names.filter((x) => x.startsWith(s));
const md = `<!-- Made by profile/render.mjs. Edit profile/config.json, not this file. -->
${pic('header')}

${cfg.intro}

${['heading', ...by('project-'), 'log', 'stack'].map(pic).join('\n')}
<p align="center">
${by('link-').map(pic).join('\n')}
</p>
${pic('footer')}

<details>
<summary>Read this page as plain text</summary>

**${cfg.fullName}.** ${cfg.role}. ${cfg.line} ${cfg.place}, ${cfg.status}.

**Projects** (tests run by GitHub Actions, ${cfg.checkedOn})

${cfg.projects.map((p) => `- [${p.title}](https://github.com/${cfg.username}/${p.repo}): ${p.text} ${p.language}, ${p.tags.join(', ')}. ${passed(p)} at \`${p.commit}\`.`).join('\n')}

**Skills**

${cfg.skills.map((g) => `- ${g.title}: ${g.text}. ${g.tools.map((x) => x[0]).join(', ')}.`).join('\n')}

**Log**

${cfg.log.map((l) => `- ${l.when}: ${l.msg}`).join('\n')}

**Contact:** ${cfg.links.map((l) => `[${l.label}](${l.url})`).join(', ')}

</details>
`;
await writeFile(here('../README.md'), md);

// A local page to look at the cards before pushing (not committed).
const html = md.replace(/<details>[\s\S]*/, '').replace(cfg.intro, `<p>${cfg.intro}</p>`).replaceAll('profile/cards', 'cards');
await writeFile(here('./preview.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>:root{color-scheme:light dark}body{margin:0;padding:24px;background:light-dark(#fff,#0d1117);color:light-dark(#1f2328,#e6edf3);font:16px/1.5 -apple-system,"Segoe UI",sans-serif}main{max-width:846px;margin:auto}img{max-width:100%}</style><main>${html}</main>`);
console.log(`${names.length * 4} cards, ${(bytes / 1024).toFixed(0)} KB, README ${md.length} bytes`);
