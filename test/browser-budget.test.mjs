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
	assert.equal(await text('total-wants'), '$45');
	await click(`[data-remove="${last}"]`);
	assert.equal(await text('total-wants'), '$0');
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
	await choose('[data-k="state"]', 'NY');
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
	assert.equal(await value('[data-k="state"]'), 'NY');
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
	await type('[data-k="nestEgg"]', '100000');
	const withSavings = await money('growthTotal');
	assert.ok(withSavings > before + 100000);
	await type('[data-k="returnPct"]', '0');
	assert.equal(await money('growthTotal'), 100000 + 35 * 15300);
	assert.match(await text('rothAdvice'), /Traditional saves you/);
});
