// Drives the real page in headless Chrome with real mouse and keyboard events. No dependencies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const skip = existsSync(CHROME) ? false : 'Chrome not found; set CHROME to its path';
if (skip && process.env.CI) throw new Error(skip); // never pass in CI by skipping
const url = new URL('../meowney.html', import.meta.url).href;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let chrome,
	ws,
	profile,
	errors = [],
	id = 0;
const pending = new Map();
export const send = (method, params = {}) =>
	new Promise((r) => {
		pending.set(++id, r);
		ws.send(JSON.stringify({ id, method, params }));
	});
export const ev = async (expression) => {
	const { result } = await send('Runtime.evaluate', { expression, returnByValue: true });
	if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
	return result.result.value;
};
export const size = (width, height = 900) =>
	send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
export const load = async () => {
	await send('Page.navigate', { url: 'about:blank' });
	await send('Page.navigate', { url });
	for (let i = 0; i < 200; i++) {
		if (await ev("document.getElementById('hero')?.textContent.startsWith('$') && document.readyState === 'complete'"))
			return;
		await wait(10);
	}
	throw new Error('The page did not start');
};
export const text = (id) => ev(`document.getElementById('${id}').textContent`);
export const value = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).value`);
const mouse = (type, x, y) =>
	send('Input.dispatchMouseEvent', {
		type,
		x,
		y,
		button: 'left',
		buttons: type === 'mouseReleased' ? 0 : 1,
		clickCount: 1
	});
const rect = (sel) =>
	ev(
		`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`
	);
export const click = async (sel) => {
	const { x, y } = await rect(sel);
	await mouse('mousePressed', x, y);
	await wait(40);
	await mouse('mouseReleased', x, y);
	await wait(40);
};
export const key = async (k, code, commands) => {
	await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, commands });
	await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code });
};
export const type = async (sel, s) => {
	await click(sel);
	await key('a', 65, ['selectAll']);
	if (s === '') await key('Backspace', 8);
	for (const ch of s) await send('Input.dispatchKeyEvent', { type: 'char', text: ch });
	await key('Tab', 9);
	await wait(40);
};
export const choose = (sel, v) =>
	ev(
		`{ const e = document.querySelector(${JSON.stringify(sel)}); e.value = '${v}'; e.dispatchEvent(new Event('input', { bubbles: true })); }`
	);
export const slide = async (sel, frac) => {
	const a = await rect(sel);
	await mouse('mousePressed', a.x, a.y);
	for (const f of [0.3, 0.7, 1]) await mouse('mouseMoved', a.x + (a.l + (a.r - a.l) * frac - a.x) * f, a.y);
	await mouse('mouseReleased', a.l + (a.r - a.l) * frac, a.y);
	await wait(40);
};
export const dollars = async (k, i = 0) => +(await value(`[data-p="${i}"][data-amt="${k}"]`));
export const at = (attr, k, i = 0) => `[data-p="${i}"][data-${attr}="${k}"]`;
export const num = (k, i = 0) => `input[type=number][data-p="${i}"][data-pct="${k}"]`;
export const range = (k, i = 0) => `input[type=range][data-p="${i}"][data-pct="${k}"]`;

before(async () => {
	if (skip) return;
	profile = mkdtempSync(join(tmpdir(), 'pp-'));
	chrome = spawn(
		CHROME,
		['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + profile, 'about:blank'],
		{ stdio: ['ignore', 'ignore', 'pipe'] }
	);
	const port = await new Promise((r) => {
		let b = '';
		chrome.stderr.on('data', (d) => {
			b += d;
			const m = b.match(/127\.0\.0\.1:(\d+)/);
			if (m) r(m[1]);
		});
	});
	const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
	ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => (ws.onopen = r));
	ws.onmessage = (e) => {
		const m = JSON.parse(e.data);
		if (m.id) {
			pending.get(m.id)(m);
			pending.delete(m.id);
		} else if (
			m.method === 'Runtime.exceptionThrown' ||
			(m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
		)
			errors.push(JSON.stringify(m.params).slice(0, 300));
	};
	await send('Runtime.enable');
	await send('Log.enable');
	await send('Page.enable');
});
after(async () => {
	if (skip) return;
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.on('exit', r));
	rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
});
beforeEach(async () => {
	if (skip) return;
	await size(1200);
	await load();
	await ev('localStorage.clear()');
	await load();
	errors = [];
});
export const ui = (name, fn) =>
	test(name, { skip }, async () => {
		await fn();
		assert.deepEqual(errors, []);
	});

// Sends downloads to the test's own temporary folder.
export const downloads = async () => {
	await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
	return profile;
};
export const uploadFile = async (sel, path) => {
	const { result } = await send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(sel)})` });
	await send('DOM.setFileInputFiles', { files: [path], objectId: result.result.objectId });
	await wait(150);
};
