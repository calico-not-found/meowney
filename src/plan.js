// Changes to a plan: editing a field, filling accounts, applying a paystub. Every function returns a new plan.
import { compute, withoutSaving } from './calculate.js';
import { RULES, cleanState, cleanValue } from './inputs.js';

// Limit, current amount and pay base behind each contribution. person is 0 (you) or 1 (spouse).
export function account(r, person, key) {
	const p = r.people[person];
	return {
		kPct: { limit: p.kLimit, amount: p.k, base: p.salary },
		afterPct: { limit: p.afterLimit, amount: p.after, base: p.salary },
		iraPct: { limit: p.iraLimit, amount: p.ira, base: p.iraBase },
		hsaPct: { limit: r.hsaLimit, amount: r.hsa, base: p.salary }
	}[key];
}
// The HSA is one household account, funded from the first person's pay.
const accountKeys = (person) => ['kPct', 'afterPct', 'iraPct', ...(person === 0 ? ['hsaPct'] : [])];
export const isFull = (r) =>
	r.people.every((p, i) =>
		accountKeys(i).every((key) => {
			const a = account(r, i, key);
			return a.amount >= a.limit - 0.5;
		})
	);
// Highest slider position: the limit as a percent of pay, rounded up to one decimal so the end always reaches it.
export const sliderMax = ({ limit, base }) => (base > 0 ? Math.ceil((limit / base) * 1000 - 1e-6) / 10 : 0);

const change = (s, person, key, v) =>
	person === null
		? { ...s, [key]: v }
		: { ...s, persons: s.persons.map((p, i) => (i === person ? { ...p, [key]: v } : p)) };
export const NO_ADJ = { federal: 0, state: 0 };

// Change one setting. person is null for settings that aren't per person.
export function setField(s, person, key, value) {
	// Ignore an age that is still being typed.
	if (key === 'age' && value < RULES.age.min) return s;
	const old = person === null ? s[key] : s.persons[person][key];
	const out = change(s, person, key, cleanValue(RULES[key], value, old));
	if (key === 'kids') out.kidsUnder13 = out.kids;
	// A paystub correction only holds for the tax situation it was measured in.
	if (['state', 'status', 'year', 'statePct', 'kids', 'kidsUnder13', 'salary'].includes(key)) out.adj = NO_ADJ;
	return out;
}

// 100% is always cut back to the current limit, so a maxed account stays maxed when pay, age or year changes.
export const MAXED = 100;
// Set a contribution. kind: 'percent' or 'dollars' (typed), 'slider', or 'max'.
export function setContribution(s, person, key, kind, value = 0) {
	const a = account(compute(s), person, key),
		top = a.base > 0 ? (a.limit / a.base) * 100 : 0;
	const pct = kind === 'dollars' ? (a.base > 0 ? (value / a.base) * 100 : 0) : value;
	// The percent box shows a rounded maximum, so typing that number back means "the maximum".
	const atTop = kind === 'max' || pct >= { slider: sliderMax(a), percent: +top.toFixed(1), dollars: top - 1e-9 }[kind];
	return change(
		s,
		key === 'hsaPct' ? null : person,
		key,
		a.limit > 0 && atTop ? MAXED : cleanValue(RULES[key], pct, 0)
	);
}

// Set how the 401(k) is split. kind 'share' moves money between the two sides (percent that is Roth) and keeps the
// total. The others set one side, in yearly dollars or percent of pay, and the total follows. The other side only
// gives way when both no longer fit under the limit.
export function setSplit(s, person, kind, value) {
	const { k, kTrad, kRoth, kLimit, salary } = compute(s).people[person];
	const setShare = (plan, share) =>
		change(plan, person, 'rothShare', cleanValue(RULES.rothShare, share, s.persons[person].rothShare));
	if (kind === 'share') return k > 0 ? setShare(s, value) : s;
	if (!(kLimit > 0)) return s;

	const isPct = kind.endsWith('Pct'),
		isRoth = kind.startsWith('roth');
	// The percent box shows a rounded maximum, so typing that number back means "the maximum".
	const full = isPct && value >= +((kLimit / salary) * 100).toFixed(1);
	const side = full ? kLimit : Math.min(kLimit, Math.max(0, isPct ? (value / 100) * salary : value)),
		other = Math.min(isRoth ? kTrad : kRoth, kLimit - side),
		total = side + other;
	const next = change(s, person, 'kPct', total >= kLimit - 0.01 ? MAXED : (total / salary) * 100);
	return total > 0 ? setShare(next, ((isRoth ? side : other) / total) * 100) : next;
}

