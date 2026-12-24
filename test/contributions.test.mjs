import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, random, randomPlan, run } from '../tools/engine.mjs';

const me = (...args) => run(...args).people[0];

test('401(k) limits by age and year', () => {
	const limit = (age, year) => me({ year }, { salary: 140000, age }).kLimit;
	assert.deepEqual(
		[49, 50, 59, 60, 63, 64].map((a) => limit(a, 2027)),
		[25500, 34000, 34000, 37250, 37250, 34000]
	);
	assert.deepEqual(
		[49, 50, 60].map((a) => limit(a, 2026)),
		[24500, 32500, 35750]
	);
});

test('IRA limit grows at 50, for both kinds', () => {
	for (const iraType of ['roth', 'trad'])
		assert.deepEqual(
			[49, 50, 70].map((age) => me({}, { age, iraType }).iraLimit),
			[7500, 8600, 8600]
		);
});

test('HSA limits by coverage and age', () => {
	const limit = (hsaCover, age) => run({ hsaCover }, { age }).hsaLimit;
	assert.deepEqual(
		[limit('none', 60), limit('self', 54), limit('self', 55), limit('family', 54), limit('family', 55)],
		[0, 4500, 5500, 9000, 10000]
	);
});

test('HSA money can only come from pay left after premiums', () => {
	near(run({ hsaCover: 'self', hsaPct: 100, pretaxMo: 200 }, { salary: 3000 }).hsa, 600);
});

test('no 401(k) money or match without a plan at work', () => {
	const p = me({}, { plan: false, kPct: 50 });
	assert.deepEqual([p.k, p.match, p.kLimit], [0, 0, 0]);
});

test('Roth 401(k) money is taxed now, traditional is not', () => {
	near(run({}, { kPct: 10, rothShare: 100 }).federal, run().federal);
	near(run().federal - run({}, { kPct: 10 }).federal, 2200);
});

test("high earners' catch-up must be Roth, starting just above the wage threshold", () => {
	const split = (salary) => {
		const p = me({}, { salary, age: 55, kPct: 100 });
		return [p.kTrad, p.k - p.kTrad];
	};
	assert.deepEqual(split(155000), [34000, 0]);
	assert.deepEqual(split(155001), [25500, 8500]);
});

test('employer match: partial, full, pay cap and total cap', () => {
	const partial = me({}, { kPct: 4 });
	near(partial.match, 2000);
	near(partial.missedMatch, 1000);
	assert.equal(me({}, { kPct: 6 }).missedMatch, 0);
	near(me({}, { salary: 500000, kPct: 100, matchRate: 100 }).match, 22500);
	for (const age of [30, 55])
		near(
			me({}, { salary: 400000, age, kPct: 100, matchRate: 200, matchUpTo: 25 }).match,
			49500,
			0.01,
			'catch-up is outside the total cap'
		);
});

test('Roth IRA phase-out: edges, midpoint, rounding and the $200 floor', () => {
	const range = E.FED[2027].roth.single;
	for (const [income, limit] of [
		[158000, 7500],
		[158001, 7500],
		[160000, 6500],
		[165500, 3750],
		[172990, 200],
		[173000, 0]
	])
		assert.equal(E.phaseLimit(7500, income, range), limit, income);
	assert.equal(me({ status: 'mfj' }, { salary: 255000 }).rothLimit, 3750);
	assert.equal(me({ status: 'mfs' }, { salary: 5000 }).rothLimit, 3750);
});

test('pre-tax savings reopen Roth IRA room; Roth 401(k) money does not', () => {
	assert.equal(me({}, { salary: 180000 }).rothLimit, 0);
	assert.equal(me({}, { salary: 180000, kPct: 100 }).rothLimit, 7500);
	assert.equal(me({}, { salary: 180000, kPct: 100, rothShare: 100 }).rothLimit, 0);
});

