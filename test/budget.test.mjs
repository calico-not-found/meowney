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
	assert.deepEqual([s.state, s.kids, s.persons[0].salary, s.persons[0].iraType], ['CA', 0, E.MAX_MONEY, 'roth']);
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
