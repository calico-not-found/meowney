// The default plan, and the rules every input must obey.
import { FED, FIXED, STATES } from './tax-data.js';

const categories = (group, names) => names.map((name) => ({ group, name, amount: 0 }));

const YEARS = Object.keys(FED).map(Number);

export const DEFAULTS = {
	year: Math.max(...YEARS),
	status: 'single',
	state: 'MA',
	kids: 0,
	kidsUnder13: 0,
	statePct: 0,
	floor: 3500,
	hsaCover: 'none',
	hsaPct: 0,
	hsaEmployer: 0,
	hsaMonths: 12,
	hsaVia: 'paycheck',
	hsaSpouse: false,
	fsaHealth: 0,
	fsaCare: 0,
	pretaxMo: 150,
	posttaxMo: 0,
	// Budget totals someone typed. 0 means: add up the categories.
	needsTotal: 0,
	wantsTotal: 0,
	savingsTotal: 0,
	retireAge: 65,
	nestEgg: 0,
	returnPct: 5,
	adj: { federal: 0, state: 0 },
	budget: [
		...categories('needs', ['Rent or mortgage', 'Utilities', 'Groceries', 'Transportation', 'Insurance', 'Health']),
		...categories('wants', ['Eating out', 'Fun', 'Shopping', 'Subscriptions', 'Travel']),
		...categories('savings', ['Emergency fund', 'Extra debt payments'])
	],
	persons: [
		{
			salary: 85000,
			age: 30,
			plan: true,
			planType: '401k',
			kPct: 10,
			rothShare: 0,
			matchRate: 50,
			matchUpTo: 6,
			employerPct: 0,
			service15: 0,
			afterTax: false,
			afterPct: 0,
			iraPct: 5,
			iraType: 'roth',
			iraBalance: 0
		},
		{
			salary: 0,
			age: 30,
			plan: false,
			planType: '401k',
			kPct: 0,
			rothShare: 0,
			matchRate: 0,
			matchUpTo: 0,
			employerPct: 0,
			service15: 0,
			afterTax: false,
			afterPct: 0,
			iraPct: 0,
			iraType: 'roth',
			iraBalance: 0
		}
	]
};

// The only rules for what a setting may hold. Typed fields, paystubs and saved data all pass through them.
export const MAX_MONEY = 1e8;
const money = { min: 0, max: MAX_MONEY },
	percent = { min: 0, max: 100 };