test('traditional IRA deduction depends on workplace plans', () => {
	const deduct = (top, p, spouse) => me(top, { iraPct: 100, iraType: 'trad', ...p }, spouse).iraDeduct;
	assert.equal(deduct({}, { salary: 88000 }), 3750);
	assert.equal(deduct({}, { salary: 88000, plan: false }), 7500);
	assert.equal(deduct({}, { salary: 93000 }), 0);
	assert.equal(deduct({ status: 'mfj' }, { salary: 255000, plan: false }, { plan: true }), 3750);
});

test('IRAs need earned pay, shared between spouses', () => {
	near(run({ status: 'mfj' }, {}, { iraPct: 7.5 }).people[1].ira, 7500);
	assert.deepEqual(
		run({ status: 'mfj' }, { salary: 10000, iraPct: 100 }, { iraPct: 100 }).people.map((p) => p.ira),
		[7500, 2500]
	);
	assert.equal(me({}, { salary: 20000, kPct: 100, iraPct: 100 }).ira, 0);
});

test('typing, sliding or pressing Max all reach the exact limit', () => {
	for (const salary of [30000, 52000, 85000, 97000, 150000]) {
		const s = plan({ hsaCover: 'self' }, { salary }),
			r = E.compute(s);
		for (const key of ['kPct', 'iraPct', 'hsaPct']) {
			const { limit, base } = E.account(r, 0, key),
				shown = +((limit / base) * 100).toFixed(1);
			for (const [kind, value] of [
				['max'],
				['dollars', limit],
				['dollars', 1e7],
				['percent', shown],
				['slider', 100]
			]) {
				near(
					E.account(E.compute(E.setContribution(s, 0, key, kind, value)), 0, key).amount,
					limit,
					1e-6,
					`${salary} ${key} ${kind}`
				);
			}
			near(E.account(E.compute(E.setContribution(s, 0, key, 'dollars', 1234)), 0, key).amount, 1234, 1e-6);
		}
	}
});

test('one slider step below the end is not the maximum', () => {
	const s = E.setContribution(plan({}, { salary: 85000 }), 0, 'iraPct', 'slider', 8.8);
	near(E.compute(s).people[0].ira, 7480);
});

test('a maxed account stays maxed when pay, age or year changes', () => {
	let s = E.setContribution(plan({ year: 2026 }), 0, 'kPct', 'max');
	const amount = () => E.compute(s).people[0].k;
	assert.equal(amount(), 24500);
	s = E.setField(s, null, 'year', 2027);
	assert.equal(amount(), 25500);
	s = E.setField(s, 0, 'salary', 70000);
	assert.equal(amount(), 25500);
	s = E.setField(s, 0, 'age', 61);
	assert.equal(amount(), 37250);
});

test('no plan can exceed a legal limit', () => {
	const rng = random(23);
	for (let n = 0; n < 3000; n++) {
		const s = randomPlan(rng),
			r = E.compute(s),
			Y = E.FED[s.year];
		r.people.forEach((p) => {
			assert.ok(p.k <= Y.k + (p.age >= 60 && p.age <= 63 ? Y.k60 : p.age >= 50 ? Y.k50 : 0) + 1e-6);
			assert.ok(p.ira <= Y.ira + (p.age >= 50 ? Y.ira50 : 0) + 1e-6);
			assert.ok(Math.min(p.k, Y.k) + p.match <= Y.kTotal + 1e-6);
		});
		assert.ok(r.hsa <= r.hsaLimit + 1e-6);
	}
});

test('putting in more than the match needs is not counted as missed match', () => {
	assert.equal(run({}, { kPct: 20 }).people[0].missedMatch, 0);
});

test('401(k) and after-tax money both use up pay that an IRA could take', () => {
	const p = run({}, { salary: 20000, kPct: 50, afterTax: true, afterPct: 30, iraPct: 100, matchRate: 0 }).people[0];
	near(p.k + p.after, 16000);
	near(p.ira, 4000);
});

