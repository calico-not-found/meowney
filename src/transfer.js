// Turns a plan into files and back. Imported files may come from anyone, so nothing in them is trusted.
import { cleanState, droppedState } from './inputs.js';
import { compute, planName } from './calculate.js';
import { budgetSummary } from './budget.js';

const FORMAT = 'meowney-plan',
	VERSION = 1;
export const MAX_IMPORT_BYTES = 100_000;

export const toFile = (s) => JSON.stringify({ format: FORMAT, version: VERSION, plan: s }, null, 2) + '\n';

// oldYear and oldState are set when the plan used a tax year or state this version doesn't have.
export function readPlan(raw) {
	const plan = cleanState(raw),
		oldState = droppedState(raw),
		{ year } = raw;
	return {
		plan,
		...(Number.isInteger(year) && year !== plan.year && { oldYear: year }),
		...(oldState && { oldState })
	};
}

// Returns the same, or { problem } saying why the file can't be used.
export function fromFile(text) {
	let file;
	if (text.length > MAX_IMPORT_BYTES) return { problem: 'too-large' };
	try {
		file = JSON.parse(text);
	} catch {
		return { problem: 'not-a-plan' };
	}
	if (file?.format !== FORMAT || !file.plan || typeof file.plan !== 'object') return { problem: 'not-a-plan' };
	if (file.version !== VERSION) return { problem: 'other-version' };
	return readPlan(file.plan);
}

// Quotes every cell, and stops spreadsheets from running a category name as a formula.
const cell = (value) => {
	const text = typeof value === 'number' ? value.toFixed(2) : /^\s*[=+\-@]/.test(value) ? "'" + value : value;
	return `"${text.replaceAll('"', '""')}"`;
};
const total = (r, key) => r.people.reduce((sum, p) => sum + p[key], 0);
export function toSpreadsheet(s) {
	const r = compute(s);
	const plan = planName(r.people);
	const row = (section, name, yearly) => [section, name, yearly / 12, yearly];
	const rows = [
		['Section', 'Item', 'Monthly', 'Yearly'],
		row('Pay', 'Pay before tax', r.gross),
		row('Taxes', 'Federal income tax', r.federal),
		row('Taxes', 'Social Security and Medicare', r.fica),
		row('Taxes', 'State income tax', r.state),
		row('Taxes', 'State paid leave', r.programs),
		row('Saved from pay', 'Pre-tax ' + plan, total(r, 'kTrad')),
		row('Saved from pay', 'Roth ' + plan, total(r, 'kRoth')),
		row('Saved from pay', 'After-tax ' + plan, r.after),
		row('Saved from pay', 'IRA', r.ira),
		row('Saved from pay', 'HSA', r.hsa),
		row('Other deductions', 'Other deductions', r.other),
		row('Take-home', 'Take-home', r.net),
		...s.budget.map((item) => row('Budget: ' + item.group, item.name || 'Unnamed', item.amount * 12)),
		...budgetSummary(s, r)
			.groups.filter((g) => g.unlisted >= 0.005)
			.map((g) => row('Budget: ' + g.group, 'Not in a category', g.unlisted * 12))
	];
	return rows.map((cells) => cells.map(cell).join(',')).join('\r\n') + '\r\n';
}
