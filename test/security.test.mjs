import test from 'node:test';
import assert from 'node:assert/strict';
import { engineSource, html } from '../tools/engine.mjs';
import { scriptHashes } from '../tools/update-csp.mjs';

const policy = Object.fromEntries(html.match(/Content-Security-Policy" content="([^"]+)"/)[1].split('; ').map(d => [d.split(' ')[0], d.split(' ').slice(1).join(' ')]));
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

test('only the page\'s own scripts may run (after editing a script: node tools/update-csp.mjs)', () => {
  assert.equal(policy['script-src'], scriptHashes(html));
});

test('the policy blocks the network, forms and base URL changes', () => {
  const { 'script-src': _, ...rest } = policy;
  assert.deepEqual(rest, { 'default-src': "'none'", 'style-src': "'unsafe-inline'", 'img-src': 'data:', 'base-uri': "'none'", 'form-action': "'none'" });
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style'), 'the policy must come first');
});

test('the file loads nothing external and never evaluates text as code', () => {
  assert.doesNotMatch(html, /(?:src|href)="(?!data:)/);
  assert.doesNotMatch(html, /\son[a-z]+="/);
  assert.doesNotMatch(scripts, /\beval\(|new Function|document\.write|insertAdjacentHTML|outerHTML|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|window\.open|\blocation\b/);
});

test('the engine never touches the page or storage', () => {
  assert.doesNotMatch(engineSource, /\bdocument\b|\bwindow\b|localStorage|innerHTML/);
});

test('typed text is only read through parseNumber', () => {
  const reads = scripts.split('\n').filter(l => /\.value\b(?!\s*=[^=])/.test(l) && !/^\s*const setVal/.test(l));
  for (const line of reads) assert.match(line, /parseNumber\(/, line.trim());
});
