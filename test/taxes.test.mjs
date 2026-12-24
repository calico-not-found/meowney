// Expected amounts are worked by hand from the published tables, not copied from the calculator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, random, randomPlan, run } from '../tools/engine.mjs';

test('federal brackets reproduce the cumulative tax printed in the IRS tables', () => {
	const printed = {
		2026: { single: 192979.25, mfj: 206583.5, hoh: 191171 },
		2027: { single: 199237.75, mfj: 213290.5, hoh: 197360, mfs: 106645.25 }
	};
	for (const [year, by] of Object.entries(printed))
		for (const [status, tax] of Object.entries(by)) {
			const starts = E.FED[year].starts[status];
			near(
				E.bracketTax(
					starts[6],
					starts.map((b, i) => [b, E.RATES[i]])
				),
				tax,
				0.51,
				`${year} ${status}`
			);
		}
});

test('federal income tax by filing status', () => {
	near(run({}, { kPct: 10 }).federal, 10689.5);
	near(run({ status: 'hoh' }, { salary: 80000 }).federal, 6244);
	near(run({ status: 'mfj' }, { salary: 150000 }, { salary: 50000 }).federal, 25779);
	near(run({ status: 'mfs' }, { salary: 60000, age: 70 }).federal, 4748, 0.01, 'mfs senior gets no bonus deduction');
});

test('traditional IRA money lowers federal tax, for one or both spouses', () => {
	const trad = { iraPct: 100, iraType: 'trad', plan: false };
	near(run({}, { salary: 80000, ...trad }).federal, 6839.5);
	near(run({ status: 'mfj' }, trad, trad).federal, 5704);
});

test('spouse pay counts only when filing jointly', () => {
	for (const status of ['single', 'mfs', 'hoh']) assert.equal(run({ status }, {}, { salary: 90000 }).gross, 100000);
	assert.equal(run({ status: 'mfj' }, {}, { salary: 90000 }).gross, 190000);
});

test('senior deductions, with the bonus shrinking above $75k', () => {
	near(run({}, { salary: 60000, age: 65 }).federal, 3980);
	near(run({}, { salary: 100000, age: 65 }).federal, 11437.5);
	near(run({ status: 'mfj' }, { salary: 160000, age: 65 }).federal, 15417);
});

test('child tax credit: phases out, and never pushes tax below zero', () => {
	const tax = (kids, salary, status = 'mfj') => run({ status, kids }, { salary }).federal;
	near(tax(0, 100000) - tax(2, 100000), 4600);
	near(tax(0, 440000) - tax(2, 440000), 2600);
	near(tax(0, 220000, 'single') - tax(1, 220000, 'single'), 1300);
	assert.equal(tax(2, 20000, 'single'), 0);
});

test('Social Security stops at the wage base; extra Medicare depends on filing status', () => {
	near(run({}, { salary: 300000 }).fica, 11922.6 + 4350 + 900);
	near(run({ status: 'mfj' }, { salary: 150000 }, { salary: 150000 }).fica, 23400);
	near(run({ status: 'mfs' }, { salary: 150000 }).fica, 11700);
});

test('payroll tax skips HSA and premiums but not 401(k) money', () => {
	near(run({}, { kPct: 20 }).fica, 7650);
	near(run({ hsaCover: 'self', hsaPct: 100 }).fica, 7305.75);
	near(run({ pretaxMo: 500 }).fica, 7191);
});

test('tax tables are well formed', () => {
	const tables = Object.entries(E.STATES).flatMap(([year, { MA, OK }]) => [
		[`${year} MA`, MA.brackets],
		[`${year} OK`, OK.single],
		[`${year} OK joint`, OK.joint]
	]);
	for (const Y of Object.values(E.FED))
		for (const starts of Object.values(Y.starts)) tables.push(['federal', starts.map((b, i) => [b, E.RATES[i]])]);
	for (const [k, rows] of tables)
		rows.forEach(([start, rate], i) => {
			assert.ok(rate > 0 && rate < 40, `${k} rate ${rate}`);
			if (i) assert.ok(start > rows[i - 1][0] && rate > rows[i - 1][1], `${k} row ${i} is out of order`);
		});
});

test('every tax year is complete', () => {
	const [first] = E.RULES.year.choices;
	assert.equal(E.DEFAULTS.year, Math.max(...E.RULES.year.choices), 'opens on the newest year');
	const shape = (Y) =>
		Object.keys(Y)
			.filter((key) => key !== 'senior')
			.sort();
	for (const year of E.RULES.year.choices) {
		assert.deepEqual(shape(E.FED[year]), shape(E.FED[first]), `federal ${year}`);
		assert.deepEqual(Object.keys(E.STATES[year]), E.RULES.state.choices);
	}
});

