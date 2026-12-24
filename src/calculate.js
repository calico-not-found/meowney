// Works out taxes, limits and take-home for a plan. Pure: same plan in, same numbers out.
import {
	RATES,
	FED,
	STATES,
	STATE_CHANGES,
	FEDERAL_STD_STATES,
	PROGRAMS,
	NO_401K_DEDUCTION,
	NO_HSA_DEDUCTION,
	NO_IRA_DEDUCTION,
	NO_PREMIUM_DEDUCTION
} from './tax-data.js';

export const pos = (x) => Math.max(0, x);
export function bracketTax(income, brackets) {
	let tax = 0;
	brackets.forEach(([start, rate], i) => {
		const end = i + 1 < brackets.length ? brackets[i + 1][0] : Infinity;
		tax += (pos(Math.min(income, end) - start) * rate) / 100;
	});
	return tax;
}
// IRS phase-out rule: round up to $10, and never below $200 until fully phased out.
export function phaseLimit(limit, income, [lo, hi]) {
	if (income <= lo) return limit;
	if (income >= hi) return 0;
	return Math.min(limit, Math.max(200, Math.ceil((limit * (hi - income)) / (hi - lo) / 10 - 1e-9) * 10));
}
function k401Limits(age, Y) {
	return { base: Y.k, catchup: age >= 60 && age <= 63 ? Y.k60 : age >= 50 ? Y.k50 : 0 };
}

function stateTax(s, Y, w) {
	const base = STATES[s.state],
		joint = s.status === 'mfj' ? 1 : 0;
	if (!base.s) return 0;
	const over = STATE_CHANGES[s.year]?.[s.state] || {};
	const brackets = joint ? over.j || over.s || base.j || base.s : over.s || base.s;
	const kids = s.kids,
		d = base.d || [0, 0],
		x = base.x || [0, 0, 0],
		c = base.c || [0, 0, 0];
	let agi = w.gross;
	if (!NO_401K_DEDUCTION.includes(s.state)) agi -= w.kTrad;
	if (!NO_HSA_DEDUCTION.includes(s.state)) agi -= w.hsa;
	if (!NO_PREMIUM_DEDUCTION.includes(s.state)) agi -= w.pretax;
	if (!NO_IRA_DEDUCTION.includes(s.state)) agi -= w.iraDeduct;
	agi = pos(agi);
	let std = FEDERAL_STD_STATES.includes(s.state) ? Y.std[joint ? 'mfj' : 'single'] : d[joint];
	let exempt = x[joint],
		credit = c[joint] + kids * c[2];
	if (s.state === 'WI') std = pos(std - (joint ? 0.19778 * pos(agi - 29020) : 0.12 * pos(agi - 20110)));
	if (s.state === 'SC') std *= 1 - Math.min(1, joint ? pos(agi - 80000) / 110000 : pos(agi - 40000) / 55000);
	if (s.state === 'CT') exempt = pos(exempt - pos(agi - (joint ? 48000 : 30000)));
	if (s.state === 'UT')
		credit += pos(0.06 * Y.std[joint ? 'mfj' : 'single'] - 0.013 * pos(agi - (joint ? 36426 : 18213)));
	if (s.state === 'AL') exempt += w.federal;
	if (s.state === 'OR')
		exempt +=
			Math.min(w.federal, 8500) * (1 - Math.min(1, pos(agi - (joint ? 250000 : 125000)) / (joint ? 40000 : 20000)));
	if (s.state === 'MO')
		exempt += w.federal * (agi <= 25000 ? 0.35 : agi <= 50000 ? 0.25 : agi <= 100000 ? 0.15 : agi <= 125000 ? 0.05 : 0);
	const taxable = pos(agi - std - exempt - kids * x[2]);
	return pos(bracketTax(taxable, brackets) - credit) + (taxable * s.localPct) / 100;
}

