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

for (const [name, top, me, expected] of [
	['no income tax in Texas', { state: 'TX' }, {}, 0],
	['Pennsylvania taxes 401(k) money', { state: 'PA' }, { kPct: 10 }, 3070],
	['California taxes HSA money', { state: 'CA', hsaCover: 'self', hsaPct: 100 }, {}, 4910.86],
	[
		'New Jersey taxes premiums but not 401(k) money',
		{ state: 'NJ', pretaxMo: 500 },
		{ salary: 60000, kPct: 10 },
		1436.4
	],
	['North Carolina 2026 rate', { state: 'NC', year: 2026 }, { salary: 80000 }, 2683.28],
	['North Carolina 2027 cut', { state: 'NC' }, { salary: 80000 }, 2347.03],
	['South Carolina deduction phases out', { state: 'SC' }, { salary: 60000 }, 1662.68],
	['Wisconsin sliding deduction', { state: 'WI' }, { salary: 60000 }, 2069.59],
	['Alabama deducts federal tax', { state: 'AL' }, { salary: 50000 }, 2072.4],
	['Oregon caps its federal tax deduction', { state: 'OR' }, {}, 7176.63],
	['Utah credit phases out', { state: 'UT' }, { salary: 60000 }, 2217.23],
	['Connecticut exemption is gone by $50k', { state: 'CT' }, { salary: 50000 }, 2000],
	['South Carolina deduction phases out, joint', { state: 'SC', status: 'mfj' }, {}, 2965.18],
	['Wisconsin sliding deduction, joint', { state: 'WI', status: 'mfj' }, { salary: 60000 }, 1529.69],
	['Connecticut exemption phases out, joint', { state: 'CT', status: 'mfj' }, { salary: 60000 }, 1660],
	['Oregon federal deduction phases out, joint', { state: 'OR', status: 'mfj' }, { salary: 270000 }, 21708.07],
	['Missouri deducts 25% of federal tax at $40k', { state: 'MO' }, { salary: 40000 }, 889.18],
	['Missouri deducts 5% of federal tax at $120k', { state: 'MO' }, { salary: 120000 }, 4638.54],
	['Indiana 2027 rate applies to joint filers', { state: 'IN', status: 'mfj' }, {}, 2842],
	['Georgia exemption per child', { state: 'GA', kids: 2 }, { salary: 50000 }, 1497],
	['Arizona credit per child', { state: 'AZ', kids: 2 }, { salary: 50000 }, 841.25],
	['California joint, two children', { state: 'CA', status: 'mfj', kids: 2 }, { salary: 150000 }, 4348.24],
	['California head of household', { state: 'CA', status: 'hoh', kids: 2 }, { salary: 85000 }, 536.05],
	['Hawaii 2027', { state: 'HI' }, { salary: 85000 }, 4151.23],
	['Hawaii 2026 head of household', { state: 'HI', year: 2026, status: 'hoh' }, { salary: 85000 }, 3798.43],
	['Ohio adds a flat $332', { state: 'OH' }, {}, 2299.63],
	['Ohio charges nothing below its threshold', { state: 'OH' }, { salary: 28000 }, 0],
	['New Mexico skips the first child', { state: 'NM', status: 'mfj', kids: 2 }, {}, 2340.6],
	['Head of household uses the larger federal deduction', { state: 'CO', status: 'hoh' }, {}, 3303.3],
	['Maryland with 3.2% county tax', { state: 'MD', localPct: 3.2 }, { salary: 50000 }, 3401.78]
])
	test(`state tax: ${name}`, () => near(run(top, me).state, expected));

test('state disability and leave programs respect their wage caps', () => {
	const at = (state, salary, year = 2027) => run({ state, year }, { salary }).programs;
	near(at('CA', 300000), 4200);
	near(at('NY', 300000), 483.01, 0.05);
	near(at('AK', 100000), 271);
	near(at('OR', 100000), 700);
	near(at('NJ', 200000), 1047.28);
	near(at('RI', 200000), 1200);
	assert.equal(at('MD', 100000, 2026), 0);
	near(at('MD', 100000), 450);
});

test('tax tables are well formed', () => {
	const tables = Object.entries(E.STATES).flatMap(([year, states]) =>
		Object.entries(states).flatMap(([k, s]) => [
			[`${year} ${k}`, s.s],
			[`${year} ${k}`, s.j],
			[`${year} ${k}`, s.h]
		])
	);
	for (const Y of Object.values(E.FED))
		for (const starts of Object.values(Y.starts)) tables.push(['federal', starts.map((b, i) => [b, E.RATES[i]])]);
	for (const [k, rows] of tables)
		(rows || []).forEach(([start, rate], i) => {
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
		assert.equal(Object.keys(E.STATES[year] ?? {}).length, 51, `states ${year}`);
		assert.deepEqual(Object.keys(E.STATES[year]), E.RULES.state.choices);
		assert.ok(E.PROGRAMS[year], `leave programs ${year}`);
	}
});

test('state changes apply from their year on, without touching the year before', () => {
	// North Carolina: ($100,000 - $12,750) at 3.99%, then 3.49%. California did not change.
	near(run({ state: 'NC', year: 2026 }).state, 3481.28);
	near(run({ state: 'NC', year: 2027 }).state, 3045.03);
	near(run({ state: 'CA', year: 2026 }).state, run({ state: 'CA', year: 2027 }).state);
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
			r.net + r.federal + r.state + r.fica + r.programs + r.k + r.after + r.ira + r.hsa + r.pretax + r.posttax,
			r.gross,
			0.01,
			JSON.stringify(s)
		);
		for (const key of ['federal', 'state', 'fica', 'programs', 'k', 'ira', 'hsa', 'match']) assert.ok(r[key] >= 0, key);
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

test('state deductions that shrink with income: whole below the range, gone above it', () => {
	const at = (state, salary) => run({ state }, { salary }).state;
	near(at('WI', 15000), 11.9); // (15,000 - 13,960 - 700) at 3.5%
	near(at('WI', 200000), 9959.36);
	near(at('SC', 30000), 298.5);
	near(at('CT', 20000), 100);
	near(at('CT', 200000), 10750);
	near(at('UT', 200000), 8900);
});

test('the senior deduction shrinks to zero, not below', () => {
	near(run({}, { age: 70, salary: 300000 }).federal, 66211.5);
});

test('credits and paystub corrections never make a tax negative', () => {
	assert.equal(run({ state: 'AZ', kids: 5 }, { salary: 10000 }).state, 0);
	const r = run({ state: 'CA', adj: { federal: -1e6, state: -1e6 } });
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
	assert.deepEqual(refund({}, { salary: 10000 }), { child: 0, earned: 685 });
	const nothing = { child: 0, earned: 0 };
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

test('unused credits do not reduce local tax or a paystub correction', () => {
	// Arizona: 10,000 - 8,350 deduction = 1,650, taxed 2% locally. The child credits only cover state tax.
	near(run({ state: 'AZ', kids: 5, localPct: 2 }, { salary: 10000 }).state, 33);
	assert.equal(run({ kids: 5, adj: { federal: 300, state: 0 } }, { salary: 30000 }).federal, 300);
});

test("New Mexico's child exemption skips the first child and never adds income", () => {
	const tax = (kids) => run({ state: 'NM', kids }, { salary: 50000 }).state;
	near(tax(0), 1161.2); // 33,400 taxable: 82.50 + 352 + 726.70
	assert.equal(tax(1), tax(0));
	near(tax(2), 989.2); // 4,000 less at 4.3%
});
