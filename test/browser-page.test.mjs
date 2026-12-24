import assert from 'node:assert/strict';
import { at, choose, click, ev, load, size, text, type, ui, value, wait } from '../tools/chrome.mjs';

ui('odd input never breaks the page', async () => {
	for (const k of ['salary', 'age', 'kids', 'localPct', 'pretaxMo', 'posttaxMo', 'floor', 'matchRate', 'matchUpTo'])
		for (const v of ['', '-5', '1e3', '999999999999', '1.5', '0']) {
			await type(`[data-k="${k}"]`, v);
			const page = await ev(
				`document.querySelector('.side').textContent + [...document.querySelectorAll('input')].map(e => e.value).join()`
			);
			assert.doesNotMatch(page, /NaN|undefined|Infinity/, `${k}=${v}`);
		}
});

ui('typed fields show the value actually used', async () => {
	await type('[data-k="kids"]', '1.5');
	assert.equal(await value('[data-k="kids"]'), '1');
	await type(at('k', 'age'), '5');
	assert.equal(await value(at('k', 'age')), '30');
	await type('[data-k="localPct"]', '50');
	assert.equal(await value('[data-k="localPct"]'), '6');
});

ui('paystub applies, and its adjustment can be removed while a field has focus', async () => {
	await click('summary');
	await click('#applyStub');
	assert.match(await text('stubMsg'), /gross pay first/);
	for (const [k, v] of [
		['gross', '4000'],
		['fed', '420'],
		['state', '170'],
		['k', '400'],
		['pre', '90']
	])
		await type('#s-' + k, v);
	await click('#applyStub');
	assert.equal(await value(at('k', 'salary')), '104000');
	assert.match(await text('flow'), /Federal income tax\$910\$10,920/);
	await click('[data-k="kids"]');
	await click('#clearAdj');
	assert.doesNotMatch(await text('alerts'), /match your paystub/);
});

ui('numbers are saved only when asked, and reset clears them', async () => {
	await type(at('k', 'salary'), '91000');
	await load();
	assert.equal(await value(at('k', 'salary')), '85000');
	await click('#remember');
	await type(at('k', 'salary'), '91000');
	await load();
	assert.equal(await value(at('k', 'salary')), '91000');
	await click('#reset');
	assert.equal(await ev('localStorage.length'), 0);
});

ui('no sideways scrolling from phone to desktop, even with large numbers', async () => {
	await choose('[data-k="status"]', 'mfj');
	await choose('[data-k="hsaCover"]', 'family');
	await type(at('k', 'salary'), '9500000');
	for (const w of [320, 375, 600, 860, 861, 1000, 1200]) {
		await size(w);
		await wait(40);
		const wide = await ev(
			`[...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll')).map(e => e.tagName + (e.id && '#' + e.id)).slice(0, 5).join()`
		);
		assert.equal(wide, '', `at ${w}px`);
		assert.ok(await ev('document.documentElement.scrollWidth <= innerWidth'), `scrolls at ${w}px`);
	}
});

ui('the cat reacts to the plan', async () => {
	const mood = () => ev("document.getElementById('cat').dataset.mood");
	assert.equal(await mood(), 'calm');
	await click('#max');
	assert.equal(await mood(), 'happy');
	await type(at('amt', 'kPct'), '100');
	assert.equal(await mood(), 'worried');
	await click(at('k', 'plan'));
	await type(at('amt', 'iraPct'), '0');
	assert.equal(await mood(), 'nap');
});

ui('every state works in both years', async () => {
	for (const year of [2026, 2027]) {
		await choose('[data-k="year"]', year);
		for (const st of await ev("[...document.querySelectorAll('#state option')].map(o => o.value)")) {
			await choose('#state', st);
			assert.match(await text('hero'), /^\$\d,\d{3}$/, `${year} ${st}`);
		}
	}
});
