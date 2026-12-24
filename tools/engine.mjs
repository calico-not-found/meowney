// The modules under test, plus helpers for building test plans.
import assert from 'node:assert/strict';
import * as taxData from '../src/tax-data.js';
import * as calculate from '../src/calculate.js';
import * as inputs from '../src/inputs.js';
import * as planning from '../src/plan.js';
import * as budget from '../src/budget.js';
import * as insights from '../src/insights.js';
import * as transfer from '../src/transfer.js';
import { readSaved } from '../src/storage.js';

export const E = { ...taxData, ...calculate, ...inputs, ...planning, ...budget, ...insights, ...transfer, readSaved };

// A plain plan: no state tax, 2027, single, $100k, no contributions or deductions.
export const plan = (top = {}, me = {}, spouse = {}) => ({
	...E.DEFAULTS,
	year: 2027, // fixed, so adding a tax year doesn't change expected results
	state: 'other',
	pretaxMo: 0,
	...top,
	persons: [
		{ ...E.DEFAULTS.persons[0], salary: 100000, kPct: 0, iraPct: 0, ...me },
		{ ...E.DEFAULTS.persons[1], ...spouse }
	]
});
export const run = (...args) => E.compute(plan(...args));
export const near = (actual, expected, tolerance = 0.01, label = '') =>
	assert.ok(Math.abs(actual - expected) <= tolerance, `${label} got ${actual}, expected ${expected}`);

// Repeatable random numbers, so a failure can be reproduced.
export function random(seed) {
	const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	return { next, pick: (list) => list[Math.floor(next() * list.length)] };
}
export function randomPlan({ next, pick }) {
	const person = () => ({
		salary: Math.round(pick([0, 30000, 90000, 200000, 600000]) * next()),
		age: pick([25, 50, 55, 61, 65, 70]),
		plan: next() < 0.8,
		kPct: 100 * next(),
		rothShare: pick([0, 40, 100]),
		matchRate: pick([0, 50, 100]),
		matchUpTo: pick([0, 4, 6]),
		planType: pick(['401k', '403b']),
		employerPct: pick([0, 0, 5, 30]),
		service15: pick([0, 0, 3000]),
		afterTax: next() < 0.3,
		afterPct: 30 * next(),
		iraPct: 20 * next(),
		iraBalance: pick([0, 50000]),
		iraType: pick(['roth', 'trad', 'backdoor'])
	});
	return {
		...E.DEFAULTS,
		year: pick(E.RULES.year.choices),
		status: pick(E.RULES.status.choices),
		state: pick(E.RULES.state.choices),
		kids: pick([0, 0, 1, 3]),
		kidsUnder13: pick([0, 1]),
		statePct: pick([0, 4]),
		hsaCover: pick(['none', 'self', 'family']),
		hsaPct: 10 * next(),
		hsaEmployer: pick([0, 1000]),
		hsaMonths: pick([1, 6, 12]),
		hsaVia: pick(['paycheck', 'bank']),
		hsaSpouse: next() < 0.5,
		fsaHealth: pick([0, 2000]),
		fsaCare: pick([0, 7500]),
		pretaxMo: pick([0, 200]),
		posttaxMo: pick([0, 50]),
		needsTotal: pick([0, 1000]),
		savingsTotal: pick([0, 333.33]),
		persons: [person(), person()]
	};
}
