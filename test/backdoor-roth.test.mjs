// Both kinds of backdoor Roth: a converted IRA, and after-tax 401(k) money ("mega").
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, run } from '../tools/engine.mjs';

const me = (...args) => run(...args).people[0];
const backdoor = { salary: 300000, iraType: 'backdoor', iraPct: 100 };
const mega = { afterTax: true, afterPct: 100, matchUpTo: 0 };

test('backdoor Roth IRA works at any income, with the normal limit by age', () => {
	assert.equal(me({}, { ...backdoor, iraType: 'roth' }).ira, 0);
	assert.equal(me({}, backdoor).ira, 7500);
	assert.equal(me({}, { ...backdoor, age: 50 }).ira, 8600);
});

test('a clean backdoor conversion adds no tax and gives no deduction', () => {
	const without = run({ state: 'CA' }, { ...backdoor, iraPct: 0 }),
		with_ = run({ state: 'CA' }, backdoor);
	near(with_.taxes, without.taxes);
	near(without.net - with_.net, 7500);
});

test('existing pre-tax IRA money makes a matching share of the conversion taxable', () => {
	// $22,500 pre-tax + $7,500 new = 75% taxable, at the 35% federal bracket.
	const old = { ...backdoor, iraBalance: 22500 };
	near(me({}, old).converted, 5625);
	near(run({}, old).federal - run({}, backdoor).federal, 1968.75);
	near(run({ state: 'NC' }, old).state - run({ state: 'NC' }, backdoor).state, 196.31);
	near(run({}, old).fica, run({}, backdoor).fica, 0.01, 'conversions are not wages');
});

test('an old IRA balance only matters for a backdoor conversion', () => {
	for (const iraType of ['roth', 'trad']) assert.equal(me({}, { iraType, iraPct: 5, iraBalance: 50000 }).converted, 0);
	assert.equal(me({}, { ...backdoor, iraPct: 0, iraBalance: 50000 }).converted, 0);
});

test('converted money does not count toward the Roth income test', () => {
	const r = run(
		{ status: 'mfj' },
		{ salary: 248000, iraType: 'backdoor', iraPct: 3, iraBalance: 1e6 },
		{ iraPct: 100 }
	);
	assert.ok(r.converted > 7000);
	assert.equal(r.people[1].rothLimit, 7500);
});

test('after-tax 401(k) room is what the employee and employer leave of the total cap', () => {
	near(me({}, { ...mega, salary: 200000, kPct: 100 }).after, 49500);
	near(me({}, { ...mega, salary: 200000, kPct: 100, matchUpTo: 6 }).after, 43500);
	near(me({ year: 2026 }, { ...mega, salary: 200000, kPct: 100 }).after, 47500);
	near(me({}, { ...mega, salary: 200000, kPct: 0 }).after, 75000);
});

test('catch-up money sits outside the total cap', () => {
	near(me({}, { ...mega, salary: 200000, age: 55, kPct: 100 }).after, 49500);
});

test('total 401(k) money can never exceed pay', () => {
	const p = me({}, { ...mega, salary: 40000, kPct: 50, matchUpTo: 6 });
	near(p.k + p.match + p.after, 40000);
	const older = me({}, { ...mega, salary: 40000, age: 61, kPct: 100 });
	assert.ok(older.k + older.after <= 40000);
});

test('after-tax money needs a plan that allows it, and gives no tax break', () => {
	assert.equal(me({}, { ...mega, afterTax: false }).after, 0);
	assert.equal(me({}, { ...mega, plan: false }).after, 0);
	near(run({}, { ...mega, afterPct: 10 }).taxes, run().taxes);
});

test('filling accounts reaches after-tax money last', () => {
	const s = plan({}, { ...mega, salary: 250000, iraType: 'backdoor' });
	for (let floor = 4000; floor < 15000; floor += 250) {
		const p = E.compute(E.fillAccounts(s, floor).state).people[0];
		if (p.after > 1) assert.ok(p.k > 25499 && p.ira > 7499, `at ${floor}`);
	}
	const all = E.compute(E.fillAccounts(s, 0).state);
	assert.ok(E.isFull(all));
	near(all.after, 49500);
});

test('a paystub showing after-tax 401(k) money turns the account on', () => {
	const stub = E.cleanStub({ freq: 26, gross: 6000, k: 600, after: 300 });
	const { state } = E.applyPaystub(plan({}, { plan: false }), stub);
	near(E.compute(state).after, 7800);
	assert.equal(E.stubProblem(E.cleanStub({ freq: 26, gross: 1000, after: 1001 })), 'over-gross');
});
