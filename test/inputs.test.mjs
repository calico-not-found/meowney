// Everything a person, a paystub or saved data can put into the calculator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { E, plan, random } from '../tools/engine.mjs';

const EVIL = '<img src=x onerror=alert(1)>';
const PER_PERSON = Object.keys(E.DEFAULTS.persons[0]);
const TOP = Object.keys(E.DEFAULTS).filter((k) => !['persons', 'adj', 'budget'].includes(k));
const NUMBERS = [...TOP, ...PER_PERSON].filter((k) => 'min' in E.RULES[k]);
const read = (s, key) => (PER_PERSON.includes(key) ? s.persons[0][key] : s[key]);
const save = (key, value) =>
	E.cleanState(PER_PERSON.includes(key) ? { persons: [{ [key]: value }] } : { [key]: value });
const holdsOnlyAllowedValues = (s) => {
	assert.deepEqual(Object.keys(s).sort(), Object.keys(E.DEFAULTS).sort());
	for (const [group, keys] of [
		[s, TOP],
		[s.persons[0], PER_PERSON],
		[s.persons[1], PER_PERSON]
	])
		for (const key of keys) {
			const rule = E.RULES[key],
				v = group[key];
			assert.ok(
				rule.choices
					? rule.choices.includes(v)
					: rule.flag
						? typeof v === 'boolean'
						: Number.isFinite(v) && v >= rule.min && v <= rule.max,
				`${key}=${v}`
			);
		}
	for (const item of s.budget) {
		assert.deepEqual(Object.keys(item), ['group', 'name', 'amount']);
		assert.ok(E.RULES.group.choices.includes(item.group) && item.amount >= 0 && item.amount <= E.MAX_MONEY);
		assert.ok(typeof item.name === 'string' && Array.from(item.name).length <= 40);
	}
	for (const v of Object.values(s.adj)) assert.ok(Math.abs(v) <= E.MAX_MONEY);
};

test('every setting has a rule and a default that obeys it', () => {
	for (const key of [...TOP, ...PER_PERSON]) assert.ok(E.RULES[key], key);
	assert.deepEqual(E.cleanState(E.DEFAULTS), E.DEFAULTS);
});

test('saved numbers out of range move to the nearest allowed value', () => {
	for (const key of NUMBERS) {
		const { min, max } = E.RULES[key];
		assert.equal(read(save(key, min - 1), key), min, key);
		assert.equal(read(save(key, max + 1), key), max, key);
	}
});

test('saved values of the wrong type fall back to the default', () => {
	for (const key of [...TOP, ...PER_PERSON])
		for (const bad of [EVIL, '5', '', null, undefined, NaN, Infinity, -Infinity, {}, [], [1], () => 1, 10n]) {
			assert.deepEqual(read(save(key, bad), key), read(E.DEFAULTS, key), `${key}: ${String(bad)}`);
		}
});

test('names that exist on every JavaScript object are not accepted as choices', () => {
	for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty'])
		for (const key of ['state', 'status', 'hsaCover']) {
			assert.equal(save(key, name)[key], E.DEFAULTS[key]);
			assert.equal(E.setField(plan(), null, key, name)[key], plan()[key]);
		}
	E.cleanState(JSON.parse('{"__proto__":{"polluted":1},"persons":[{"__proto__":{"polluted":1}}]}'));
	assert.equal({}.polluted, undefined);
});

