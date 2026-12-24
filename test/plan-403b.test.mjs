// 403(b) plans, and employer money that isn't a match.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, run } from '../tools/engine.mjs';

const me = (person) => run({}, person).people[0];
const maxed = { salary: 200000, kPct: 100, matchRate: 0 };

test('a 403(b) has the same limits and taxes as a 401(k)', () => {
	for (const age of [30, 50, 61]) {
		const as = (planType) => run({}, { ...maxed, age, planType, rothShare: 40, afterTax: true, afterPct: 100 });
		const [a, b] = [as('401k'), as('403b')];
		for (const key of ['k', 'after', 'match', 'federal', 'fica', 'net']) near(b[key], a[key], 0.01, key);
	}
});

test('the 15-year rule raises only a 403(b) limit, below the age 50 catch-up', () => {
	const limit = (planType, age) => me({ ...maxed, planType, age, service15: 3000 }).kLimit;
	assert.equal(limit('401k', 30), 25500);
	assert.equal(limit('403b', 30), 28500);
	assert.equal(limit('403b', 50), 37000); // 25,500 + 3,000 + 8,500
	assert.equal(limit('403b', 61), 40250); // 25,500 + 3,000 + 11,750
	assert.equal(E.cleanState({ persons: [{ service15: 9000 }] }).persons[0].service15, 3000);
});

test('15-year money counts toward the yearly total and does not have to be Roth, unlike catch-up', () => {
	const p = me({ ...maxed, age: 50, planType: '403b', service15: 3000, afterTax: true, afterPct: 100 });
	near(p.after, 75000 - 28500);
	near(p.forcedRoth, 8500);
});

test('employer money comes even with no contribution, up to the pay cap', () => {
	const none = me({ employerPct: 5, matchRate: 50, matchUpTo: 6 });
	assert.deepEqual([none.k, none.match, none.employer], [0, 0, 5000]);
	near(me({ salary: 1e6, employerPct: 5 }).employer, E.FED[2027].compCap * 0.05);
	assert.equal(me({ plan: false, employerPct: 5 }).employer, 0);
	near(run({}, { employerPct: 5 }).net, run().net);
});

test('employer money uses up the yearly total before after-tax money', () => {
	const p = me({ ...maxed, employerPct: 10, matchRate: 50, matchUpTo: 6, afterTax: true, afterPct: 100 });
	near(p.after, 75000 - 25500 - 20000 - 6000);
	const capped = me({ ...maxed, employerPct: 30, matchRate: 100, matchUpTo: 6 });
	near(capped.employer + capped.match, 75000 - 25500);
	const s = plan({}, { employerPct: 5 });
	near(E.projectSavings(s, E.compute(s)).yearly, 5000);
});

test('names follow the plans people have', () => {
	const name = (...people) => E.planName(people.map(([planType, has = true]) => ({ planType, plan: has })));
	assert.equal(name(['401k']), '401(k)');
	assert.equal(name(['403b'], ['401k', false]), '403(b)');
	assert.equal(name(['403b'], ['401k']), '401(k)/403(b)');
	assert.match(E.toSpreadsheet(plan({}, { planType: '403b', kPct: 5 })), /"Pre-tax 403\(b\)"/);
});
