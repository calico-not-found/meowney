import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { E, near, plan, random, randomPlan } from '../tools/engine.mjs';

const project = (top, me, spouse) => {
	const s = plan(top, me, spouse);
	return E.projectSavings(s, E.compute(s));
};

test('growth matches the standard future value formula', () => {
	near(E.futureValue(0, 10000, 0.05, 35), 903203.07);
	near(E.futureValue(20000, 0, 0.05, 35), 110320.31);
	assert.equal(E.futureValue(500, 100, 0, 10), 1500);
});

test('projection counts employer match and splits the total correctly', () => {
	const p = project({ nestEgg: 20000 }, { kPct: 10 });
	assert.equal(p.yearly, 13000);
	near(p.total, 20000 + p.added + p.growth);
	near(p.monthlyIncome, (p.total * 0.04) / 12);
	near(p.total, 110320.31 + 1.3 * 903203.07, 0.05);
	assert.deepEqual(
		p.ages.map((a) => a.age),
		[40, 50, 60]
	);
});

test('no growth is promised at or past retirement age', () => {
	const p = project({ nestEgg: 5000 }, { age: 70, kPct: 10 });
	assert.deepEqual([p.years, p.total, p.growth, p.ages.length], [0, 5000, 0, 0]);
});

test('Roth or traditional: savings follow the tax bracket, whichever type is chosen', () => {
	for (const rothShare of [0, 40, 100]) {
		const t = E.traditionalSavings(plan({}, { kPct: 10, rothShare }));
		assert.equal(t.amount, 10000);
		near(t.saved, 2200);
		near(t.rate, 22);
	}
	near(E.traditionalSavings(plan({ state: 'OK' }, { kPct: 10 })).rate, 26.5);
	assert.equal(E.traditionalSavings(plan()), null);
});

test('the steps from pay to take-home add up, for any plan', () => {
	const rng = random(21);
	for (let n = 0; n < 1000; n++) {
		const r = E.compute(randomPlan(rng));
		const total = E.paySteps(r).reduce((sum, [, amount]) => sum + amount, 0);
		near(r.gross - total, r.net, 6); // steps under 50 cents are left out
	}
});

test('the example in the architecture doc matches the calculator', () => {
	const doc = readFileSync(new URL('../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
	const r = E.compute({ ...E.cleanState(E.DEFAULTS), year: 2027 });
	for (const amount of [
		r.gross,
		r.pretax,
		r.k,
		r.federal,
		r.agi,
		r.fica,
		r.state,
		r.programs,
		r.ira,
		r.net,
		r.net / 12,
		(r.net + r.saved) / 12
	])
		assert.ok(doc.includes('$' + Math.round(amount).toLocaleString('en-US')), `${amount} is not in the doc`);
});