test('random junk always becomes a usable plan', () => {
	const { next, pick } = random(99);
	const junk = (depth) =>
		pick([
			() => EVIL,
			() => null,
			() => (next() - 0.5) * 10 ** pick([1, 5, 20, 300]),
			() => next() < 0.5,
			() => pick(['CA', 'mfj', 'roth', 'self', 2026]),
			...(depth
				? [
						() =>
							Object.fromEntries(
								[...TOP, ...PER_PERSON, 'adj', 'persons', 'budget', 'name', 'amount', 'group', 'federal', 'extra']
									.filter(() => next() < 0.6)
									.map((k) => [k, junk(depth - 1)])
							),
						() => [junk(depth - 1), junk(depth - 1), junk(depth - 1)]
					]
				: [])
		])();
	for (let n = 0; n < 3000; n++) {
		const s = E.cleanState(junk(3)),
			r = E.compute(s);
		holdsOnlyAllowedValues(s);
		assert.deepEqual(E.cleanState(s), s);
		assert.doesNotMatch(JSON.stringify({ ...s, budget: 0 }), /</);
		for (const v of Object.values(r)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
	}
});

test('typed text becomes a number or zero', () => {
	for (const [text, n] of [
		['85000', 85000],
		[' 12.5 ', 12.5],
		['-5', -5],
		['1e3', 1000],
		['', 0],
		['  ', 0],
		['abc', 0],
		['1,000', 0],
		['1e999', 0],
		['NaN', 0],
		[EVIL, 0],
		[undefined, 0],
		[null, 0]
	])
		assert.equal(E.parseNumber(text), n, String(text));
});

test('typed settings obey the same rules, for either person', () => {
	for (const key of NUMBERS)
		for (const value of [-1e12, -1, 0, 1.5, 1e12])
			for (const person of PER_PERSON.includes(key) ? [0, 1] : [null])
				holdsOnlyAllowedValues(E.setField(plan(), person, key, value));
	for (const key of ['kPct', 'iraPct', 'hsaPct'])
		for (const kind of ['percent', 'dollars', 'slider', 'max'])
			for (const value of [-1e12, 0, 1e12, NaN])
				holdsOnlyAllowedValues(
					E.setContribution(plan({ hsaCover: 'self' }, { salary: value > 0 ? 0 : 90000 }), 0, key, kind, value)
				);
	assert.equal(E.setField(plan(), null, 'kids', 1.9).kids, 1);
	assert.equal(E.setField(plan({}, { age: 42 }), 0, 'age', 5).persons[0].age, 42);
});

test('changes never alter the previous plan or the defaults', () => {
	const freeze = (o) => {
		Object.values(o).forEach((v) => typeof v === 'object' && freeze(v));
		return Object.freeze(o);
	};
	const s = freeze(E.cleanState(plan({ hsaCover: 'self' })));
	freeze(E.DEFAULTS);
	E.setField(s, 0, 'salary', 1);
	E.setContribution(s, 0, 'kPct', 'max');
	E.fillAccounts(s, 3000);
	E.compute(s);
	E.applyPaystub(s, E.cleanStub({ freq: 26, gross: 4000 }));
	E.cleanState(null).persons[0].salary = 1;
	assert.equal(E.DEFAULTS.persons[0].salary, 85000);
});

test('paystub amounts are bounded and the pay schedule must be a real one', () => {
	const s = E.cleanStub({ freq: 1e9, gross: -5, fed: EVIL, state: NaN, k: Infinity, hsa: 1e300 });
	assert.deepEqual(s, { freq: 26, gross: 0, fed: 0, state: 0, k: 0, after: 0, hsa: E.MAX_MONEY, pre: 0, post: 0 });
	holdsOnlyAllowedValues(E.applyPaystub(plan(), E.cleanStub({ freq: 52, gross: 1e300, fed: 1e300 })).state);
});

test('a paystub correction is dropped when the tax situation changes', () => {
	const s = { ...plan({ status: 'mfj' }), adj: { federal: 500, state: -200 } },
		none = { federal: 0, state: 0 };
	for (const [person, key, value] of [
		[null, 'state', 'OK'],
		[null, 'status', 'single'],
		[null, 'year', 2026],
		[null, 'statePct', 2],
		[null, 'kidsUnder13', 1],
		[null, 'kids', 1],
		[0, 'salary', 90000],
		[1, 'salary', 5000]
	])
		assert.deepEqual(E.setField(s, person, key, value).adj, none, key);
	assert.deepEqual(E.setField(s, 0, 'age', 40).adj, s.adj, 'unrelated changes keep it');
});

test('children start as under 13 until corrected', () => {
	const s = E.setField(plan(), null, 'kids', 2);
	assert.equal(s.kidsUnder13, 2);
	assert.deepEqual(
		[E.setField(s, null, 'kidsUnder13', 1).kids, E.setField(s, null, 'kidsUnder13', 1).kidsUnder13],
		[2, 1]
	);
});

test('plans from before the split keep their 401(k) type', () => {
	const shares = (...persons) => E.cleanState({ persons }).persons.map((p) => p.rothShare);
	assert.deepEqual(shares({ kType: 'roth' }, { kType: 'trad' }), [100, 0]);
	assert.deepEqual(shares({ kType: 'roth', rothShare: 30 }, null), [30, 0]);
});
