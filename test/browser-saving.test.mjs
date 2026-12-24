import assert from 'node:assert/strict';
import { at, click, ev, load, text, type, ui, value } from '../tools/chrome.mjs';

const KEY = 'meowney-plan-2';
const OLD_KEY = 'meowney-plan';
const OLDEST_KEY = 'paycheck-planner-v1';
const saved = () => ev(`localStorage.getItem('${KEY}')`);
const ticked = () => ev("document.getElementById('remember').checked");

ui('editing with "Remember" off never deletes what another tab saved', async () => {
	await ev(`localStorage.setItem('${KEY}', '{"from":"another tab"}'), 0`);
	await type(at('k', 'salary'), '70000');
	assert.equal(await saved(), '{"from":"another tab"}');
	await click('#remember');
	assert.match(await saved(), /"salary": 70000/);
	await click('#remember');
	assert.equal(await saved(), null, 'unticking deletes it');
});

ui('with "Remember" on, changes from another tab are picked up', async () => {
	await click('#remember');
	const changed = (await saved()).replace('"salary": 85000', '"salary": 61000');
	const event = (newValue) =>
		ev(`dispatchEvent(new StorageEvent('storage', { key: '${KEY}', newValue: ${JSON.stringify(newValue)} })), 0`);
	const mine = await saved();
	await event(changed);
	assert.equal(await saved(), mine, 'reacting never saves, or two tabs could loop forever');
	assert.equal(await value(at('k', 'salary')), '61000');
	await event(null);
	assert.equal(await ticked(), false);
});

ui('a browser that refuses to save says so and unticks the box', async () => {
	await ev("Storage.prototype.setItem = () => { throw new Error('full'); }, 0");
	await click('#remember');
	assert.equal(await ticked(), false);
	assert.match(await text('resetMsg'), /didn't let Meowney save/);
});

ui('unreadable saved numbers are reported, not silently deleted', async () => {
	await ev(`localStorage.setItem('${KEY}', '{broken'), 0`);
	await load();
	assert.match(await text('resetMsg'), /couldn't be read/);
	assert.equal(await saved(), '{broken');
});

ui('with "Remember" off, another tab\'s changes are ignored', async () => {
	await type(at('k', 'salary'), '70000');
	await ev(`dispatchEvent(new StorageEvent('storage', { key: '${KEY}', newValue: '{"persons":[]}' })), 0`);
	assert.equal(await value(at('k', 'salary')), '70000');
	assert.equal(await ticked(), false);
});

ui('numbers saved by an older copy are moved, so that copy can no longer overwrite them', async () => {
	await click('#remember');
	const plan = (await saved()).replace('"salary": 85000', '"salary": 64000');
	await ev(`localStorage.clear(), localStorage.setItem('${OLD_KEY}', ${JSON.stringify(plan)}), 0`);
	await load();
	assert.equal(await value(at('k', 'salary')), '64000');
	assert.match(await saved(), /"salary": 64000/);
	assert.equal(await ev(`localStorage.getItem('${OLD_KEY}')`), null);
	await ev(`localStorage.setItem('${OLD_KEY}', 'from an older copy'), localStorage.setItem('${OLDEST_KEY}', 'x'), 0`);
	await click('#remember');
	assert.equal(await ev('localStorage.length'), 0, 'forgetting removes all of them');
});
