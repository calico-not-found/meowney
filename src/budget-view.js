// Draws the budget and reports edits. Category names are typed by people, so they are only ever set as values.
import { parseNumber } from './inputs.js';
import { addCategory, budgetSummary, removeCategory, setCategory } from './budget.js';
import { $, setValue, usd } from './page.js';

const GROUPS = {
	needs: {
		title: 'Needs',
		hint: 'Things you must pay. Leave out health premiums taken from your paycheck, and costs your FSA pays.'
	},
	wants: { title: 'Wants', hint: 'Nice to have' },
	savings: { title: 'Savings', hint: 'On top of what your paycheck already saves' }
};
const row = (index) => `<div class="category" data-row="${index}">
	<input type="text" maxlength="40" placeholder="Name this category" aria-label="Category name" data-category="${index}" data-field="name" />
	<label>$<input type="number" min="0" step="10" aria-label="Amount a month" data-category="${index}" data-field="amount" /></label>
	<button class="remove" data-remove="${index}" aria-label="Remove category">×</button>
</div>`;

let drawn = '';
export function renderBudget(s, r) {
	// Rebuild rows only when categories are added or removed, so typing never loses its place.
	const layout = s.budget.map((item) => item.group).join();
	if (layout !== drawn || !$('budget').children.length) {
		drawn = layout;
		$('budget').innerHTML = Object.entries(GROUPS)
			.map(([group, { title, hint }]) => {
				const rows = s.budget.map((item, i) => (item.group === group ? row(i) : '')).join('');
				return `<div class="budget-group"><div class="top"><h3>${title}</h3><span class="num" id="total-${group}"></span></div>
					<small>${hint}</small><div class="meter"><i class="${group}" id="meter-${group}"></i></div><small id="target-${group}"></small>
					${rows}<button class="link" data-add="${group}">Add a category</button></div>`;
			})
			.join('');
	}
	s.budget.forEach((item, i) => {
		const [name, amount] = $('budget').querySelectorAll(`[data-category="${i}"]`);
		setValue(name, item.name);
		setValue(amount, +item.amount.toFixed(2) || '');
	});

	const { groups, planned, left, takeHome } = budgetSummary(s, r);
	for (const { group, planned: amount, fromPay, target } of groups) {
		const total = amount + fromPay;
		$('total-' + group).textContent = usd(total);
		$('meter-' + group).style.width = (target > 0 ? Math.min(100, (total / target) * 100) : 0) + '%';
		$('meter-' + group).classList.toggle('over', group !== 'savings' && total > target + 0.5);
		$('target-' + group).textContent =
			(fromPay > 0 ? `Includes ${usd(fromPay)} from your paycheck. ` : '') +
			`Guideline: ${group === 'savings' ? 'at least' : 'up to'} ${usd(target)}.`;
	}
	$('budgetLeft').textContent = usd(left);
	$('budgetPeek').textContent = left < 0 ? `${usd(-left)} over` : `${usd(left)} left`;
	$('budgetSub').textContent =
		planned === 0
			? 'Enter what you spend in a typical month.'
			: left < 0
				? `You've planned ${usd(-left)} more than your ${usd(takeHome)} take-home.`
				: `left to plan, out of ${usd(takeHome)} take-home`;
	$('budgetCard').classList.toggle('over', left < 0);
	$('budgetToFloor').disabled = planned === 0;
}

// Each handler returns the changed plan, or null if the event wasn't about the budget.
export function budgetInput(s, el) {
	const { category, field } = el.dataset;
	if (category === undefined) return null;
	return setCategory(s, +category, field, field === 'amount' ? parseNumber(el.value) : el.value);
}
export function budgetClick(s, r, el) {
	const { add, remove } = el.dataset;
	if (add) return addCategory(s, add);
	if (remove !== undefined) return removeCategory(s, +remove);
	if (el.id === 'budgetToFloor') return { ...s, floor: budgetSummary(s, r).planned };
	return null;
}
