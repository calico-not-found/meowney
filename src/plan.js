// Changes to a plan: editing a field, filling accounts, applying a paystub. Every function returns a new plan.
import { compute, withoutSaving } from './calculate.js';
import { RULES, cleanState, cleanValue } from './inputs.js';

// Limit, current amount and pay base behind each contribution. person is 0 (you) or 1 (spouse).
export function account(r, person, key) {
	const p = r.people[person];
	return key === 'hsaPct'
		? { limit: r.hsaLimit, amount: r.hsa, base: p.salary }
		: key === 'kPct'
			? { limit: p.kLimit, amount: p.k, base: p.salary }
			: { limit: p.iraLimit, amount: p.ira, base: p.iraBase };
}
const accountKeys = (person) => (person ? ['kPct', 'iraPct'] : ['kPct', 'iraPct', 'hsaPct']);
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
	if (key === 'state') out.localPct = out.state === 'MD' ? 3.2 : 0;
	// A paystub correction only holds for the tax situation it was measured in.
	if (['state', 'status', 'year', 'localPct'].includes(key) || (key === 'salary' && person === 1)) out.adj = NO_ADJ;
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

// Fill accounts in priority order while annual take-home stays at or above the floor.
export function optimize(s, monthlyFloor) {
	const out = withoutSaving(s),
		floor = monthlyFloor * 12;
	if (compute(out).net < floor) return { state: out, reachable: false };
	const count = s.status === 'mfj' ? 2 : 1;
	const fill = (get, set, target) => {
		const from = get(),
			to = target();
		if (!(to > from)) return;
		set(to);
		if (compute(out).net >= floor) return;
		let lo = from,
			hi = to;
		for (let i = 0; i < 40; i++) {
			const mid = (lo + hi) / 2;
			set(mid);
			compute(out).net >= floor ? (lo = mid) : (hi = mid);
		}
		set(lo);
	};
	const each = (fn) => {
		for (let i = 0; i < count; i++) fn(out.persons[i], i);
	};
	const pct = (amount, base) => (base > 0 ? (amount / base) * 100 : 0);
	// Second pass: pre-tax 401(k) money lowers income, which can reopen Roth IRA room.
	for (let pass = 0; pass < 2; pass++) {
		each((p, i) =>
			fill(
				() => p.kPct,
				(v) => (p.kPct = v),
				() => (p.matchRate > 0 ? Math.min(p.matchUpTo, pct(compute(out).people[i].kLimit, p.salary)) : 0)
			)
		);
		fill(
			() => out.hsaPct,
			(v) => (out.hsaPct = v),
			() => pct(compute(out).hsaLimit, out.persons[0].salary)
		);
		each((p, i) =>
			fill(
				() => p.iraPct,
				(v) => (p.iraPct = v),
				() => {
					const q = compute(out).people[i];
					return pct(q.iraLimit, q.iraBase);
				}
			)
		);
		each((p, i) =>
			fill(
				() => p.kPct,
				(v) => (p.kPct = v),
				() => pct(compute(out).people[i].kLimit, p.salary)
			)
		);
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
		pretaxMo: (stub.pre * n) / 12,
		posttaxMo: (stub.post * n) / 12,
		hsaPct: pct(stub.hsa),
		hsaCover: stub.hsa > 0 && s.hsaCover === 'none' ? 'self' : s.hsaCover,
		adj: { federal: 0, state: 0 },
		persons: [{ ...me, salary, kPct: pct(stub.k), plan: me.plan || stub.k > 0 }, spouse]
	};
	// With two incomes one stub can't be compared to the household's tax.
	const calibrated = !(s.status === 'mfj' && spouse.salary > 0);
	if (calibrated) {
		// Employers don't know about IRA deposits, so compare without them.
		const est = compute({ ...out, persons: out.persons.map((p) => ({ ...p, iraPct: 0 })) });
		out.adj = { federal: stub.fed * n - est.federal, state: stub.state * n - est.state };
	}
	return { state: cleanState(out), calibrated };
}

export function mood(r) {
	if (r.net < 0 || r.people.some((p) => p.missedMatch > 1)) return 'worried';
	return r.saved < 1 ? 'nap' : isFull(r) ? 'happy' : 'calm';
}
