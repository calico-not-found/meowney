// Draws the budget and reports edits. Category names are typed by people, so they are only ever set as values.
import { parseNumber } from './inputs.js';
import { addCategory, budgetSummary, putRestInSavings, removeCategory, setCategory, setTotal } from './budget.js';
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
				return `<div class="budget-group"><div class="top"><h3>${title}</h3><label class="group-total">Total a month, $<input type="number" min="0" step="50" placeholder="0" data-total="${group}" /></label></div>
					<small>${hint}</small><div class="meter"><i class="${group}" id="meter-${group}"></i></div><small id="target-${group}"></small>
					${rows}<button class="link" data-add="${group}">Add a category</button>${group === 'savings' ? '<button id="restToSavings"></button><div id="restMsg" role="status"></div>' : ''}</div>`;
			})
			.join('');
	}
	s.budget.forEach((item, i) => {
		const [name, amount] = $('budget').querySelectorAll(`[data-category="${i}"]`);
		setValue(name, item.name);
		setValue(amount, +item.amount.toFixed(2) || '');
	});

	const { groups, planned, left, takeHome, over } = budgetSummary(s, r);
	for (const { group, planned: amount, unlisted, typedTooLow, fromPay, target } of groups) {
		const total = amount + fromPay;
		setValue(document.querySelector(`[data-total="${group}"]`), +amount.toFixed(2) || '');
		$('meter-' + group).style.width = (target > 0 ? Math.min(100, (total / target) * 100) : 0) + '%';
		$('share-' + group).style.width = (amount / Math.max(planned, takeHome, 1)) * 100 + '%';
		$('target-' + group).textContent =
			(fromPay > 0 ? `Your paycheck already saves another ${usd(fromPay)}. ` : '') +
			`Guideline: ${group === 'savings' ? 'at least' : 'up to'} ${usd(target)}${fromPay > 0 ? ' in all' : ''}.` +
			(typedTooLow ? ' Your categories add up to more than the total you typed, so their sum is used.' : '') +
			(unlisted >= 0.5 && s.budget.some((item) => item.group === group && item.amount > 0)
				? ` ${usd(unlisted)} isn't in a category, which is fine.`
				: '');
	}
	$('restToSavings').textContent = left >= 0.5 ? `Put the rest (${usd(left)}) in savings` : 'Put the rest in savings';
	$('budgetLeft').textContent = usd(left);
	$('budgetPeek').textContent = over ? `${usd(-left)} over` : `${usd(left)} left`;
	$('budgetSub').textContent =
		planned === 0
			? 'Enter what you spend in a typical month.'
			: over
				? `You've planned ${usd(-left)} more than your ${usd(takeHome)} take-home.`
				: `left to plan, out of ${usd(takeHome)} take-home`;
	$('budgetCard').classList.toggle('over', over);
	$('budgetToFloor').disabled = planned === 0;
}

// What the savings button did, or why nothing changed. Returns [kind, message].
export function savingsMessage(before, after, r) {
	const old = budgetSummary(before, r),
		{ groups, left, over } = budgetSummary(after, r),
		savings = usd(groups[2].planned);
	if (Math.abs(old.left - left) >= 0.01)
		return over
			? ['warn', `Savings is now ${savings} a month, but you're still ${usd(-left)} over. Lower your needs or wants.`]
			: ['good', `Savings is now ${savings} a month, and your whole take-home is planned.`];
	return over
		? ['warn', `There's nothing left to save. You're ${usd(-left)} over your take-home, so lower an amount above.`]
		: ['', `Savings already has everything that's left: ${savings} a month.`];
}

// Each handler returns the changed plan, or null if the event wasn't about the budget.
export function budgetInput(s, el) {
	const { category, field, total } = el.dataset;
	if (total) return setTotal(s, total, parseNumber(el.value));
	if (category === undefined) return null;
	return setCategory(s, +category, field, field === 'amount' ? parseNumber(el.value) : el.value);
}
export function budgetClick(s, r, el) {
	const { add, remove } = el.dataset;
	if (add) return addCategory(s, add);
	if (remove !== undefined) return removeCategory(s, +remove);
	if (el.id === 'restToSavings') return putRestInSavings(s, r);
	if (el.id === 'budgetToFloor') return { ...s, floor: budgetSummary(s, r).planned };
	return null;
}
