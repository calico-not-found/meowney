import assert from 'node:assert/strict';
import { at, choose, click, ev, load, send, size, text, type, ui, value, wait } from '../tools/chrome.mjs';

ui('odd input never breaks the page', async () => {
	await choose('[data-k="state"]', 'other');
	for (const k of [
		'salary',
		'age',
		'kids',
		'statePct',
		'pretaxMo',
		'posttaxMo',
		'floor',
		'matchRate',
		'matchUpTo',
		'employerPct'
	])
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
	await choose('[data-k="state"]', 'other');
	await type('[data-k="statePct"]', '50');
	assert.equal(await value('[data-k="statePct"]'), '15');
});

ui('paystub applies, and its adjustment can be removed while a field has focus', async () => {
	await click('#stubCard summary');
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
	const shown = () =>
		ev(
			"[...new Set([...document.querySelectorAll('#cat .mood')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.classList[1]))].join()"
		);
	assert.equal(await mood(), 'calm', 'the example is not judged');
	assert.match(await text('catSay'), /example numbers/);
	await type(at('k', 'age'), '31');
	assert.equal(await mood(), 'crying');
	assert.match(await text('catSay'), /38% of your 401\(k\) and IRA limit/);
	assert.equal(await shown(), 'crying');
	const coin = () =>
		ev(
			"[...document.querySelectorAll('#cat text')].filter(e => e.getClientRects().length).map(e => e.textContent.trim()).join('')"
		);
	assert.equal(await coin(), '吃土');
	await click(at('max', 'kPct'));
	assert.equal(await mood(), 'calm');
	assert.equal(await coin(), '招财');
	await click(at('max', 'iraPct'));
	assert.equal(await mood(), 'celebrating');
	assert.equal(await shown(), 'celebrating');
	assert.equal(await coin(), '发财');
	assert.match(await text('catSay'), /恭喜发财.*You maxed out your 401\(k\) and IRA/);
	await type(at('k', 'salary'), '26000');
	assert.equal(await mood(), 'worried');
});

ui('filling accounts and resetting can be undone, until the next edit', async () => {
	const before = await text('hero');
	await click('#max');
	assert.notEqual(await text('hero'), before);
	await click('#fitMsg [data-undo]');
	assert.equal(await text('hero'), before);
	await type(at('k', 'salary'), '120000');
	const edited = await text('hero');
	await click('#remember');
	await click('#reset');
	assert.equal(await text('hero'), before);
	assert.equal(await ev('localStorage.length'), 0);
	await click('#resetMsg [data-undo]');
	assert.equal(await text('hero'), edited);
	assert.equal(await ev("document.getElementById('remember').checked && localStorage.length"), 1);
	await click('#max');
	await type(at('k', 'salary'), '90000');
	assert.equal(await ev("document.querySelectorAll('[data-undo]').length"), 0);
});

ui('on a phone, the result stays in view while scrolling', async () => {
	const shown = () => ev("getComputedStyle(document.getElementById('peek')).display !== 'none'");
	await size(390);
	await wait(100);
	assert.equal(await shown(), true, 'questions come first, with the result in the bar');
	assert.ok(await ev(`document.querySelector('${at('k', 'salary')}').getBoundingClientRect().bottom < innerHeight`));
	assert.equal(await text('peekPay'), await text('hero'));
	await click('#peek');
	await wait(100);
	assert.equal(await shown(), false);
	await size(1200);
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

ui('with two incomes, a paystub does not claim to correct income tax', async () => {
	await choose('[data-k="status"]', 'mfj');
	await type(at('k', 'salary', 1), '50000');
	await click('#stubCard summary');
	await type('#s-gross', '3000');
	await type('#s-fed', '300');
	await click('#applyStub');
	assert.match(await text('stubMsg'), /still an estimate/);
	assert.equal(await ev("document.getElementById('clearAdj') === null"), true);
});

ui('an entry that had to be changed says why, until it is edited again', async () => {
	const notes = () => ev("[...document.querySelectorAll('.field-note')].map(e => e.textContent).join('|')");
	await choose('[data-k="state"]', 'other');
	await type('[data-k="statePct"]', '50');
	assert.equal(await notes(), 'Enter 0 to 15. Using 15.');
	await type('[data-k="statePct"]', '2');
	assert.equal(await notes(), '');
	await type('[data-k="kids"]', '1.5');
	assert.equal(await notes(), 'Whole numbers only. Using 1.');
});

ui('screen readers hear the settled take-home once, not every keystroke', async () => {
	await ev(
		"window.heard = []; new MutationObserver(() => heard.push(document.getElementById('announce').textContent)).observe(document.getElementById('announce'), { childList: true }); 0"
	);
	await type(at('k', 'salary'), '123456');
	await wait(1000);
	assert.deepEqual(await ev('heard'), ['Monthly take-home ' + (await text('hero'))]);
	assert.equal(await ev("document.querySelectorAll('.side [aria-live], .side[aria-live]').length"), 0);
});

ui('low incomes see a possible refund, kept apart from take-home', async () => {
	await choose('[data-k="status"]', 'hoh');
	await type('[data-k="kids"]', '2');
	await type(at('k', 'salary'), '30000');
	assert.match(
		await text('alerts'),
		/back after filing.*the child tax credit, the earned income credit and state credits/
	);
});

ui('each state asks only what it needs', async () => {
	const shown = () =>
		ev(
			"['youngRow', 'statePctRow', 'statePctHint'].filter(id => document.getElementById(id).checkVisibility()).join()"
		);
	assert.equal(await shown(), '', 'Massachusetts without children');
	await type('[data-k="kids"]', '2');
	assert.equal(await shown(), 'youngRow');
	assert.equal(await value('[data-k="kidsUnder13"]'), '2');
	await choose('[data-k="state"]', 'OK');
	assert.equal(await shown(), '');
	await choose('[data-k="state"]', 'other');
	assert.equal(await shown(), 'statePctRow,statePctHint');
	await type('[data-k="statePct"]', '4');
	assert.match(await text('flow'), /State income tax\$[1-9]/);
});

ui('scrolling over a number box or slider moves the page and never changes the number', async () => {
	const boxes = ['[data-k="salary"]', '[data-split="trad"]', '[data-pct="kPct"][type=range]', '[data-total="needs"]'];
	for (const box of boxes) {
		await click(box);
		const before = await value(box);
		const { x, y, top } = JSON.parse(
			await ev(
				`(() => { const b = document.querySelector('${box}').getBoundingClientRect(); return JSON.stringify({ x: b.x + b.width / 2, y: b.y + b.height / 2, top: scrollY }); })()`
			)
		);
		await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 60 });
		await wait(250);
		assert.equal(await value(box), before, box);
		assert.notEqual(await ev('scrollY'), top, box + ' still scrolls the page');
	}
});
