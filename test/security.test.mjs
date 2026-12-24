import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODULES, build, readSource, scriptHash } from '../tools/build.mjs';

const html = readFileSync(new URL('../meowney.html', import.meta.url), 'utf8');
const policy = Object.fromEntries(
	html
		.match(/Content-Security-Policy"\s+content="([^"]+)"/)[1]
		.split('; ')
		.map((d) => [d.split(' ')[0], d.split(' ').slice(1).join(' ')])
);
const scripts = MODULES.map(readSource).join('\n');

test('meowney.html is built from the current source (npm run build)', () => {
	assert.ok(html === build(), 'meowney.html is out of date');
});

test("only the page's own script may run", () => {
	const found = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
	assert.equal(found.length, 1);
	assert.equal(policy['script-src'], scriptHash(found[0][1]));
});

test('the policy blocks the network, forms and base URL changes', () => {
	const { 'script-src': _, ...rest } = policy;
	assert.deepEqual(rest, {
		'default-src': "'none'",
		'style-src': "'unsafe-inline'",
		'img-src': 'data:',
		'base-uri': "'none'",
		'form-action': "'none'"
	});
	assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style'), 'the policy must come first');
});

test('the file loads nothing external and never evaluates text as code', () => {
	assert.doesNotMatch(html, /(?:src|href)="(?!data:)/);
	assert.doesNotMatch(html, /\son[a-z]+="/);
	assert.doesNotMatch(
		scripts,
		/\beval\(|new Function|document\.write|insertAdjacentHTML|outerHTML|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|window\.open|\blocation\b/
	);
});

test('only app.js touches the page or storage', () => {
	for (const name of MODULES.filter((m) => m !== 'app.js'))
		assert.doesNotMatch(readSource(name), /\bdocument\b|\bwindow\b|localStorage|innerHTML/, name);
});

test('typed text is only read through parseNumber', () => {
	const app = readSource('app.js').replace(/parseNumber\([^;]*?\.value\)/g, '');
	// The one exception is a menu choice, which cleanValue checks against its list.
	assert.equal(app.match(/\.value\b(?!\s*=[^=])/g).length, 1);
});
