import assert from 'node:assert/strict';
import { at, choose, click, dollars, ev, key, num, range, slide, text, type, ui, value } from '../tools/chrome.mjs';

for (const [k, limit] of [
	['kPct', 25500],
	['iraPct', 7500],
	['hsaPct', 4500]
]) {
	ui(`${k}: slider, percent, dollars and Max all reach exactly ${limit}`, async () => {
		if (k === 'hsaPct') await choose('[data-k="hsaCover"]', 'self');
		await type(at('amt', k), '1000');
		assert.equal(await dollars(k), 1000);
		await slide(range(k), 1);
		assert.equal(await dollars(k), limit);
		const shown = await value(num(k));
		await type(at('amt', k), '0');
		assert.equal(await dollars(k), 0);
		await type(num(k), shown);
		assert.equal(await dollars(k), limit);
		await slide(range(k), 0);
		assert.equal(await dollars(k), 0);
		await click(at('max', k));
		assert.equal(await dollars(k), limit);
		await type(at('amt', k), '999999');
		assert.equal(await dollars(k), limit);
	});
}

ui('an account at its maximum stays there when pay, age or year changes', async () => {
	await choose('[data-k="year"]', '2026');
	await click(at('max', 'kPct'));
	await click(at('max', 'iraPct'));
	assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [24500, 7500]);
	await choose('[data-k="year"]', '2027');
	assert.equal(await dollars('kPct'), 25500);
	await type(at('k', 'salary'), '70000');
	assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
	await type(at('k', 'age'), '52');
	assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [34000, 8600]);
});

ui('"Max out everything" also stays at the maximum', async () => {
	await click('#max');
	await type(at('k', 'salary'), '75000');
	assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
});

ui('keyboard arrows move the slider in both directions', async () => {
	await click(at('max', 'iraPct'));
	await ev(`document.querySelector('${range('iraPct')}').focus()`);
	await key('ArrowLeft', 37);
	const lower = await dollars('iraPct');
	assert.ok(lower < 7500 && lower > 7300, String(lower));
	await key('ArrowRight', 39);
	assert.equal(await dollars('iraPct'), 7500);
});

ui('joint filing shows and uses the spouse, then hides them again', async () => {
	const single = await text('hero');
	await choose('[data-k="status"]', 'mfj');
	await type(at('k', 'salary', 1), '60000');
	await click(at('k', 'plan', 1));
	await click(at('max', 'iraPct', 1));
	await click(at('max', 'kPct', 1));
	assert.deepEqual([await dollars('iraPct', 1), await dollars('kPct', 1)], [7500, 25500]);
	await choose('[data-k="status"]', 'single');
	assert.equal(await text('hero'), single);
});

ui('budget button lands on the requested take-home', async () => {
	await type('[data-k="floor"]', '4000');
	await click('#fit');
	assert.equal(await text('hero'), '$4,000');
	await type('[data-k="floor"]', '50000');
	await click('#fit');
	assert.match(await text('fitMsg'), /Enter a lower amount/);
	assert.equal(await text('hero'), '$4,000');
});

ui('high earners are pointed to the backdoor Roth, and can max it', async () => {
	await type(at('k', 'salary'), '300000');
	assert.match(await text('iraInfo0'), /too high.*Choose Backdoor Roth/);
	const balanceShown = () => ev("document.getElementById('balance0').getClientRects().length > 0");
	assert.equal(await balanceShown(), false);
	await choose(at('k', 'iraType'), 'backdoor');
	assert.equal(await balanceShown(), true);
	await click(at('max', 'iraPct'));
	assert.equal(await value(at('amt', 'iraPct')), '7500');
	await type(at('k', 'iraBalance'), '22500');
	assert.match(await text('limNotes'), /\$5,625 of the \$7,500 you convert is taxed/);
});

ui('after-tax 401(k) appears only when the plan allows it', async () => {
	const shown = () => ev("document.getElementById('after0').getClientRects().length > 0");
	assert.equal(await shown(), false);
	await click(at('k', 'afterTax'));
	assert.equal(await shown(), true);
	await type(at('amt', 'afterPct'), '5000');
	assert.match(await text('flow'), /After-tax 401\(k\)\$417\$5,000/);
});

