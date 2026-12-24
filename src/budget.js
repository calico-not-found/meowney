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

export const setTotal = (s, group, value) => {
	const key = group + 'Total';
	return { ...s, [key]: cleanValue(RULES[key], value, s[key]) };
};

// Monthly totals. r is the result of compute().
export function budgetSummary(s, r) {
	const takeHome = r.net / 12,
		saved = r.saved / 12,
		afterTax = Math.max(0, takeHome + saved);
	const groups = Object.keys(TARGETS).map((group) => {
		const listed = s.budget.reduce((total, item) => total + (item.group === group ? item.amount : 0), 0),
			typed = s[group + 'Total'],
			// Categories don't have to add up to the typed total, but can't be more than it.
			planned = Math.max(typed, listed);
		return {
			group,
			planned,
			unlisted: planned - listed,
			typedTooLow: typed > 0 && typed < listed,
			fromPay: group === 'savings' ? saved : 0,
			target: afterTax * TARGETS[group]
		};
	});
	const planned = groups.reduce((total, g) => total + g.planned, 0),
		left = takeHome - planned;
	return { groups, planned, takeHome, left, over: left < -0.5 };
}

// Savings become whatever needs and wants leave, in whole cents so the budget never ends up a fraction over.
export function putRestInSavings(s, r) {
	const [needs, wants] = budgetSummary(s, r).groups;
	const rest = Math.max(0, r.net / 12 - needs.planned - wants.planned);
	return setTotal(s, 'savings', Math.floor(rest * 100) / 100);
}
