// Drives the real page in headless Chrome with real mouse and keyboard events. No dependencies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const skip = existsSync(CHROME) ? false : 'Chrome not found; set CHROME to its path';
const url = new URL('../zhaocaimao.html', import.meta.url).href;
const wait = ms => new Promise(r => setTimeout(r, ms));
let chrome, ws, profile, errors = [], id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expression => {
  const { result } = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
  return result.result.value;
};
const size = (width, height = 900) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const load = async () => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url }); await wait(250); };
const text = id => ev(`document.getElementById('${id}').textContent`);
const value = sel => ev(`document.querySelector(${JSON.stringify(sel)}).value`);
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const rect = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const click = async sel => { const { x, y } = await rect(sel); await mouse('mousePressed', x, y); await wait(40); await mouse('mouseReleased', x, y); await wait(40); };
const key = async (k, code, commands) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, commands }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); };
const type = async (sel, s) => { await click(sel); await key('a', 65, ['selectAll']); if (s === '') await key('Backspace', 8); for (const ch of s) await send('Input.dispatchKeyEvent', { type: 'char', text: ch }); await key('Tab', 9); await wait(40); };
const choose = (sel, v) => ev(`{ const e = document.querySelector(${JSON.stringify(sel)}); e.value = '${v}'; e.dispatchEvent(new Event('input', { bubbles: true })); }`);
const slide = async (sel, frac) => { const a = await rect(sel); await mouse('mousePressed', a.x, a.y); for (const f of [.3, .7, 1]) await mouse('mouseMoved', a.x + (a.l + (a.r - a.l) * frac - a.x) * f, a.y); await mouse('mouseReleased', a.l + (a.r - a.l) * frac, a.y); await wait(40); };
const dollars = async (k, i = 0) => +await value(`[data-p="${i}"][data-amt="${k}"]`);
const at = (attr, k, i = 0) => `[data-p="${i}"][data-${attr}="${k}"]`;
const num = (k, i = 0) => `input[type=number][data-p="${i}"][data-pct="${k}"]`;
const range = (k, i = 0) => `input[type=range][data-p="${i}"][data-pct="${k}"]`;

before(async () => {
  if (skip) return;
  profile = mkdtempSync(join(tmpdir(), 'pp-'));
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise(r => { let b = ''; chrome.stderr.on('data', d => { b += d; const m = b.match(/127\.0\.0\.1:(\d+)/); if (m) r(m[1]); }); });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown' || (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')) errors.push(JSON.stringify(m.params).slice(0, 300)); };
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
});
after(async () => { if (skip) return; ws.close(); chrome.kill(); await new Promise(r => chrome.on('exit', r)); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(async () => { if (skip) return; await size(1200); await load(); await ev('localStorage.clear()'); await load(); errors = []; });
const ui = (name, fn) => test(name, { skip }, async () => { await fn(); assert.deepEqual(errors, []); });

for (const [k, limit] of [['kPct', 25500], ['iraPct', 7500], ['hsaPct', 4500]]) {
  ui(`${k}: slider, percent, dollars and Max all reach exactly ${limit}`, async () => {
    if (k === 'hsaPct') await choose('[data-k="hsaCover"]', 'self');
    await type(at('amt', k), '1000'); assert.equal(await dollars(k), 1000);
    await slide(range(k), 1); assert.equal(await dollars(k), limit);
    const shown = await value(num(k));
    await type(at('amt', k), '0'); assert.equal(await dollars(k), 0);
    await type(num(k), shown); assert.equal(await dollars(k), limit);
    await slide(range(k), 0); assert.equal(await dollars(k), 0);
    await click(at('max', k)); assert.equal(await dollars(k), limit);
    await type(at('amt', k), '999999'); assert.equal(await dollars(k), limit);
  });
}

ui('an account at its maximum stays there when pay, age or year changes', async () => {
  await choose('[data-k="year"]', '2026');
  await click(at('max', 'kPct')); await click(at('max', 'iraPct'));
  assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [24500, 7500]);
  await choose('[data-k="year"]', '2027'); assert.equal(await dollars('kPct'), 25500);
  await type(at('k', 'salary'), '70000'); assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
  await type(at('k', 'age'), '52'); assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [34000, 8600]);
});

ui('"Max out everything" also stays at the maximum', async () => {
  await click('#max'); await type(at('k', 'salary'), '75000');
  assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
});