test('employer HSA money uses up the same limit, and grows with the rest', () => {
	const at = (hsaEmployer) => run({ hsaCover: 'self', hsaPct: 100, hsaEmployer });
	assert.equal(at(1000).hsa, 3500);
	assert.equal(at(1000).net - at(0).net > 0, true, 'employer money costs the employee nothing');
	assert.deepEqual([at(9000).hsa, at(9000).hsaEmployer], [0, 4500]);
	assert.equal(run({ hsaEmployer: 1000 }).hsaEmployer, 0, 'needs an HSA plan');
	const s = plan({ hsaCover: 'self', hsaEmployer: 1000 });
	assert.equal(E.projectSavings(s, E.compute(s)).yearly, 1000);
});

test('a spouse 55 or older adds their own HSA catch-up on a family plan', () => {
	const limit = (top, age = 55, spouseAge = 55) =>
		run({ status: 'mfj', hsaCover: 'family', hsaSpouse: true, ...top }, { age }, { age: spouseAge }).hsaLimit;
	assert.equal(limit(), 11000);
	assert.equal(limit({ hsaSpouse: false }), 10000);
	assert.equal(limit({}, 40), 10000, 'only the spouse is 55');
	assert.equal(limit({}, 55, 54), 10000);
	assert.equal(limit({ hsaCover: 'self' }), 5500);
	assert.equal(limit({ status: 'single' }), 10000);
	assert.equal(limit({ hsaEmployer: 20000 }), 1000, "employer money can't use up the spouse's part");
});

test('the HSA limit counts only covered months', () => {
	const limit = (top, age) => run({ hsaCover: 'self', ...top }, { age }).hsaLimit;
	assert.equal(limit({ hsaMonths: 6 }, 30), 2250);
	assert.equal(limit({ hsaMonths: 6 }, 65), 2750);
	assert.equal(limit({ hsaMonths: 6, hsaEmployer: 1000 }, 30), 1250);
});

test('HSA money from a bank account saves income tax but not payroll tax', () => {
	const none = run(),
		at = (hsaVia) => run({ hsaCover: 'self', hsaPct: 100, hsaVia });
	near(none.federal - at('bank').federal, 990);
	near(none.fica - at('bank').fica, 0);
	near(none.fica - at('paycheck').fica, 344.25);
	const couple = (hsaPct) =>
		run({ status: 'mfj', hsaCover: 'family', hsaSpouse: true, hsaPct }, { age: 55 }, { age: 55 });
	near(couple(0).fica - couple(100).fica, 765, 0.01, "the spouse's $1,000 isn't from this paycheck");
});

test('401(k) money can be split between pre-tax and Roth, and only pre-tax lowers tax', () => {
	const s = E.setSplit(plan({}, { kPct: 10, matchRate: 50, matchUpTo: 6 }), 0, 'roth', 4000);
	const r = E.compute(s),
		[me] = r.people;
	near(me.kRoth, 4000);
	near(me.kTrad, 6000);
	near(me.k, 10000);
	near(me.match, 3000);
	near(r.federal, run({}, { kPct: 6 }).federal);
	near(E.compute(E.setSplit(s, 0, 'trad', 2500)).people[0].kRoth, 7500);
	near(E.compute(E.setSplit(s, 0, 'share', 25)).people[0].kRoth, 2500);
	assert.equal(E.setSplit(s, 0, 'roth', 1e9).persons[0].rothShare, 100, 'one side cannot be more than the total');
	const more = E.compute(E.setContribution(s, 0, 'kPct', 'percent', 20)).people[0];
	near(more.kRoth, 8000, 0.01, 'the split holds when the total changes');
	const empty = plan();
	assert.equal(E.setSplit(empty, 0, 'roth', 500), empty);
});

test('Roth money already in the split counts toward a required Roth catch-up', () => {
	const roth = (rothShare) => run({}, { salary: 300000, age: 50, kPct: 100, rothShare }).people[0].kRoth;
	near(roth(0), 8500);
	near(roth(10), 8500);
	near(roth(50), 17000);
});
