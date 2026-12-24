import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan } from '../tools/engine.mjs';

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
	for (const kType of ['trad', 'roth']) {
		const t = E.traditionalSavings(plan({}, { kPct: 10, kType }));
		assert.equal(t.amount, 10000);
		near(t.saved, 2200);
		near(t.rate, 22);
	}
	near(E.traditionalSavings(plan({ state: 'NC' }, { kPct: 10 })).rate, 25.49);
	assert.equal(E.traditionalSavings(plan()), null);
});
