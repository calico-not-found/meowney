// The budget, and moving plans in and out of files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, near, plan, random, randomPlan } from '../tools/engine.mjs';

const withBudget = (budget, ...args) => ({ ...plan(...args), budget });
const item = (group, amount, name = 'x') => ({ group, name, amount });

test('budget totals, targets and what is left', () => {
	const s = withBudget(
		[item('needs', 2000), item('needs', 500), item('wants', 800), item('savings', 300)],
		{},
		{ kPct: 10 }
	);
	const r = E.compute(s),
		b = E.budgetSummary(s, r),
		[needs, wants, savings] = b.groups;
	assert.deepEqual([needs.planned, wants.planned, savings.planned, b.planned], [2500, 800, 300, 3600]);
	near(b.left, r.net / 12 - 3600);
	near(savings.fromPay, 10000 / 12);
	near(needs.target + wants.target + savings.target, (r.net + r.saved) / 12);
	near(needs.target, (r.net + r.saved) / 24);
});

test('a typed total stands on its own, and categories only have to fit inside it', () => {
	const needs = (needsTotal, ...amounts) => {
		const s = withBudget(
			amounts.map((amount) => item('needs', amount)),
			{ needsTotal }
		);
		return E.budgetSummary(s, E.compute(s)).groups[0];
	};
	assert.deepEqual([needs(2000).planned, needs(2000).unlisted], [2000, 2000]);
	assert.deepEqual([needs(2000, 1500).planned, needs(2000, 1500).unlisted], [2000, 500]);
	const higher = needs(2000, 1500, 900);
	assert.deepEqual([higher.planned, higher.unlisted, higher.typedTooLow], [2400, 0, true]);
	assert.equal(needs(0, 1500).planned, 1500);
	assert.equal(E.setTotal(plan(), 'needs', -5).needsTotal, 0);
});

test('needs, wants and savings share one take-home', () => {
	const s = withBudget([item('savings', 200)], { needsTotal: 3000, wantsTotal: 1000 });
	const r = E.compute(s),
		takeHome = r.net / 12;
	const filled = E.putRestInSavings(s, r),
		b = E.budgetSummary(filled, r);
	near(b.groups[2].planned, takeHome - 4000);
	assert.ok(b.left >= 0 && b.left < 0.02 && !b.over);

	const more = E.setTotal(filled, 'needs', 3500);
	assert.ok(E.budgetSummary(more, r).over, 'raising needs now goes over');
	const again = E.putRestInSavings(more, r);
	near(E.budgetSummary(again, r).groups[2].planned, takeHome - 4500);

	const tooMuch = E.putRestInSavings(E.setTotal(s, 'needs', 1e6), r);
	assert.equal(E.budgetSummary(tooMuch, r).groups[2].planned, 200, 'listed savings are kept');
	assert.ok(E.budgetSummary(tooMuch, r).over);
});

test('categories can be added, renamed, changed and removed without touching others', () => {
	let s = withBudget([item('needs', 1, 'Rent'), item('wants', 2, 'Fun')]);
	s = E.addCategory(s, 'wants');
	s = E.setCategory(s, 2, 'name', '猫 treats');
	s = E.setCategory(s, 2, 'amount', 45.5);
	assert.deepEqual(s.budget[2], { group: 'wants', name: '猫 treats', amount: 45.5 });
	s = E.removeCategory(s, 0);
	assert.deepEqual(
		s.budget.map((i) => i.name),
		['Fun', '猫 treats']
	);
	assert.equal(E.setCategory(s, 0, 'amount', -5).budget[0].amount, 0);
});

test('the number of categories is limited, and an emptied budget stays empty', () => {
	let s = withBudget([]);
	for (let i = 0; i < 100; i++) s = E.addCategory(s, 'needs');
	assert.equal(s.budget.length, 60);
	assert.equal(E.cleanState({ budget: Array(500).fill(item('needs', 1)) }).budget.length, 60);
	assert.deepEqual(E.cleanState({ budget: [] }).budget, []);
});

test('names lose hidden characters and extra length, but keep any language', () => {
	const name = (value) => E.setCategory(withBudget([item('needs', 0, 'old')]), 0, 'name', value).budget[0].name;
	assert.equal(name('Caf\u202Eé\u0000\n\u200B 猫粮'), 'Café 猫粮');
	assert.equal(name('🐱'.repeat(50)), '🐱'.repeat(40));
	assert.equal(name(5), 'old');
});

test('exporting and importing gives back exactly the same plan', () => {
	const rng = random(31);
	for (let n = 0; n < 500; n++) {
		const s = E.cleanState({ ...randomPlan(rng), budget: [item('wants', rng.next() * 900, '"Quotes", <b> & 猫')] });
		assert.deepEqual(E.fromFile(E.toFile(s)), { plan: s });
	}
});

