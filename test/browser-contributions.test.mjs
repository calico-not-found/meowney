import assert from 'node:assert/strict';
import { at, choose, click, dollars, ev, key, num, range, slide, text, type, ui, value } from '../tools/chrome.mjs';

for (const [k, limit] of [['kPct', 25500], ['iraPct', 7500], ['hsaPct', 4500]]) {
  ui(`${k}: slider, percent, dollars and Max all reach exactly ${limit}`, async () => {
    if (k === 'hsaPct') await choose('[data-k="hsaCover"]', 'self');
    await type(at('amt', k), '1000'); assert.equal(await dollars(k), 1000);
    await slide(range(k), 1); assert.equal(await dollars(k), limit);
    const shown = await value(num(k));
    await type(at('amt', k), '0'); assert.equal(await dollars(k), 0);
    await type(num(k), shown); assert.equal(await dollars(k), limit);
    await slide(range(k), 0); assert.equal(await dollars(k), 0);
    await click(at('max', k)); assert.equal(await dollars(k), limit);
    await type(at('amt', k), '999999'); assert.equal(await dollars(k), limit);
  });
}

ui('an account at its maximum stays there when pay, age or year changes', async () => {
  await choose('[data-k="year"]', '2026');
  await click(at('max', 'kPct')); await click(at('max', 'iraPct'));
  assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [24500, 7500]);
  await choose('[data-k="year"]', '2027'); assert.equal(await dollars('kPct'), 25500);
  await type(at('k', 'salary'), '70000'); assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
  await type(at('k', 'age'), '52'); assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [34000, 8600]);
});

ui('"Max out everything" also stays at the maximum', async () => {
  await click('#max'); await type(at('k', 'salary'), '75000');
  assert.deepEqual([await dollars('kPct'), await dollars('iraPct')], [25500, 7500]);
});

ui('keyboard arrows move the slider in both directions', async () => {
  await click(at('max', 'iraPct')); await ev(`document.querySelector('${range('iraPct')}').focus()`);
  await key('ArrowLeft', 37); const lower = await dollars('iraPct'); assert.ok(lower < 7500 && lower > 7300, String(lower));
  await key('ArrowRight', 39); assert.equal(await dollars('iraPct'), 7500);
});

ui('joint filing shows and uses the spouse, then hides them again', async () => {
  const single = await text('hero');
  await choose('[data-k="status"]', 'mfj');
  await type(at('k', 'salary', 1), '60000'); await click(at('k', 'plan', 1));
  await click(at('max', 'iraPct', 1)); await click(at('max', 'kPct', 1));
  assert.deepEqual([await dollars('iraPct', 1), await dollars('kPct', 1)], [7500, 25500]);
  await choose('[data-k="status"]', 'single'); assert.equal(await text('hero'), single);
});

ui('budget button lands on the requested take-home', async () => {
  await type('[data-k="floor"]', '4000'); await click('#fit'); assert.equal(await text('hero'), '$4,000');
  await type('[data-k="floor"]', '50000'); await click('#fit'); assert.match(await text('fitMsg'), /Enter a lower amount/);
  assert.equal(await text('hero'), '$4,000');
});
