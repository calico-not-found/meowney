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
	let agi = w.gross + w.converted;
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

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);

// 401(k) money: what the employee puts in, the employer match, and after-tax money converted to Roth.
function workplacePlan(p, Y) {
	const { base, catchup } = k401Limits(p.age, Y);
	const kLimit = p.plan ? Math.min(base + catchup, p.salary) : 0;
	const k = Math.min((p.kPct / 100) * p.salary, kLimit);
	// High earners' catch-up dollars must be Roth.
	const forcedRoth = p.salary > Y.rothCatchupWage ? pos(k - base) : 0;
	const kTrad = p.kType === 'roth' ? 0 : k - forcedRoth;

	// Everything except catch-up shares one cap: the plan total or all of your pay, whichever is less.
	const room = p.plan ? pos(Math.min(Y.kTotal, p.salary) - Math.min(k, base)) : 0;
	const matchPay = (Math.min(p.salary, Y.compCap) * p.matchUpTo) / 100;
	const match = Math.min((Math.min(k, matchPay) * p.matchRate) / 100, room);
	const missedMatch = p.plan ? (pos(Math.min(matchPay, kLimit) - k) * p.matchRate) / 100 : 0;
	const afterLimit = p.afterTax ? Math.min(room - match, p.salary - k) : 0;
	const after = Math.min((p.afterPct / 100) * p.salary, afterLimit);
	return { ...p, k, kTrad, forcedRoth, kLimit, match, missedMatch, afterLimit, after };
}

// Adds IRA limits and amounts to each person. magi is household income before any IRA deduction.
function addIras(people, s, Y, gross, magi) {
	const joint = s.status === 'mfj';
	let room = pos(gross - sum(people, (p) => p.k + p.after));
	return people.map((p, i) => {
		const full = Y.ira + (p.age >= 50 ? Y.ira50 : 0);
		const rothLimit = phaseLimit(full, magi, Y.roth[s.status]);
		const iraLimit = Math.min(p.iraType === 'roth' ? rothLimit : full, room);
		// IRA percentages are of household pay when filing jointly, so a non-earning spouse can contribute.
		const iraBase = joint ? gross : p.salary;
		const ira = Math.min((p.iraPct / 100) * iraBase, iraLimit);
		room -= ira;
		const spouseHasPlan = joint && people[1 - i].plan;
		const deductRange = p.plan ? Y.trad[s.status] : spouseHasPlan ? Y.tradSpouse : null;
		const deductLimit = deductRange ? phaseLimit(full, magi, deductRange) : full;
		return {
			...p,
			rothLimit,
			iraLimit,
			iraBase,
			ira,
			iraDeduct: p.iraType === 'trad' ? Math.min(ira, deductLimit) : 0,
			// Backdoor Roth: the IRS treats all your IRAs as one, so old pre-tax money makes part of the conversion taxable.
			converted: p.iraType === 'backdoor' && ira > 0 ? (ira * p.iraBalance) / (p.iraBalance + ira) : 0
		};
	});
}

function federalTax(s, Y, people, agi) {
	const joint = s.status === 'mfj';
	const seniors = people.filter((p) => p.age >= 65).length;
	const seniorBonus = s.status === 'mfs' ? 0 : seniors * pos(6000 - 0.06 * pos(agi - (joint ? 150000 : 75000)));
	const deduction = Y.std[s.status] + seniors * Y.aged[s.status] + seniorBonus;
	const brackets = Y.starts[s.status].map((start, i) => [start, RATES[i]]);
	const childCredit = pos(s.kids * Y.ctc - 50 * Math.ceil(pos(agi - (joint ? 400000 : 200000)) / 1000));
	return pos(bracketTax(pos(agi - deduction), brackets) - childCredit);
}

// Social Security and Medicare. wages has one entry per person, because the Social Security cap is per person.
function payrollTax(s, Y, wages) {
	const extraMedicareStart = { mfj: 250000, mfs: 125000 }[s.status] || 200000;
	const perPerson = sum(wages, (w) => Math.min(w, Y.ssBase) * 0.062 + w * 0.0145);
	return perPerson + 0.009 * pos(sum(wages, (w) => w) - extraMedicareStart);
}

// State disability and paid leave.
function statePrograms(s, Y, people) {
	const cost = (salary, [rate, cap = Infinity]) => (Math.min(salary, cap === 'ss' ? Y.ssBase : cap) * rate) / 100;
	return sum(people, (p) => sum(PROGRAMS[s.year][s.state] || [], (program) => cost(p.salary, program)));
}

// The whole calculation for one plan. All amounts are per year.
export function compute(s) {
	const Y = FED[s.year];
	const earners = s.status === 'mfj' ? s.persons : s.persons.slice(0, 1);
	const gross = sum(earners, (p) => p.salary);

	// Premiums and the HSA come out of the first person's pay.
	const { salary, age } = earners[0];
	const pretax = Math.min(s.pretaxMo * 12, salary);
	const hsaLimit = s.hsaCover === 'none' ? 0 : Y.hsa[s.hsaCover] + (age >= 55 ? 1000 : 0);
	const hsa = Math.min((s.hsaPct / 100) * salary, hsaLimit, salary - pretax);

	const plans = earners.map((p) => workplacePlan(p, Y));
	const kTrad = sum(plans, (p) => p.kTrad);
	const magi = pos(gross - pretax - hsa - kTrad);
	const people = addIras(plans, s, Y, gross, magi);
	const iraDeduct = sum(people, (p) => p.iraDeduct);
	const converted = sum(people, (p) => p.converted);

	const federal = federalTax(s, Y, people, pos(magi - iraDeduct + converted));
	const state = stateTax(s, Y, { gross, kTrad, hsa, pretax, iraDeduct, converted, federal });
	const wages = people.map((p, i) => pos(p.salary - (i === 0 ? pretax + hsa : 0)));

	const r = {
		gross,
		magi,
		people,
		hsa,
		hsaLimit,
		pretax,
		converted,
		posttax: s.posttaxMo * 12,
		fica: payrollTax(s, Y, wages),
		programs: statePrograms(s, Y, people),
		federal: pos(federal + s.adj.federal),
		state: pos(state + s.adj.state),
		k: sum(people, (p) => p.k),
		after: sum(people, (p) => p.after),
		ira: sum(people, (p) => p.ira),
		match: sum(people, (p) => p.match)
	};
	r.taxes = r.federal + r.state + r.fica + r.programs;
	r.saved = r.k + r.after + r.ira + r.hsa;
	r.other = r.pretax + r.posttax;
	r.net = r.gross - r.taxes - r.saved - r.other;
	return r;
}

export const withoutSaving = (s) => ({
	...s,
	hsaPct: 0,
	persons: s.persons.map((p) => ({ ...p, kPct: 0, afterPct: 0, iraPct: 0 }))
});