export const RULES = {
	year: { choices: YEARS },
	status: { choices: ['single', 'mfj', 'mfs', 'hoh'] },
	state: { choices: Object.keys(STATES[YEARS[0]]) },
	hsaCover: { choices: ['none', 'self', 'family'] },
	iraType: { choices: ['trad', 'roth', 'backdoor'] },
	kids: { min: 0, max: 12, whole: true },
	age: { min: 16, max: 100, whole: true },
	kidsUnder13: { min: 0, max: 12, whole: true },
	statePct: { min: 0, max: 15 },
	salary: money,
	floor: money,
	fsaHealth: money,
	fsaCare: money,
	pretaxMo: money,
	posttaxMo: money,
	needsTotal: money,
	wantsTotal: money,
	savingsTotal: money,
	retireAge: { min: 30, max: 100, whole: true },
	nestEgg: money,
	returnPct: { min: 0, max: 12 },
	hsaPct: percent,
	hsaEmployer: money,
	hsaMonths: { min: 1, max: 12, whole: true },
	hsaVia: { choices: ['paycheck', 'bank'] },
	hsaSpouse: { flag: true },
	kPct: percent,
	// Percent of the 401(k) money that goes in as Roth. The rest is pre-tax.
	rothShare: percent,
	afterPct: percent,
	iraPct: percent,
	matchUpTo: percent,
	// Employer money that doesn't depend on what the person puts in.
	employerPct: percent,
	// Extra 403(b) room from the 15-year rule. It depends on past contributions, so people enter what their plan allows.
	service15: { min: 0, max: FIXED.service15 },
	matchRate: { min: 0, max: 200 },
	iraBalance: money,
	plan: { flag: true },
	planType: { choices: ['401k', '403b'] },
	afterTax: { flag: true },
	group: { choices: ['needs', 'wants', 'savings'] },
	name: { maxLength: 40 },
	amount: money,
	federal: { min: -MAX_MONEY, max: MAX_MONEY },
	stateAdj: { min: -MAX_MONEY, max: MAX_MONEY }
};
export const MAX_CATEGORIES = 60;
// Control characters, plus invisible ones that can hide or reorder text.
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// Wrong type or unknown choice: use the fallback. Number out of range: move it to the nearest allowed value.
export function cleanValue(rule, value, fallback) {
	if (rule.choices) return rule.choices.includes(value) ? value : fallback;
	if (rule.flag) return typeof value === 'boolean' ? value : fallback;
	if (rule.maxLength) {
		if (typeof value !== 'string') return fallback;
		return Array.from(value.slice(0, 1000).replace(HIDDEN_CHARACTERS, '')).slice(0, rule.maxLength).join('');
	}
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	const n = Math.min(rule.max, Math.max(rule.min, value));
	return rule.whole ? Math.floor(n) : n;
}
// Text from a number box. Blank or unreadable text counts as zero.
export function parseNumber(text) {
	const n = String(text).trim() === '' ? 0 : Number(text);
	return Number.isFinite(n) ? n : 0;
}
// Earlier versions had every state. Those plans now use 'other', where people enter their own rate.
export const droppedState = (raw) =>
	/^[A-Z]{2}$/.test(raw?.state) && !RULES.state.choices.includes(raw.state) ? raw.state : null;
// Earlier versions made the whole 401(k) either Roth or pre-tax.
const splitFromType = (person) =>
	person.rothShare === undefined && person.kType === 'roth' ? { ...person, rothShare: 100 } : person;
// Rebuild a plan from known fields only, so nothing unexpected gets past this point.
export function cleanState(raw) {
	const obj = (v) => (v && typeof v === 'object' ? v : {});
	const group = (model, value) =>
		Object.fromEntries(Object.keys(model).map((key) => [key, cleanValue(RULES[key], obj(value)[key], model[key])]));
	const { adj, persons, budget, ...top } = DEFAULTS,
		saved = obj(raw),
		savedAdj = obj(saved.adj),
		savedPersons = Array.isArray(saved.persons) ? saved.persons : [];
	const moved = droppedState(saved);
	return {
		...group(top, moved ? { ...saved, state: 'other' } : saved),
		adj: {
			federal: cleanValue(RULES.federal, savedAdj.federal, 0),
			state: moved ? 0 : cleanValue(RULES.stateAdj, savedAdj.state, 0)
		},
		budget: Array.isArray(saved.budget)
			? saved.budget.slice(0, MAX_CATEGORIES).map((item) => group({ group: 'needs', name: '', amount: 0 }, item))
			: budget,
		persons: persons.map((p, i) => group(p, splitFromType(obj(savedPersons[i]))))
	};
}

const PAY_PERIODS = [12, 24, 26, 52];
export function cleanStub(raw) {
	const amount = (key) => cleanValue(money, raw[key], 0);
	return {
		freq: cleanValue({ choices: PAY_PERIODS }, raw.freq, 26),
		gross: amount('gross'),
		fed: amount('fed'),
		state: amount('state'),
		k: amount('k'),
		after: amount('after'),
		hsa: amount('hsa'),
		pre: amount('pre'),
		post: amount('post')
	};
}
// Returns null, or why the paystub can't be used.
export function stubProblem(stub) {
	if (!(stub.gross > 0)) return 'no-gross';
	if (stub.gross * stub.freq > MAX_MONEY) return 'too-large';
	const deductions = stub.fed + stub.state + stub.k + stub.after + stub.hsa + stub.pre + stub.post;
	return deductions > stub.gross + 0.005 ? 'over-gross' : null;
}
