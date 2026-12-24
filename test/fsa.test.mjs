import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, run } from '../tools/engine.mjs';

test('FSA money skips income tax and payroll tax', () => {
	const none = run();
	for (const key of ['fsaHealth', 'fsaCare']) {
		const r = run({ [key]: 3000 });
		near(none.federal - r.federal, 660, 0.01, key); // at 22%
		near(none.fica - r.fica, 229.5, 0.01, key); // at 7.65%
		near(none.net - r.net, 2110.5, 0.01, key);
	}
});

test('FSA limits by year, filing status and spouse', () => {
	const health = (year) => run({ year, fsaHealth: 9000 }).fsaHealth;
	assert.deepEqual([health(2026), health(2027)], [3400, 3500]);
	const care = (status, spouse = 0) => run({ status, fsaCare: 9000 }, {}, { salary: spouse }).fsaCare;
	assert.equal(care('single'), 7500);
	assert.equal(care('mfs'), 3750);
	assert.equal(care('mfj', 50000), 7500);
	assert.equal(care('mfj', 4000), 4000, 'no more than the lower-paid spouse earns');
	assert.equal(care('mfj'), 0, 'both spouses need earnings');
});

test('FSA, premiums and HSA together never take more than the pay they come from', () => {
	const r = run({ pretaxMo: 100, fsaHealth: 3500, fsaCare: 7500, hsaCover: 'self', hsaPct: 100 }, { salary: 6000 });
	assert.deepEqual([r.pretax, r.fsaHealth, r.fsaCare, r.hsa], [1200, 3500, 1300, 0]);
});

test('Massachusetts taxes dependent care money above its lower limit', () => {
	const tax = (top) => run({ state: 'MA', ...top }).state;
	near(tax({ fsaCare: 5000 }), 4430); // 4,680 less 5% of 5,000
	near(tax({ fsaCare: 7500 }), 4430);
	near(tax({ fsaCare: 3750, status: 'mfs' }), 4555); // only 2,500 counts
	near(tax({ fsaHealth: 3500 }), 4505);
	near(run({ state: 'OK', fsaCare: 7500 }).state, 3617); // all of it counts
});

test("a paystub's pre-tax total is not counted on top of the FSA", () => {
	const stub = E.cleanStub({ freq: 26, gross: 4000, pre: 100 });
	const r = E.compute(E.applyPaystub(plan({ fsaHealth: 1000 }), stub).state);
	near(r.pretax, 1600);
	near(r.pretax + r.fsa, 2600);
});
