import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, choose, click, downloads, ev, load, text, type, ui, uploadFile, value, wait } from '../tools/chrome.mjs';

const field = (i, name) => `[data-category="${i}"][data-field="${name}"]`;
const money = async (id) => +(await text(id)).replace('−', '-').replace(/[$,]/g, '');

ui('budget: amounts count down what is left', async () => {
	const start = await money('hero');
	await type(field(0, 'amount'), '1500');
	await type(field(6, 'amount'), '200');
	assert.equal(await money('budgetLeft'), start - 1700);
	assert.match(await text('budgetSub'), /left to plan/);
	await type(field(0, 'amount'), '9000');
	assert.match(await text('budgetSub'), /more than your/);
});

ui('budget: custom categories can be added, named and removed', async () => {
	await click('[data-add="wants"]');
	const last = (await ev("document.querySelectorAll('.category').length")) - 1;
	await type(field(last, 'name'), '猫 <b>treats</b>');
	await type(field(last, 'amount'), '45');
	assert.equal(await value(field(last, 'name')), '猫 <b>treats</b>');
	assert.equal(await ev("document.querySelectorAll('#budget b').length"), 0);
	assert.equal(await value('[data-total="wants"]'), '45');
	await click(`[data-remove="${last}"]`);
	assert.equal(await value('[data-total="wants"]'), '');
});

ui('budget: total becomes the take-home target', async () => {
	await type(field(0, 'amount'), '3800');
	await click('#budgetToFloor');
	assert.equal(await value('[data-k="floor"]'), '3800');
	await click('#fit');
	assert.equal(await text('hero'), '$3,800');
});

ui('export then import restores everything, and can be undone', async () => {
	const dir = await downloads();
	await type(at('k', 'salary'), '123456');
	await choose('[data-k="state"]', 'OK');
	await type(field(2, 'name'), 'Cat food');
	await type(field(2, 'amount'), '77');
	await click('#exportPlan');
	await click('#exportSheet');
	await wait(400);
	assert.equal(JSON.parse(readFileSync(join(dir, 'meowney-plan.json'), 'utf8')).plan.persons[0].salary, 123456);
	assert.match(readFileSync(join(dir, 'meowney-budget.csv'), 'utf8'), /"Cat food","77\.00","924\.00"/);
	const hero = await text('hero');
	await load();
	const fresh = await text('hero');
	assert.notEqual(fresh, hero);
	await uploadFile('#importFile', join(dir, 'meowney-plan.json'));
	assert.equal(await text('hero'), hero);
	assert.equal(await value(field(2, 'name')), 'Cat food');
	assert.equal(await value('[data-k="state"]'), 'OK');
	await click('#transferMsg [data-undo]');
	assert.equal(await text('hero'), fresh);
});

