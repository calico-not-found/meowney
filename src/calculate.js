// Works out taxes, limits and take-home for a plan. Pure: same plan in, same numbers out.
import { RATES, FED, FIXED, STATES } from './tax-data.js';

export const pos = (x) => Math.max(0, x);
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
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

// State income tax, and credits the state pays out beyond the tax owed. w holds amounts worked out so far.
function stateTax(s, Y, w) {
	const rules = STATES[s.year][s.state];
	if (s.state === 'MA') return massachusettsTax(s, Y, rules, w);
	if (s.state === 'OK') return oklahomaTax(s, rules, w);
	return { tax: (w.agi * s.statePct) / 100, refund: 0 };
}
const aged = (people) => people.filter((p) => p.age >= 65).length;

function massachusettsTax(s, Y, M, { people, wages, agi, iraDeduct, federalEarned, fsaCare }) {
	// No deduction for IRA contributions, and a lower limit on dependent care money.
	const income = agi + iraDeduct + pos(fsaCare - careCap(M.dependentCare, s.status));
	const payrollTaxes = sum(wages, (w) => Math.min(M.payrollTaxCap, personPayrollTax(w, Y)));
	const exempt = M.exempt[s.status] + aged(people) * M.aged + s.kids * M.dependent;
	let tax = bracketTax(pos(income - payrollTaxes - exempt), M.brackets);

	const { single, family, rate, upTo } = M.lowIncome;
	const free = s.status === 'single' ? single : family + M.exempt[s.status] + s.kids * M.dependent;
	if (s.status !== 'mfs' && income <= free * upTo) tax = Math.min(tax, (pos(income - free) * rate) / 100);

	const credit = s.status === 'mfs' ? 0 : Math.min(s.kidsUnder13, s.kids) * M.youngChild;
	return { tax: pos(tax - credit), refund: pos(credit - tax) + (federalEarned * M.eitcShare) / 100 };
}

function oklahomaTax(s, O, { people, agi, converted, earned, federalChild }) {
	const joint = s.status === 'mfj' || s.status === 'hoh';
	const extra = agi - converted <= O.agedUpTo[s.status] ? aged(people) : 0;
	const exempt = (people.length + s.kids + extra) * O.exempt;
	const credit = agi <= O.childUpTo ? (federalChild * O.childShare) / 100 : 0;
	return {
		tax: pos(bracketTax(pos(agi - O.std[s.status] - exempt), joint ? O.joint : O.single) - credit),
		refund: (earnedIncomeCredit(s, O.eitc, people, earned, agi) * O.eitcShare) / 100
	};
}

// What to call the workplace plans of these people.
export function planName(people) {
	const types = new Set(people.filter((p) => p.plan).map((p) => p.planType));
	return types.size === 2 ? '401(k)/403(b)' : types.has('403b') ? '403(b)' : '401(k)';
}

// 401(k) or 403(b) money: the employee's, the employer's, and after-tax money converted to Roth.
// Both plans follow the same rules, except that only a 403(b) can have the 15-year rule.
function workplacePlan(p, Y) {
	const { base: standard, catchup } = k401Limits(p.age, Y);
	// Money over the standard limit uses the 15-year amount first, then the age 50 catch-up.
	const base = standard + (p.planType === '403b' ? p.service15 : 0);
	const kLimit = p.plan ? Math.min(base + catchup, p.salary) : 0;
	const k = Math.min((p.kPct / 100) * p.salary, kLimit);
	// High earners' catch-up dollars must be Roth.
	const forcedRoth = p.salary > Y.rothCatchupWage ? pos(k - base) : 0;
	const kRoth = Math.max((k * p.rothShare) / 100, forcedRoth),
		kTrad = k - kRoth;

	// Everything except catch-up shares one cap: the plan total or all of your pay, whichever is less.
	const room = p.plan ? pos(Math.min(Y.kTotal, p.salary) - Math.min(k, base)) : 0;
	const employerPay = Math.min(p.salary, Y.compCap),
		employer = Math.min((employerPay * p.employerPct) / 100, room);
	const matchPay = (employerPay * p.matchUpTo) / 100;
	const match = Math.min((Math.min(k, matchPay) * p.matchRate) / 100, room - employer);
	const missedMatch = p.plan ? (pos(Math.min(matchPay, kLimit) - k) * p.matchRate) / 100 : 0;
	const afterLimit = p.afterTax ? Math.min(room - employer - match, p.salary - k) : 0;
	const after = Math.min((p.afterPct / 100) * p.salary, afterLimit);
	return { ...p, k, kTrad, kRoth, forcedRoth, kLimit, employer, match, missedMatch, afterLimit, after };
}

