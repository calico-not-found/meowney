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

test('only the page modules touch the page or storage', () => {
	const page = ['page.js', 'storage.js', 'budget-view.js', 'app.js'];
	for (const name of MODULES.filter((m) => !page.includes(m)))
		assert.doesNotMatch(readSource(name), /\bdocument\b|\bwindow\b|localStorage|innerHTML/, name);
});

test('typed numbers are only read through parseNumber', () => {
	const raw = (name) =>
		(
			readSource(name)
				.replace(/parseNumber\([^;]*?\.value\)/g, '')
				.match(/\bel\.value\b(?!\s*=[^=])/g) || []
		).length;
	// The exceptions, one each: a menu choice and a category name. cleanValue checks both.
	assert.deepEqual([raw('app.js'), raw('budget-view.js')], [1, 1]);
});