export function compute(s) {
	const Y = FED[s.year],
		joint = s.status === 'mfj';
	const input = joint ? s.persons : s.persons.slice(0, 1);
	const gross = input.reduce((a, p) => a + p.salary, 0);
	const pretax = Math.min(s.pretaxMo * 12, input[0].salary);
	const hsaLimit = s.hsaCover === 'none' ? 0 : Y.hsa[s.hsaCover] + (input[0].age >= 55 ? 1000 : 0);
	const hsa = Math.min((s.hsaPct / 100) * input[0].salary, hsaLimit, input[0].salary - pretax);

	const people = input.map((p) => {
		const { base, catchup } = k401Limits(p.age, Y);
		const kLimit = p.plan ? Math.min(base + catchup, p.salary) : 0;
		const k = Math.min((p.kPct / 100) * p.salary, kLimit);
		// High earners' catch-up dollars must be Roth.
		const forcedRoth = p.salary > Y.rothCatchupWage ? pos(k - base) : 0;
		const kTrad = p.kType === 'roth' ? 0 : k - forcedRoth;
		const matchPay = (Math.min(p.salary, Y.compCap) * p.matchUpTo) / 100;
		const match = p.plan ? Math.min((Math.min(k, matchPay) * p.matchRate) / 100, pos(Y.kTotal - Math.min(k, base))) : 0;
		const missedMatch = p.plan ? (pos(Math.min(matchPay, kLimit) - k) * p.matchRate) / 100 : 0;
		return { ...p, k, kTrad, kRoth: k - kTrad, forcedRoth, kLimit, match, missedMatch };
	});

	const kTrad = people.reduce((a, p) => a + p.kTrad, 0);
	const magi = pos(gross - pretax - hsa - kTrad);
	let iraRoom = pos(gross - people.reduce((a, p) => a + p.k, 0));
	people.forEach((p, i) => {
		const full = Y.ira + (p.age >= 50 ? Y.ira50 : 0);
		p.rothLimit = phaseLimit(full, magi, Y.roth[s.status]);
		p.iraLimit = Math.min(p.iraType === 'roth' ? p.rothLimit : full, iraRoom);
		// IRA percentages are of household pay when filing jointly, so a non-earning spouse can contribute.
		p.iraBase = joint ? gross : p.salary;
		p.ira = Math.min((p.iraPct / 100) * p.iraBase, p.iraLimit);
		iraRoom -= p.ira;
		const other = joint ? people[1 - i] : null;
		p.deductLimit = p.plan
			? phaseLimit(full, magi, Y.trad[s.status])
			: other && other.plan
				? phaseLimit(full, magi, Y.tradSpouse)
				: full;
		p.iraDeduct = p.iraType === 'trad' ? Math.min(p.ira, p.deductLimit) : 0;
	});
	const iraDeduct = people.reduce((a, p) => a + p.iraDeduct, 0);
	const agi = pos(magi - iraDeduct);

	const seniors = people.filter((p) => p.age >= 65).length;
	const seniorBonus = s.status === 'mfs' ? 0 : seniors * pos(6000 - 0.06 * pos(agi - (joint ? 150000 : 75000)));
	const deduction = Y.std[s.status] + seniors * Y.aged[s.status] + seniorBonus;
	const beforeCredit = bracketTax(
		pos(agi - deduction),
		Y.starts[s.status].map((b, i) => [b, RATES[i]])
	);
	const ctc = pos(s.kids * Y.ctc - 50 * Math.ceil(pos(agi - (joint ? 400000 : 200000)) / 1000));
	const adj = s.adj || { federal: 0, state: 0 };
	const federal = pos(beforeCredit - ctc);

	const ficaPay = people.map((p, i) => pos(p.salary - (i ? 0 : pretax + hsa)));
	const totalFicaPay = ficaPay.reduce((a, b) => a + b, 0);
	const fica =
		ficaPay.reduce((a, w) => a + Math.min(w, Y.ssBase) * 0.062 + w * 0.0145, 0) +
		0.009 * pos(totalFicaPay - (joint ? 250000 : s.status === 'mfs' ? 125000 : 200000));
	const state = stateTax(s, Y, { gross, kTrad, hsa, pretax, iraDeduct, federal });
	const programs = people.reduce(
		(a, p) =>
			a +
			(PROGRAMS[s.year][s.state] || []).reduce(
				(b, [rate, cap]) => b + (Math.min(p.salary, cap === 'ss' ? Y.ssBase : cap || Infinity) * rate) / 100,
				0
			),
		0
	);

	const r = {
		gross,
		magi,
		hsa,
		hsaLimit,
		pretax,
		posttax: s.posttaxMo * 12,
		people,
		fica,
		programs,
		federal: pos(federal + adj.federal),
		state: pos(state + adj.state),
		k: people.reduce((a, p) => a + p.k, 0),
		ira: people.reduce((a, p) => a + p.ira, 0),
		match: people.reduce((a, p) => a + p.match, 0)
	};
	r.taxes = r.federal + r.state + r.fica + r.programs;
	r.saved = r.k + r.ira + r.hsa;
	r.other = r.pretax + r.posttax;
	r.net = r.gross - r.taxes - r.saved - r.other;
	return r;
}

export const withoutSaving = (s) => ({
	...s,
	hsaPct: 0,
	persons: s.persons.map((p) => ({ ...p, kPct: 0, iraPct: 0 }))
});