ui('importing the wrong file explains why and changes nothing', async () => {
	const file = join(await downloads(), 'wrong.json');
	writeFileSync(file, '{"hello":1}');
	const before = await text('hero');
	await uploadFile('#importFile', file);
	assert.match(await text('transferMsg'), /isn't a Meowney plan/);
	assert.equal(await text('hero'), before);
});

ui('looking ahead responds to age, savings and growth', async () => {
	const before = await money('growthTotal');
	await click('#aheadCard summary');
	await type('[data-k="nestEgg"]', '100000');
	const withSavings = await money('growthTotal');
	assert.ok(withSavings > before + 100000);
	await type('[data-k="returnPct"]', '0');
	assert.equal(await money('growthTotal'), 100000 + 35 * 15300);
	assert.match(await text('rothAdvice'), /Traditional saves you/);
});

ui('an imported file cannot add HTML, and is not saved without permission', async () => {
	const file = join(await downloads(), 'hostile.json');
	const budget = [{ group: 'needs', name: '<img src=x onerror=alert(1)>', amount: 5 }];
	writeFileSync(file, JSON.stringify({ format: 'meowney-plan', version: 1, plan: { state: '<b>NY</b>', budget } }));
	await uploadFile('#importFile', file);
	assert.equal(await value(field(0, 'name')), '<img src=x onerror=alert(1)>');
	assert.equal(await ev("document.querySelectorAll('img, #budget b').length"), 0);
	assert.equal(await value('[data-k="state"]'), 'MA');
	assert.equal(await ev('localStorage.length'), 0);
});

ui('files that are too large or from another version say so, and the same file can be tried again', async () => {
	const dir = await downloads();
	const file = join(dir, 'other.json');
	writeFileSync(file, ' '.repeat(100_001));
	await uploadFile('#importFile', file);
	assert.match(await text('transferMsg'), /too large/);
	writeFileSync(file, '{"format":"meowney-plan","version":2,"plan":{}}');
	await uploadFile('#importFile', file);
	assert.match(await text('transferMsg'), /different version/);
	writeFileSync(file, '{"format":"meowney-plan","version":1,"plan":{"state":"TX"}}');
	await uploadFile('#importFile', file);
	assert.equal(await value('[data-k="state"]'), 'other');
	assert.match(await text('transferMsg'), /TX, isn't included, so enter your state tax rate/);
});

ui('the budget folds away but still shows what is left', async () => {
	const shown = (id) => ev(`document.getElementById('${id}').checkVisibility()`);
	await type(field(0, 'amount'), '1500');
	assert.deepEqual([await shown('budget'), await shown('budgetPeek')], [true, false]);
	await click('#budgetCard summary');
	assert.deepEqual([await shown('budget'), await shown('budgetPeek')], [false, true]);
	assert.equal(await text('budgetPeek'), (await text('budgetLeft')) + ' left');
	await type(at('k', 'salary'), '20000');
	assert.match(await text('budgetPeek'), /over$/);
	assert.equal(await shown('budget'), false, 'editing elsewhere keeps it closed');
	await click('#budgetCard summary');
	assert.equal(await value(field(0, 'amount')), '1500');
});

ui('the calculation behind the budget is shown step by step and adds up', async () => {
	await type(field(0, 'amount'), '1500');
	await click('#stepsCard summary');
	const rows = JSON.parse(
		await ev(
			"JSON.stringify([...document.querySelectorAll('#steps tr')].slice(1).map(r => [...r.cells].map(c => c.innerText)))"
		)
	).map(([name, , year]) => [name, +year.replace('−', '-').replace(/[$,]/g, '')]);
	const at = (start) => rows.findIndex(([name]) => name.startsWith(start));
	const minus = (from, to) => rows.slice(from, to).reduce((sum, [, amount]) => sum + amount, 0);
	assert.ok(Math.abs(rows[0][1] - minus(1, at('= Take-home')) - rows[at('= Take-home')][1]) <= 5);
	assert.ok(at('− Federal income tax') > at('− Traditional 401(k)'));
	assert.ok(Math.abs(rows.at(-1)[1] / 12 - (await money('budgetLeft'))) <= 1);
});

ui('budget: typed totals share the take-home, and the rest can go to savings', async () => {
	const total = (group) => `[data-total="${group}"]`;
	const isOver = () => ev("document.getElementById('budgetCard').classList.contains('over')");
	const color = (sel) => ev(`getComputedStyle(document.querySelector('${sel}')).color`);
	const normal = await color(total('needs'));
	await type(total('needs'), '2000');
	await type(total('wants'), '1000');
	await click('#restToSavings');
	assert.ok(Math.abs(+(await value(total('savings'))) - ((await money('hero')) - 3000)) <= 1);
	assert.equal(await text('budgetLeft'), '$0');
	assert.equal(await isOver(), false);
	assert.match(await text('restMsg'), /Savings is now \$1,413 a month/);
	await click('#restToSavings');
	assert.match(await text('restMsg'), /already has everything/);

	await type(field(0, 'amount'), '1500');
	assert.equal(await value(total('needs')), '2000', 'a category inside the total does not change it');
	assert.match(await text('target-needs'), /\$500 isn't in a category/);
	await type(field(1, 'amount'), '900');
	assert.equal(await value(total('needs')), '2400', 'categories above the total raise it');
	assert.equal(await isOver(), true);
	assert.match(await text('budgetSub'), /planned \$400 more than your/);
	assert.notEqual(await color(total('needs')), normal);

	await click('#restToSavings');
	assert.equal(await isOver(), false, 'savings shrink to fit');
	assert.match(await text('restMsg'), /Savings is now \$1,013 a month/);
	assert.equal(await color(total('needs')), normal);

	await type(total('needs'), '6000');
	assert.equal(await text('restMsg'), '', 'old messages go away');
	await click('#restToSavings');
	assert.match(await text('restMsg'), /still \$2,587 over/);
	await click('#restToSavings');
	assert.match(await text('restMsg'), /nothing left to save/);
	await type(total('needs'), '4000');
	assert.equal(await text('restToSavings'), 'Put the rest in savings', 'wants still take it over');
	await type(total('wants'), '');
	assert.equal(await text('restToSavings'), 'Put the rest ($413) in savings');
});