ui('HSA questions appear when they matter and change the limit', async () => {
	const shown = (sel) => ev(`document.querySelector('${sel}').checkVisibility()`);
	assert.equal(await shown('[data-k="hsaMonths"]'), false);
	await choose('[data-k="status"]', 'mfj');
	await choose('[data-k="hsaCover"]', 'family');
	assert.deepEqual([await shown('[data-k="hsaMonths"]'), await shown('#hsaSpouseRow')], [true, false]);
	await type(at('k', 'age', 1), '56');
	await click('[data-k="hsaSpouse"]');
	await click(at('max', 'hsaPct'));
	assert.equal(await value(at('amt', 'hsaPct')), '10000');
	await type('[data-k="hsaMonths"]', '6');
	assert.equal(await value(at('amt', 'hsaPct')), '5000', 'stays at the maximum');
	assert.match(await text('hsaInfo'), /December 1/);
	await choose('[data-k="hsaVia"]', 'bank');
	assert.match(await text('hsaInfo'), /not Social Security/);
});

ui('the fill button names the amount it keeps, then keeps it', async () => {
	await type('[data-k="floor"]', '4000');
	assert.equal(await text('fit'), 'Keep $4,000, save the rest');
	await click('#fit');
	assert.equal(await text('hero'), '$4,000');
	assert.match(await text('fitMsg'), /keep \$4,000 a month/);
});

ui('FSA amounts lower take-home, stop at the limit and warn about an HSA', async () => {
	const before = await text('hero');
	await type('[data-k="fsaHealth"]', '9000');
	assert.notEqual(await text('hero'), before);
	assert.match(
		await text('fsaInfo'),
		/\$3,500 for health, \$7,500 for dependent care\. Only the amount allowed is counted/
	);
	assert.match(await text('flow'), /FSA\$292\$3,500/);
	assert.doesNotMatch(await text('alerts'), /health FSA/);
	await choose('[data-k="hsaCover"]', 'self');
	assert.match(await text('alerts'), /regular health FSA usually means you can't contribute to an HSA/);
	await choose('[data-k="status"]', 'mfj');
	assert.match(
		await text('fsaInfo'),
		/\$0 for dependent care, because it can't be more than the lower-paid spouse earns/
	);
});

ui('pre-tax and Roth 401(k) can be typed as percent or dollars, or moved with the slider', async () => {
	const split = (kind) => at('split', kind);
	const shown = async () => {
		const values = [];
		for (const kind of ['tradPct', 'trad', 'rothPct', 'roth']) values.push(+(await value(split(kind))));
		return values;
	};
	assert.deepEqual(await shown(), [10, 8500, 0, 0]);
	const before = await text('hero');
	await type(split('tradPct'), '6');
	await type(split('rothPct'), '4');
	assert.deepEqual(await shown(), [6, 5100, 4, 3400]);
	assert.equal(await dollars('kPct'), 8500);
	assert.notEqual(await text('hero'), before);
	await type(split('roth'), '4250');
	assert.deepEqual(await shown(), [6, 5100, 5, 4250]);
	assert.equal(await dollars('kPct'), 9350);
	await click(split('share'));
	const [, trad, , roth] = await shown();
	assert.ok(Math.abs(trad - 4675) <= 200 && Math.abs(trad + roth - 9350) <= 1, `slider gave ${trad} and ${roth}`);
	await key('ArrowLeft', 37);
	assert.ok((await shown())[3] > roth, "sliding toward pre-tax's end gives Roth more of the bar");
	const ends = [await text('tradShare0'), await text('rothShare0')].map((label) => +label.match(/(\d+)%/)[1]);
	assert.ok(ends[1] > 0 && ends[0] + ends[1] === 100);
	await type(at('amt', 'kPct'), '0');
	assert.equal(await ev(`document.querySelector('${split('share')}').disabled`), true);
	await type(split('rothPct'), '5');
	assert.deepEqual(await shown(), [0, 0, 5, 4250]);
});

ui('choosing a 403(b) renames the page and offers the 15-year rule', async () => {
	const shown = () => ev("document.getElementById('service0').checkVisibility()");
	assert.equal(await shown(), false);
	await choose(at('k', 'planType'), '403b');
	assert.equal(await shown(), true);
	await type(at('k', 'service15'), '3000');
	await type(at('k', 'employerPct'), '5');
	await click(at('max', 'kPct'));
	assert.equal(await dollars('kPct'), 28500);
	assert.match(await text('kInfo0'), /\$28,500 maximum\. Your employer adds \$6,800/); // 5% plus the 3% match
	for (const id of ['flow', 'limits', 'steps', 'catSay', 'rothAdvice', 'stepsNote'])
		assert.doesNotMatch(await text(id), /401\(k\)/, id);
	assert.match(await text('flow'), /Pre-tax 403\(b\)/);
	await choose(at('k', 'planType'), '401k');
	assert.equal(await dollars('kPct'), 25500);
	assert.match(await text('flow'), /Pre-tax 401\(k\)/);
});