// Fill accounts in priority order while annual take-home stays at or above the floor:
// employer match, HSA, IRA, rest of the 401(k), then after-tax 401(k).
export function optimize(s, monthlyFloor) {
	const floor = monthlyFloor * 12;
	const affordable = (plan) => compute(plan).net >= floor;
	let out = withoutSaving(s);
	if (!affordable(out)) return { state: out, reachable: false };

	// Raise one account to the limit, or as close as the floor allows.
	const fill = (person, key, cap = Infinity) => {
		const { limit, base } = account(compute(out), person, key);
		const holder = key === 'hsaPct' ? null : person;
		const from = holder === null ? out[key] : out.persons[person][key];
		const target = Math.min(cap, base > 0 ? (limit / base) * 100 : 0);
		if (target <= from) return;
		const tryPct = (pct) => change(out, holder, key, pct);
		let low = from,
			high = target;
		if (affordable(tryPct(target))) low = target;
		else
			for (let i = 0; i < 40; i++) {
				const middle = (low + high) / 2;
				affordable(tryPct(middle)) ? (low = middle) : (high = middle);
			}
		out = tryPct(low);
	};
	const people = s.status === 'mfj' ? [0, 1] : [0];
	// Second pass: pre-tax 401(k) money lowers income, which can reopen Roth IRA room.
	for (let pass = 0; pass < 2; pass++) {
		people.forEach((i) => fill(i, 'kPct', s.persons[i].matchRate > 0 ? s.persons[i].matchUpTo : 0));
		fill(0, 'hsaPct');
		people.forEach((i) => fill(i, 'iraPct'));
		people.forEach((i) => fill(i, 'kPct'));
		people.forEach((i) => fill(i, 'afterPct'));
	}
	return { state: out, reachable: true };
}

// Fill accounts, then mark the full ones so they stay full.
export function fillAccounts(s, monthlyFloor) {
	const { state, reachable } = optimize(s, monthlyFloor);
	if (!reachable) return { state: s, reachable, best: compute(state).net / 12 };
	const r = compute(state);
	let out = state;
	r.people.forEach((p, i) =>
		accountKeys(i).forEach((key) => {
			const a = account(r, i, key);
			if (a.limit > 0 && a.amount >= a.limit - 0.01) out = change(out, key === 'hsaPct' ? null : i, key, MAXED);
		})
	);
	return { state: out, reachable };
}

// Turn one paystub into settings plus a yearly correction to the income tax estimates.
export function applyPaystub(s, stub) {
	const n = stub.freq,
		salary = stub.gross * n,
		[me, spouse] = s.persons;
	const pct = (x) => (stub.gross > 0 ? (x / stub.gross) * 100 : 0);
	const out = {
		...s,
		posttaxMo: (stub.post * n) / 12,
		hsaPct: pct(stub.hsa),
		hsaCover: stub.hsa > 0 && s.hsaCover === 'none' ? 'self' : s.hsaCover,
		hsaVia: stub.hsa > 0 ? 'paycheck' : s.hsaVia,
		adj: { federal: 0, state: 0 },
		persons: [
			{
				...me,
				salary,
				kPct: pct(stub.k),
				afterPct: pct(stub.after),
				plan: me.plan || stub.k > 0 || stub.after > 0,
				afterTax: me.afterTax || stub.after > 0
			},
			spouse
		]
	};
	// The stub's pre-tax total already includes FSA money.
	out.pretaxMo = Math.max(0, stub.pre * n - compute({ ...out, pretaxMo: 0 }).fsa) / 12;
	// With two incomes one stub can't be compared to the household's tax.
	const calibrated = !(s.status === 'mfj' && spouse.salary > 0);
	if (calibrated) {
		// Employers don't know about IRA deposits, so compare without them.
		const est = compute({ ...out, persons: out.persons.map((p) => ({ ...p, iraPct: 0 })) });
		out.adj = { federal: stub.fed * n - est.federal, state: stub.state * n - est.state };
	}
	return { state: cleanState(out), calibrated };
}

// Share of the 401(k) and IRA limits in use, from 0 to 1. Null if there is no limit to fill.
export function limitsUsed(r) {
	const total = (pick) => r.people.reduce((sum, p) => sum + pick(p), 0);
	const limit = total((p) => p.kLimit + p.iraLimit),
		left = limit - total((p) => p.k + p.ira);
	return limit < 1 ? null : left < 1 ? 1 : 1 - left / limit;
}

// What the cat thinks. Spending more than you earn comes first, however much is saved.
export function mood(r) {
	const used = limitsUsed(r);
	if (r.net < 0) return 'worried';
	if (used === 1) return 'celebrating';
	if (used !== null && used < 0.5) return 'crying';
	return r.people.some((p) => p.missedMatch > 1) ? 'worried' : 'calm';
}