ui('keyboard arrows move the slider in both directions', async () => {
  await click(at('max', 'iraPct')); await ev(`document.querySelector('${range('iraPct')}').focus()`);
  await key('ArrowLeft', 37); const lower = await dollars('iraPct'); assert.ok(lower < 7500 && lower > 7300, String(lower));
  await key('ArrowRight', 39); assert.equal(await dollars('iraPct'), 7500);
});

ui('odd input never breaks the page', async () => {
  for (const k of ['salary', 'age', 'kids', 'localPct', 'pretaxMo', 'posttaxMo', 'floor', 'matchRate', 'matchUpTo']) for (const v of ['', '-5', '1e3', '999999999999', '1.5', '0']) {
    await type(`[data-k="${k}"]`, v);
    const page = await ev(`document.querySelector('.side').textContent + [...document.querySelectorAll('input')].map(e => e.value).join()`);
    assert.doesNotMatch(page, /NaN|undefined|Infinity/, `${k}=${v}`);
  }
});

ui('typed fields show the value actually used', async () => {
  await type('[data-k="kids"]', '1.5'); assert.equal(await value('[data-k="kids"]'), '1');
  await type(at('k', 'age'), '5'); assert.equal(await value(at('k', 'age')), '30');
  await type('[data-k="localPct"]', '50'); assert.equal(await value('[data-k="localPct"]'), '6');
});

ui('joint filing shows and uses the spouse, then hides them again', async () => {
  const single = await text('hero');
  await choose('[data-k="status"]', 'mfj');
  await type(at('k', 'salary', 1), '60000'); await click(at('k', 'plan', 1));
  await click(at('max', 'iraPct', 1)); await click(at('max', 'kPct', 1));
  assert.deepEqual([await dollars('iraPct', 1), await dollars('kPct', 1)], [7500, 25500]);
  await choose('[data-k="status"]', 'single'); assert.equal(await text('hero'), single);
});

ui('budget button lands on the requested take-home', async () => {
  await type('[data-k="floor"]', '4000'); await click('#fit'); assert.equal(await text('hero'), '$4,000');
  await type('[data-k="floor"]', '50000'); await click('#fit'); assert.match(await text('fitMsg'), /Enter a lower amount/);
  assert.equal(await text('hero'), '$4,000');
});

ui('paystub applies, and its adjustment can be removed while a field has focus', async () => {
  await click('summary');
  await click('#applyStub'); assert.match(await text('stubMsg'), /gross pay first/);
  for (const [k, v] of [['gross', '4000'], ['fed', '420'], ['state', '170'], ['k', '400'], ['pre', '90']]) await type('#s-' + k, v);
  await click('#applyStub');
  assert.equal(await value(at('k', 'salary')), '104000'); assert.match(await text('flow'), /Federal income tax\$910\$10,920/);
  await click('[data-k="kids"]'); await click('#clearAdj');
  assert.doesNotMatch(await text('alerts'), /match your paystub/);
});

ui('numbers are saved only when asked, and reset clears them', async () => {
  await type(at('k', 'salary'), '91000'); await load(); assert.equal(await value(at('k', 'salary')), '85000');
  await click('#remember'); await type(at('k', 'salary'), '91000'); await load(); assert.equal(await value(at('k', 'salary')), '91000');
  await click('#reset'); assert.equal(await ev('localStorage.length'), 0);
});

ui('no sideways scrolling from phone to desktop, even with large numbers', async () => {
  await choose('[data-k="status"]', 'mfj'); await choose('[data-k="hsaCover"]', 'family'); await type(at('k', 'salary'), '9500000');
  for (const w of [320, 375, 600, 860, 861, 1000, 1200]) {
    await size(w); await wait(40);
    const wide = await ev(`[...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll')).map(e => e.tagName + (e.id && '#' + e.id)).slice(0, 5).join()`);
    assert.equal(wide, '', `at ${w}px`);
    assert.ok(await ev('document.documentElement.scrollWidth <= innerWidth'), `scrolls at ${w}px`);
  }
});

ui('the cat reacts to the plan', async () => {
  const mood = () => ev("document.getElementById('cat').dataset.mood");
  assert.equal(await mood(), 'calm');
  await click('#max'); assert.equal(await mood(), 'happy');
  await type(at('amt', 'kPct'), '100'); assert.equal(await mood(), 'worried');
  await click(at('k', 'plan')); await type(at('amt', 'iraPct'), '0'); assert.equal(await mood(), 'nap');
});

ui('every state works in both years', async () => {
  for (const year of [2026, 2027]) {
    await choose('[data-k="year"]', year);
    for (const st of await ev('Object.keys(STATES)')) { await choose('#state', st); assert.match(await text('hero'), /^\$\d,\d{3}$/, `${year} ${st}`); }
  }
});