test('files that are not plans are refused', () => {
	const file = (over) => JSON.stringify({ format: 'meowney-plan', version: 1, plan: plan(), ...over });
	for (const text of [
		'',
		'hello',
		'null',
		'5',
		'[]',
		'{}',
		file({ format: 'other' }),
		file({ plan: null }),
		file({ plan: 'x' })
	])
		assert.equal(E.fromFile(text).problem, 'not-a-plan', text.slice(0, 40));
	assert.equal(E.fromFile(file({ version: 2 })).problem, 'other-version');
	assert.equal(E.fromFile(' '.repeat(100_001)).problem, 'too-large');
});

test('a tampered plan file is cleaned like any other input', () => {
	const text = `{"format":"meowney-plan","version":1,"plan":{"state":"constructor","kids":-4,"__proto__":{"polluted":1},
		"persons":[{"salary":1e300,"iraType":"<img>"}],"budget":[{"group":"<b>","name":{"a":1},"amount":"9"},null]}}`;
	const { plan: s } = E.fromFile(text);
	assert.deepEqual([s.state, s.kids, s.persons[0].salary, s.persons[0].iraType], ['MA', 0, E.MAX_MONEY, 'roth']);
	assert.deepEqual(s.budget, [
		{ group: 'needs', name: '', amount: 0 },
		{ group: 'needs', name: '', amount: 0 }
	]);
	assert.equal({}.polluted, undefined);
});

test('spreadsheet export adds up, and category names cannot become formulas', () => {
	const names = ['=HYPERLINK("http://x")', '+1', '-1', '@SUM(A1)', ' =1', 'Rent, "big" one'];
	const s = withBudget(names.map((name) => item('needs', 100, name)));
	const lines = E.toSpreadsheet(s).trimEnd().split('\r\n');
	const names_ = lines.slice(-6).map((l) => l.match(/^"Budget: needs","((?:[^"]|"")*)","100\.00","1200\.00"$/)[1]);
	for (const name of names_.slice(0, 5)) assert.equal(name[0], "'");
	assert.equal(names_[5], 'Rent, ""big"" one');
	assert.ok(
		lines.includes(`"Take-home","Take-home","${(E.compute(s).net / 12).toFixed(2)}","${E.compute(s).net.toFixed(2)}"`)
	);
});

test('paystub corrections survive export and import', () => {
	const stub = E.cleanStub({ freq: 26, gross: 4000, fed: 420, state: 170, k: 400 });
	const s = E.applyPaystub(plan({ state: 'MA' }), stub).state;
	assert.notEqual(s.adj.federal, 0);
	const back = E.fromFile(E.toFile(s)).plan;
	assert.deepEqual(back.adj, s.adj);
	assert.equal(E.compute(back).net, E.compute(s).net);
});

test('the largest plan the page allows can still be imported', () => {
	const s = E.cleanState({ ...plan(), budget: Array(60).fill(item('savings', E.MAX_MONEY, '🐱'.repeat(40))) });
	const text = E.toFile(s);
	assert.ok(Buffer.byteLength(text) < E.MAX_IMPORT_BYTES);
	assert.deepEqual(E.fromFile(text), { plan: s });
});

test('a file from before a field existed opens with the default for it', () => {
	const file = JSON.parse(E.toFile(plan({ state: 'OK' })));
	delete file.plan.budget;
	delete file.plan.retireAge;
	delete file.plan.persons[0].iraBalance;
	const { plan: s } = E.fromFile(JSON.stringify(file));
	assert.deepEqual([s.state, s.budget, s.retireAge], ['OK', E.DEFAULTS.budget, E.DEFAULTS.retireAge]);
	assert.equal(s.persons[0].iraBalance, 0);
});

test('spreadsheet rows add up to pay before tax', () => {
	const rng = random(8);
	for (let n = 0; n < 200; n++) {
		const rows = E.toSpreadsheet(randomPlan(rng)).split('\r\n').slice(1);
		let pay = 0,
			parts = 0;
		for (const line of rows.filter((l) => l && !l.startsWith('"Budget'))) {
			const [section, , , yearly] = JSON.parse(`[${line}]`);
			section === 'Pay' ? (pay += +yearly) : (parts += +yearly);
		}
		near(parts, pay, 0.1);
	}
});

test('a plan for a year this version does not have says so', () => {
	const old = JSON.parse(E.toFile(plan()));
	old.plan.year = 2019;
	const { plan: s, oldYear } = E.fromFile(JSON.stringify(old));
	assert.deepEqual([oldYear, s.year], [2019, E.DEFAULTS.year]);
});

test('saved plans load from the current and the older format, and nothing else', () => {
	const s = E.cleanState(plan({ state: 'OK' }));
	assert.deepEqual(E.readSaved(E.toFile(s)), { plan: s });
	assert.deepEqual(E.readSaved(JSON.stringify(s)), { plan: s });
	for (const text of ['', '{', 'null', '{"a":1}']) assert.equal(E.readSaved(text).problem, 'not-a-plan', text);
});

test('the spreadsheet includes money that is not in a category', () => {
	const s = withBudget([item('needs', 1500, 'Rent')], { needsTotal: 2000 });
	assert.match(E.toSpreadsheet(s), /"Budget: needs","Not in a category","500\.00","6000\.00"/);
});
