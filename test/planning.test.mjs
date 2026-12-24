import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, random, randomPlan, run } from '../tools/engine.mjs';

const fill = (s, floor) => { const out = E.fillAccounts(s, floor); return { ...out, r: E.compute(out.state) }; };

test('accounts fill in order: match, HSA, IRA, rest of 401(k)', () => {
  const s = plan({ hsaCover: 'self' }), top = E.compute(s).net / 12, seen = [];
  for (let floor = top; floor > 3500; floor -= 50) {
    const { r } = fill(s, floor), p = r.people[0], full = { match: p.missedMatch < 1, hsa: r.hsa > r.hsaLimit - 1, ira: p.ira > p.iraLimit - 1 };
    if (r.hsa > 1) assert.ok(full.match, 'HSA before match');
    if (p.ira > 1) assert.ok(full.match && full.hsa, 'IRA before HSA');
    if (p.k > 6001) assert.ok(full.hsa && full.ira, 'extra 401(k) before IRA');
    seen.push(Object.values(full).filter(Boolean).length);
  }
  assert.deepEqual([...new Set(seen)], [0, 1, 2, 3]);
});

test('take-home never drops below the target, and spare money is always used', () => {
  const rng = random(5);
  for (let n = 0; n < 150; n++) {
    const s = randomPlan(rng), most = E.compute(E.optimize(s, 0).state).net / 12, none = fill(s, 1e7).best, floor = Math.max(0, most) + (none - Math.max(0, most)) * rng.next();
    if (!(floor > 0 && floor < none)) continue;
    const { r, reachable } = fill(s, floor);
    assert.ok(reachable && r.net / 12 >= floor - .01, `below target: ${JSON.stringify(s)}`);
    assert.ok(r.net / 12 <= floor + 1 || E.isFull(r), `money left unused: ${r.net / 12} vs ${floor} ${JSON.stringify(s)}`);
  }
});

test('an unreachable target changes nothing and reports the best possible', () => {
  const s = plan({}, { kPct: 12 }), out = E.fillAccounts(s, 99999);
  assert.equal(out.reachable, false); assert.equal(out.state, s);
  near(out.best, run().net / 12);
});

test('maxing out reopens Roth IRA room for a high earner, and it stays full after a raise', () => {
  const { state, r } = fill(plan({}, { salary: 180000 }), 0);
  assert.ok(E.isFull(r)); near(r.ira, 7500); near(r.k, 25500);
  assert.ok(E.isFull(E.compute(E.setField(state, 0, 'salary', 182000))));
});

const stub = over => E.cleanStub({ freq: 26, gross: 4000, fed: 500, state: 180, k: 400, hsa: 0, pre: 100, post: 20, ...over });

test('a paystub sets pay and deductions for every pay schedule', () => {
  for (const freq of [12, 24, 26, 52]) {
    const { state } = E.applyPaystub(plan({ state: 'CA' }, { iraPct: 5 }), stub({ freq })), r = E.compute(state);
    near(r.gross, 4000 * freq); near(r.federal, 500 * freq); near(r.state, 180 * freq);
    near(r.k, Math.min(400 * freq, 25500)); near(r.pretax, 100 * freq); near(r.posttax, 20 * freq);
  }
});

test('a paystub showing HSA or 401(k) money turns those accounts on', () => {
  const { state } = E.applyPaystub(plan({}, { plan: false }), stub({ hsa: 50 }));
  assert.equal(state.hsaCover, 'self'); assert.equal(state.persons[0].plan, true);
  assert.equal(E.applyPaystub(plan({ hsaCover: 'family' }), stub({ hsa: 50 })).state.hsaCover, 'family');
});

test('one paystub does not adjust taxes for a two-income household', () => {
  const out = E.applyPaystub(plan({ status: 'mfj' }, {}, { salary: 50000 }), stub());
  assert.equal(out.calibrated, false); assert.deepEqual(out.state.adj, { federal: 0, state: 0 });
  assert.equal(E.applyPaystub(plan({ status: 'mfj' }), stub()).calibrated, true);
});

test('unusable paystubs are explained', () => {
  assert.equal(E.stubProblem(stub()), null);
  assert.equal(E.stubProblem(E.cleanStub({ freq: 26, gross: 1000, fed: 700.1, state: 299.9 })), null);
  assert.equal(E.stubProblem(stub({ gross: 0 })), 'no-gross');
  assert.equal(E.stubProblem(stub({ gross: 1000, fed: 900 })), 'over-gross');
  assert.equal(E.stubProblem(stub({ gross: 1e8 })), 'too-large');
});

test('the cat\'s mood follows the plan', () => {
  const mood = (...args) => E.mood(run(...args));
  assert.equal(mood({}, { kPct: 3 }), 'worried');
  assert.equal(mood({}, { salary: 20000, kPct: 100 }), 'worried');
  assert.equal(mood({}, { matchRate: 0 }), 'nap');
  assert.equal(mood({}, { kPct: 10 }), 'calm');
  assert.equal(mood({}, { kPct: 100, iraPct: 100 }), 'happy');
  assert.equal(mood({ hsaCover: 'self' }, { kPct: 100, iraPct: 100 }), 'calm');
});