// Yearly HSA limits. Months without coverage don't count, and employer deposits use up the same limit.
function hsaLimits(s, Y, [me, spouse]) {
	if (s.hsaCover === 'none') return { hsaLimit: 0, hsaOwnLimit: 0, hsaEmployer: 0 };
	const covered = s.hsaMonths / 12;
	const catchUp = (person) => (person?.age >= 55 ? FIXED.hsa55 * covered : 0);
	const total = Y.hsa[s.hsaCover] * covered + catchUp(me);
	const hsaEmployer = Math.min(s.hsaEmployer, total);
	const hsaOwnLimit = total - hsaEmployer;
	const spouseExtra = s.hsaSpouse && s.hsaCover === 'family' ? catchUp(spouse) : 0;
	return { hsaLimit: hsaOwnLimit + spouseExtra, hsaOwnLimit, hsaEmployer };
}

const careCap = (limits, status) => (status === 'mfs' ? limits.mfs : limits.most);
// Dependent care money can't be more than what the lower-paid spouse earns.
function fsaAmounts(s, Y, earners, room) {
	const fsaCareLimit = Math.min(careCap(FIXED.dependentCare, s.status), ...earners.map((p) => p.salary));
	const fsaHealth = Math.min(s.fsaHealth, Y.fsa, room);
	return { fsaHealth, fsaCareLimit, fsaCare: Math.min(s.fsaCare, fsaCareLimit, room - fsaHealth) };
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

// Extra deduction for each person 65 or older. Only some years and filing statuses have one.
function seniorDeduction(rule, status, seniors, agi) {
	const start = rule?.start[status];
	return start === undefined ? 0 : seniors * pos(rule.amount - (rule.rate / 100) * pos(agi - start));
}

function federalTax(s, Y, people, agi) {
	const seniors = people.filter((p) => p.age >= 65).length;
	const deduction = Y.std[s.status] + seniors * Y.aged[s.status] + seniorDeduction(Y.senior, s.status, seniors, agi);
	const brackets = Y.starts[s.status].map((start, i) => [start, RATES[i]]);
	return bracketTax(pos(agi - deduction), brackets);
}

function childCredit(s, Y, agi) {
	const { step, start } = FIXED.childCredit;
	return pos(s.kids * Y.ctc - step * Math.ceil(pos(agi - start[s.status]) / 1000));
}

// Credits paid out even when no tax is owed arrive with a tax refund, so take-home leaves them out.
// table has one row for 0, 1, 2 and 3+ children. tax-data.js describes the columns.
function earnedIncomeCredit(s, table, people, earned, agi) {
	if (s.status === 'mfs' || !(s.kids > 0 || people.some((p) => p.age >= 25 && p.age < 65))) return 0;
	const joint = s.status === 'mfj' ? 1 : 0;
	const [fullAt, full, ...range] = table[Math.min(s.kids, 3)];
	const start = range[joint],
		end = range[2 + joint];
	const faded = (full * pos(Math.max(agi, earned) - start)) / (end - start);
	return pos(full * Math.min(1, earned / fullAt) - faded);
}
// The part of an unused child tax credit that is paid out.
const childRefund = (s, Y, earned, unused) => Math.min(unused, s.kids * Y.ctcRefund, 0.15 * pos(earned - 2500));

const personPayrollTax = (wage, Y) => (Math.min(wage, Y.ssBase) * FIXED.socialSecurity + wage * FIXED.medicare) / 100;
// Social Security and Medicare. wages has one entry per person, because the Social Security cap is per person.
function payrollTax(s, Y, wages) {
	const { extraMedicare } = FIXED;
	const extra = extraMedicare.rate * pos(sum(wages, (w) => w) - extraMedicare.start[s.status]);
	return sum(wages, (w) => personPayrollTax(w, Y)) + extra / 100;
}

// The whole calculation for one plan. All amounts are per year.
export function compute(s) {
	const Y = FED[s.year];
	const earners = s.status === 'mfj' ? s.persons : s.persons.slice(0, 1);
	const gross = sum(earners, (p) => p.salary);

	// Premiums and the HSA come out of the first person's pay.
	const { salary } = earners[0];
	const pretax = Math.min(s.pretaxMo * 12, salary);
	const { hsaLimit, hsaOwnLimit, hsaEmployer } = hsaLimits(s, Y, earners);
	const { fsaHealth, fsaCare, fsaCareLimit } = fsaAmounts(s, Y, earners, salary - pretax);
	const fsa = fsaHealth + fsaCare;
	const hsa = Math.min((s.hsaPct / 100) * salary, hsaLimit, salary - pretax - fsa);
	// Only paycheck deposits skip payroll tax. A spouse's catch-up goes into their own HSA, so it never does here.
	const hsaPaycheck = s.hsaVia === 'paycheck' ? Math.min(hsa, hsaOwnLimit) : 0;

	const plans = earners.map((p) => workplacePlan(p, Y));
	const kTrad = sum(plans, (p) => p.kTrad);
	const magi = pos(gross - pretax - fsa - hsa - kTrad);
	const people = addIras(plans, s, Y, gross, magi);
	const iraDeduct = sum(people, (p) => p.iraDeduct);
	const converted = sum(people, (p) => p.converted);

	const agi = pos(magi - iraDeduct + converted);
	const taxBeforeCredit = federalTax(s, Y, people, agi),
		credit = childCredit(s, Y, agi);
	const federal = pos(taxBeforeCredit - credit);
	const wages = people.map((p, i) => pos(p.salary - (i === 0 ? pretax + fsa + hsaPaycheck : 0)));
	const earned = magi + hsa - hsaPaycheck;
	const child = childRefund(s, Y, earned, pos(credit - taxBeforeCredit)),
		federalEarned = earnedIncomeCredit(s, Y.eitc, people, earned, agi),
		federalChild = Math.min(credit, taxBeforeCredit) + child;
	const state = stateTax(s, Y, {
		people,
		wages,
		agi,
		iraDeduct,
		converted,
		earned,
		federalEarned,
		federalChild,
		fsaCare
	});
	const leave = STATES[s.year][s.state].leave ?? 0;

	const r = {
		gross,
		magi,
		agi,
		people,
		hsa,
		hsaLimit,
		hsaEmployer,
		pretax,
		fsa,
		fsaHealth,
		fsaCare,
		fsaCareLimit,
		converted,
		posttax: s.posttaxMo * 12,
		refund: { child, earned: federalEarned, state: state.refund },
		fica: payrollTax(s, Y, wages),
		programs: sum(people, (p) => (Math.min(p.salary, Y.ssBase) * leave) / 100),
		federal: pos(federal + s.adj.federal),
		state: pos(state.tax + s.adj.state),
		k: sum(people, (p) => p.k),
		after: sum(people, (p) => p.after),
		ira: sum(people, (p) => p.ira),
		match: sum(people, (p) => p.match),
		employer: sum(people, (p) => p.employer)
	};
	r.taxes = r.federal + r.state + r.fica + r.programs;
	r.saved = r.k + r.after + r.ira + r.hsa;
	r.other = r.pretax + r.fsa + r.posttax;
	r.net = r.gross - r.taxes - r.saved - r.other;
	return r;
}

export const withoutSaving = (s) => ({
	...s,
	hsaPct: 0,
	persons: s.persons.map((p) => ({ ...p, kPct: 0, afterPct: 0, iraPct: 0 }))
});