test('years without the senior deduction still work', () => {
	const { senior } = E.FED[2027];
	const withIt = run({}, { age: 70, salary: 60000 }).federal;
	delete E.FED[2027].senior;
	try {
		near(run({}, { age: 70, salary: 60000 }).federal - withIt, 720); // $6,000 at 12%
	} finally {
		E.FED[2027].senior = senior;
	}
});

test('earning more never lowers state tax or take-home, in any state', () => {
	for (const year of E.RULES.year.choices)
		for (const state of E.RULES.state.choices)
			for (const status of ['single', 'mfj']) {
				let last = { state: 0, net: 0 };
				for (let salary = 20000; salary <= 400000; salary += 20000) {
					const r = run({ year, state, status }, { salary });
					assert.ok(
						r.state >= last.state - 1e-6 && r.state <= salary * 0.14 && r.net > last.net,
						`${year} ${state} ${status} ${salary}`
					);
					last = r;
				}
			}
});

test('every dollar is accounted for in 3,000 random plans', () => {
	const rng = random(11);
	for (let n = 0; n < 3000; n++) {
		const s = randomPlan(rng),
			r = E.compute(s);
		near(
			r.net + r.federal + r.state + r.fica + r.programs + r.k + r.after + r.ira + r.hsa + r.pretax + r.fsa + r.posttax,
			r.gross,
			0.01,
			JSON.stringify(s)
		);
		for (const key of ['federal', 'state', 'fica', 'programs', 'k', 'ira', 'hsa', 'fsa', 'match'])
			assert.ok(r[key] >= 0, key);
	}
});

test('premiums and HSA money skip income tax and payroll tax', () => {
	const base = run();
	const premiums = run({ pretaxMo: 100 }); // $1,200 a year
	near(base.federal - premiums.federal, 264); // at 22%
	near(base.fica - premiums.fica, 91.8); // at 7.65%
	const hsa = run({ hsaCover: 'self', hsaPct: 4.5 }); // $4,500
	near(base.federal - hsa.federal, 990);
	near(base.fica - hsa.fica, 344.25);
});

test('the senior deduction shrinks to zero, not below', () => {
	near(run({}, { age: 70, salary: 300000 }).federal, 66211.5);
});

test('credits and paystub corrections never make a tax negative', () => {
	assert.equal(run({ state: 'MA', kids: 5, kidsUnder13: 5 }, { salary: 30000 }).state, 0);
	const r = run({ state: 'MA', adj: { federal: -1e6, state: -1e6 } });
	assert.deepEqual([r.federal, r.state], [0, 0]);
});

test('refundable credits: amounts, limits and who can get them', () => {
	const refund = (...args) => run(...args).refund;
	const family = refund({ status: 'mfj', kids: 2 }, { salary: 40000 });
	assert.equal(family.child, 3600);
	near(family.earned, 5902.98);
	const parent = refund({ status: 'hoh', kids: 1 }, { salary: 10000 });
	assert.equal(parent.child, 1125); // 15% of pay over $2,500
	near(parent.earned, 3400);
	assert.deepEqual(refund({}, { salary: 10000 }), { child: 0, earned: 685, state: 0 });
	const nothing = { child: 0, earned: 0, state: 0 };
	assert.deepEqual(refund({}, { salary: 10000, age: 24 }), nothing, 'under 25 without children');
	assert.deepEqual(refund({ status: 'mfs', kids: 0 }, { salary: 10000 }), nothing);
	assert.deepEqual(refund({ kids: 2 }, { salary: 0 }), nothing, 'needs earnings');
	assert.deepEqual(refund({ kids: 2 }, { salary: 150000 }), nothing, 'credit fully used against tax');
});

test('refundable credits are not counted as take-home', () => {
	const r = run({ status: 'mfj', kids: 2 }, { salary: 40000 });
	near(r.net, r.gross - r.taxes - r.saved - r.other);
	assert.equal(r.federal, 0);
});

test('the earned income credit without children covers ages 25 to 64', () => {
	const credit = (age) => run({}, { salary: 10000, age }).refund.earned;
	assert.deepEqual([24, 25, 64, 65].map(credit), [0, 685, 685, 0]);
});

test('HSA money from a bank account still counts as earnings for the earned income credit', () => {
	const credit = (hsaVia) => run({ hsaCover: 'self', hsaPct: 100, hsaVia }, { salary: 15000 }).refund.earned;
	near(credit('paycheck'), 685); // earnings of 10,500 are below the 11,210 where it starts to fade
	near(credit('bank'), 395.06); // 685 - 685 x (15,000 - 11,210) / (20,164 - 11,210)
});

test('unused credits do not reduce a paystub correction', () => {
	assert.equal(run({ kids: 5, adj: { federal: 300, state: 0 } }, { salary: 30000 }).federal, 300);
});
