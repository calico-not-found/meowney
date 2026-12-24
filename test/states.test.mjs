// Expected amounts are worked out by hand from Mass. General Laws c. 62 and Oklahoma's 2026 Form 511 instructions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, run } from '../tools/engine.mjs';

const MA = (top, me, spouse) => run({ state: 'MA', ...top }, me, spouse);
const OK = (top, me, spouse) => run({ state: 'OK', ...top }, me, spouse);

for (const [name, r, expected] of [
	// 5% after a $4,400 exemption and $2,000 of Social Security and Medicare
	['single', MA(), 4680],
	['married filing separately', MA({ status: 'mfs' }), 4680],
	['head of household, two children under 13', MA({ status: 'hoh', kids: 2, kidsUnder13: 2 }, { salary: 85000 }), 2830],
	['only children under 13 get the credit', MA({ status: 'hoh', kids: 2, kidsUnder13: 1 }, { salary: 85000 }), 3270],
	['joint, one earner', MA({ status: 'mfj' }, { salary: 150000 }), 6960],
	['joint, two earners each deduct payroll tax', MA({ status: 'mfj' }, { salary: 75000 }, { salary: 75000 }), 6860],
	['age 65', MA({}, { age: 65 }), 4645],
	['401(k) money is not taxed', MA({}, { kPct: 10 }), 4180],
	['surtax above the threshold', MA({ year: 2026 }, { salary: 1500000 }), 90114],
	['no tax at 8,000', MA({}, { salary: 8000 }), 0],
	['at most 10% of income over 8,000', MA({}, { salary: 10000 }), 200],
	['no low-income cap when married filing separately', MA({ status: 'mfs' }, { salary: 10000 }), 241.75],
	['joint with a child: no tax at 17,400', MA({ status: 'mfj', kids: 1 }, { salary: 17400 }), 0],
	['joint with a child: 10% just above it', MA({ status: 'mfj', kids: 1 }, { salary: 17500 }), 10]
])
	test(`Massachusetts: ${name}`, () => near(r.state, expected));

test('Massachusetts taxes traditional IRA contributions', () => {
	const none = { salary: 80000, plan: false };
	near(MA({}, { ...none, iraType: 'trad', iraPct: 5 }).state, MA({}, none).state);
});

test('Massachusetts pays out unused child credits and 40% of the federal earned income credit', () => {
	const r = MA({ status: 'mfj', kids: 1, kidsUnder13: 1 }, { salary: 17400 });
	near(r.refund.state, 440 + 1829.2);
	const separate = MA({ status: 'mfs', kids: 1, kidsUnder13: 1 }, { salary: 17400 });
	assert.equal(separate.refund.state, 0);
});

test('Massachusetts paid leave stops at the Social Security wage cap', () => {
	near(MA().programs, 460);
	near(MA({}, { salary: 300000 }).programs, 884.58);
	assert.equal(OK().programs, 0);
});

for (const [name, r, expected, tolerance] of [
	['single', OK(), 3954.5],
	// The printed tax table rounds to whole dollars: taxable income of 29,325.
	['single, tax table', OK({}, { salary: 36675 }), 1105, 0.5],
	['joint, tax table', OK({ status: 'mfj' }, { salary: 44025 }), 890, 0.5],
	['head of household uses the joint brackets', OK({ status: 'hoh', kids: 2 }, { salary: 85000 }), 2609.75],
	['child credit at 100,000', OK({ status: 'hoh', kids: 1 }), 3444.75],
	['no child credit above 100,000', OK({ status: 'hoh', kids: 1 }, { salary: 100001 }), 3559.8],
	['extra exemption at 65 up to 15,000', OK({}, { salary: 15000, age: 65 }), 90],
	['no extra exemption above 15,000', OK({}, { salary: 15001, age: 65 }), 129.55],
	['no extra exemption at 64', OK({}, { salary: 15000, age: 64 }), 129.5],
	['401(k) money is not taxed', OK({}, { kPct: 10 }), 3504.5]
])
	test(`Oklahoma: ${name}`, () => near(r.state, expected, tolerance));

test('Oklahoma pays 5% of the 2020 federal earned income credit', () => {
	const refund = (salary) => OK({ status: 'hoh', kids: 1 }, { salary }).refund.state;
	near(refund(10540), 179.2);
	near(refund(30000), 93.94); // 3,584 x (41,756 - 30,000) / (41,756 - 19,330) x 5%
	assert.equal(refund(41756), 0);
});

test('another state uses the entered rate on pay after pre-tax contributions', () => {
	near(run({ statePct: 4 }, { kPct: 10 }).state, 3600);
	assert.equal(run().state, 0);
	near(MA({ statePct: 4 }).state, 4680, 0.01, 'ignored elsewhere');
});

test('plans for a state that was removed ask for a rate instead of using the wrong state', () => {
	const old = { ...plan({ state: 'CA' }), adj: { federal: 100, state: 50 } };
	for (const read of [E.fromFile(E.toFile(old)), E.readSaved(JSON.stringify(old))]) {
		assert.equal(read.oldState, 'CA');
		assert.equal(read.plan.state, 'other');
		assert.deepEqual(read.plan.adj, { federal: 100, state: 0 });
	}
	assert.equal(E.fromFile(E.toFile(plan({ state: 'OK' }))).oldState, undefined);
});

test('Massachusetts: owing tax never turns into a negative refund', () => {
	assert.equal(MA().refund.state, 0);
});

test("Oklahoma's child credit counts the part of the federal credit that is paid out", () => {
	// 18,650 taxable: 218.50 + 191.25, less 5% of the full 2,300
	near(OK({ status: 'hoh', kids: 1 }, { salary: 30000 }).state, 294.75);
});

test("Oklahoma's extra exemption at 65 ignores Roth conversions when checking income", () => {
	const r = OK({}, { salary: 14500, age: 65, iraType: 'backdoor', iraPct: 10, iraBalance: 13050 });
	near(r.converted, 1305);
	near(r.state, 120.73); // 15,805 - 6,350 - 2,000 = 7,455 taxable
});
