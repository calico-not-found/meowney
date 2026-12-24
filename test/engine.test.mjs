import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptHashes } from '../tools/update-csp.mjs';

const html = readFileSync(new URL('../meowney.html', import.meta.url), 'utf8');
const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E = new Function(src + '; return { RATES, FED, STATES, PROGRAMS, DEFAULTS, bracketTax, phaseLimit, compute, optimize, applyPaystub, withoutSaving, cleanState };')();

const make = (top = {}, me = {}, spouse = {}) => {
  const s = structuredClone(E.DEFAULTS);
  return { ...s, state: 'TX', pretaxMo: 0, ...top, persons: [{ ...s.persons[0], kPct: 0, iraPct: 0, ...me }, { ...s.persons[1], ...spouse }] };
};
const near = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('brackets reproduce the cumulative tax printed in the IRS tables', () => {
  const printed = { 2026: { single: 192979.25, mfj: 206583.5, hoh: 191171 }, 2027: { single: 199237.75, mfj: 213290.5, hoh: 197360, mfs: 106645.25 } };
  for (const [year, by] of Object.entries(printed)) for (const [status, tax] of Object.entries(by)) {
    const starts = E.FED[year].starts[status];
    near(E.bracketTax(starts[6], starts.map((b, i) => [b, E.RATES[i]])), tax, .51);
  }
});

test('hand-worked paycheck: single, $100k, no state tax, 10% traditional 401(k)', () => {
  const r = E.compute(make({}, { salary: 100000, kPct: 10 }));
  // Taxable 100000 - 10000 - 16600 = 73400; 5987 + 22% of (73400 - 52025)
  near(r.federal, 10689.5);
  near(r.fica, 7650);
  near(r.net, 100000 - 10000 - 10689.5 - 7650);
});

test('Social Security stops at the wage base and extra Medicare starts at $200k', () => {
  near(E.compute(make({}, { salary: 300000 })).fica, 11922.6 + 4350 + 900);
});

test('401(k) limits follow age bands', () => {
  const lim = age => E.compute(make({}, { salary: 140000, age })).people[0].kLimit;
  assert.deepEqual([49, 50, 60, 63, 64].map(lim), [25500, 34000, 37250, 37250, 34000]);
});

test('high earners\' catch-up is forced to Roth', () => {
  const p = E.compute(make({}, { salary: 200000, age: 55, kPct: 50 })).people[0];
  assert.equal(p.kTrad, 25500); assert.equal(p.kRoth, 8500);
});

test('Roth IRA phase-out: midpoint, $200 floor and cutoff', () => {
  const range = E.FED[2027].roth.single;
  assert.equal(E.phaseLimit(7500, 158000, range), 7500);
  assert.equal(E.phaseLimit(7500, 165500, range), 3750);
  assert.equal(E.phaseLimit(7500, 172990, range), 200);
  assert.equal(E.phaseLimit(7500, 173000, range), 0);
});

test('pre-tax 401(k) reopens Roth IRA room', () => {
  assert.equal(E.compute(make({}, { salary: 180000 })).people[0].iraLimit, 0);
  assert.equal(E.compute(make({}, { salary: 180000, kPct: 100 })).people[0].iraLimit, 7500);
});

test('a non-earning spouse can fund an IRA from joint income', () => {
  near(E.compute(make({ status: 'mfj' }, { salary: 100000 }, { iraPct: 7.5 })).people[1].ira, 7500);
});

test('optimizer honors the floor, takes the match first, and maxes out when it can', () => {
  const s = make({ state: 'CA' }, { salary: 85000 });
  const mid = E.compute(E.optimize(s, 4500).state);
  near(mid.net / 12, 4500, .01);
  assert.equal(mid.people[0].missedMatch, 0);
  const all = E.compute(E.optimize(s, 0).state);
  near(all.k, 25500); near(all.ira, 7500);
  assert.equal(E.optimize(s, 99999).reachable, false);
  const high = E.compute(E.optimize(make({}, { salary: 180000 }), 0).state);
  near(high.ira, 7500);
});

test('paystub calibration reproduces the withheld amounts', () => {
  const stub = { freq: 26, gross: 4000, fed: 500, state: 180, k: 400, hsa: 0, pre: 100, post: 20 };
  const { state } = E.applyPaystub(make({ state: 'CA' }, { iraPct: 5 }), stub);
  const r = E.compute(state);
  near(r.federal, 13000); near(r.state, 4680); near(r.k, 10400);
});

test('every state and year gives sane, monotonic results', () => {
  for (const year of [2026, 2027]) for (const state of Object.keys(E.STATES)) for (const status of ['single', 'mfj', 'mfs', 'hoh']) {
    let last = -1;
    for (let salary = 0; salary <= 400000; salary += 20000) {
      const r = E.compute(make({ year, state, status }, { salary }));
      assert.ok(r.state >= last - 1e-6 && r.state <= salary * .14, `${year} ${state} ${status} ${salary}: ${r.state}`);
      near(r.net + r.taxes + r.saved + r.other, r.gross, .01);
      last = r.state;
    }
  }
});

test('saved data is rebuilt from known fields only', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const bad = JSON.parse(`{"year":"${evil}","state":"constructor","status":"${evil}","kids":"${evil}","extra":1,"__proto__":{"x":1},"persons":[{"salary":"${evil}","iraType":"${evil}"}],"adj":null}`);
  assert.deepEqual(E.cleanState(bad), E.DEFAULTS);
  const good = make({ state: 'NY', kids: 2 }, { salary: 91000 });
  assert.deepEqual(E.cleanState(good), good);
});

test('security policy allows only the scripts in the file (run "node tools/update-csp.mjs" after edits)', () => {
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(policy.match(/script-src ([^;]+)/)[1], scriptHashes(html));
  assert.match(policy, /default-src 'none'/);
  assert.doesNotMatch(html, /\son\w+="/);
});
