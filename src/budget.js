// The monthly budget: categories in three groups, compared with the 50/30/20 guideline.
import { MAX_CATEGORIES, RULES, cleanValue } from './inputs.js';

// Share of after-tax pay. Retirement money already taken from the paycheck counts toward savings.
export const TARGETS = { needs: 0.5, wants: 0.3, savings: 0.2 };

export const setCategory = (s, index, key, value) => ({
	...s,
	budget: s.budget.map((item, i) => (i === index ? { ...item, [key]: cleanValue(RULES[key], value, item[key]) } : item))
});
export const addCategory = (s, group) =>
	s.budget.length >= MAX_CATEGORIES ? s : { ...s, budget: [...s.budget, { group, name: '', amount: 0 }] };
export const removeCategory = (s, index) => ({ ...s, budget: s.budget.filter((_, i) => i !== index) });

// Monthly totals. r is the result of compute().
export function budgetSummary(s, r) {
	const takeHome = r.net / 12,
		fromPay = r.saved / 12,
		afterTax = Math.max(0, takeHome + fromPay);
	const groups = Object.keys(TARGETS).map((group) => ({
		group,
		planned: s.budget.reduce((total, item) => total + (item.group === group ? item.amount : 0), 0),
		fromPay: group === 'savings' ? fromPay : 0,
		target: afterTax * TARGETS[group]
	}));
	const planned = groups.reduce((total, g) => total + g.planned, 0);
	return { groups, planned, takeHome, left: takeHome - planned };
}
