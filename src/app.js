// Connects the page to the plan: draws results, and turns clicks and typing into plan changes.
import { FED, FIXED, STATES } from './tax-data.js';
import { compute, planName, pos, withoutSaving } from './calculate.js';
import { DEFAULTS, RULES, cleanState, cleanStub, parseNumber, stubProblem } from './inputs.js';
import {
	NO_ADJ,
	account,
	applyPaystub,
	fillAccounts,
	isFull,
	limitsUsed,
	mood,
	setContribution,
	setSplit,
	setField,
	sliderMax
} from './plan.js';
import { paySteps, projectSavings, traditionalSavings } from './insights.js';
import { MAX_IMPORT_BYTES, fromFile, toFile, toSpreadsheet } from './transfer.js';
import { $, clearFieldNote, fieldNote, setValue, showNote, usd } from './page.js';
import { forgetPlan, loadPlan, onOtherTab, savePlan } from './storage.js';
import { budgetSummary } from './budget.js';
import { budgetClick, budgetInput, renderBudget, savingsMessage } from './budget-view.js';

const saved = loadPlan();
let S = saved?.plan ?? cleanState(DEFAULTS),
	remember = Boolean(saved?.plan);
$('remember').checked = remember;
const changedNote = ({ oldYear, oldState }) =>
	(oldYear ? ` It was for ${oldYear}, which this version doesn't have, so check the tax year.` : '') +
	(oldState ? ` Its state, ${oldState}, isn't included, so enter your state tax rate.` : '');
if (saved?.problem)
	showNote('resetMsg', 'warn', "Your saved numbers couldn't be read, so this is the starting example.");
else if (saved?.oldYear || saved?.oldState)
	showNote('resetMsg', 'warn', 'Your saved plan is loaded.' + changedNote(saved));

document.querySelector('[data-k="year"]').innerHTML = [...RULES.year.choices]
	.reverse()
	.map((y) => `<option value="${y}">${y}</option>`)
	.join('');
$('state').innerHTML = Object.entries(STATES[S.year])
	.map(([k, v]) => `<option value="${k}">${v.n}</option>`)
	.join('');
const pair = (i, key, name) => {
	const at = `data-p="${i}"`;
	return `<div class="row"><input type="range" min="0" step="0.1" ${at} data-pct="${key}" aria-label="${name}, percent of pay"><label><input type="number" min="0" step="0.1" ${at} data-pct="${key}" aria-label="${name}, percent of pay">%</label><label>$<input type="number" min="0" step="100" ${at} data-amt="${key}" aria-label="${name}, dollars a year">a year</label><button ${at} data-max="${key}" aria-label="${name}, contribute the maximum">Max</button></div>`;
};
const side = (i, kind, name) => {
	const at = `type="number" min="0" data-p="${i}"`;
	return `<span class="split-key ${kind}">${name}</span><label><input ${at} step="0.5" data-split="${kind}Pct" aria-label="${name} contribution, percent of pay">%</label><label>$<input ${at} step="100" data-split="${kind}" aria-label="${name} contribution, dollars a year">a year</label>`;
};
$('who').innerHTML = [0, 1]
	.map(
		(i) => `<div id="who${i}"><h3 class="who" style="margin:0 0 8px">${i ? 'Spouse' : 'You'}</h3>
  <div class="grid" style="margin-bottom:14px">
    <label>Yearly pay before tax, $<input type="number" min="0" step="1000" data-p="${i}" data-k="salary"></label>
    <label>Age at end of year<input type="number" min="16" max="100" data-p="${i}" data-k="age"></label>
  </div></div>`
	)
	.join('');
$('people').innerHTML = [0, 1]
	.map(
		(i) => `<div class="person" id="person${i}">
  <h3 class="who" style="margin:${i ? 22 : 0}px 0 10px">${i ? 'Spouse' : 'You'}</h3>
  <div class="contrib">
    <div class="top"><h3 data-plan-name="${i}"></h3><select data-p="${i}" data-k="planType" aria-label="Type of plan at work"><option value="401k">401(k)</option><option value="403b">403(b)</option></select></div>
    <label class="check" style="margin:6px 0"><input type="checkbox" data-p="${i}" data-k="plan">I have a 401(k) or 403(b) at work</label>
    <div id="k${i}">${pair(i, 'kPct', 'Plan at work')}<small id="kInfo${i}"></small>
    <div class="split" role="group" aria-label="Pre-tax and Roth split">
      ${side(i, 'trad', 'Pre-tax')}${side(i, 'roth', 'Roth')}
      <div class="split-bar"><div class="split-ends"><span class="split-key trad" id="tradShare${i}"></span><span class="split-key roth" id="rothShare${i}"></span></div>
      <input type="range" min="0" max="100" step="1" data-p="${i}" data-split="share" aria-label="Split between pre-tax and Roth"></div>
    </div><small id="splitInfo${i}"></small>
    <div class="grid match" style="margin-top:10px"><label>Employer matches, %<input type="number" min="0" max="200" step="5" data-p="${i}" data-k="matchRate"></label><label>…on up to this % of pay<input type="number" min="0" max="100" step="0.5" data-p="${i}" data-k="matchUpTo"></label></div>
    <label style="margin-top:10px">Employer also adds, % of pay<input type="number" step="0.5" data-p="${i}" data-k="employerPct"></label>
    <small>Money you get even if you put in nothing. Your benefits information lists this and the match. The starting values are only an example.</small>
    <div id="service${i}"><label style="margin-top:10px">Extra from the 15-year rule, $ a year<input type="number" step="100" data-p="${i}" data-k="service15"></label>
    <small>Some schools, hospitals, churches and similar employers allow up to ${usd(FIXED.service15)} more after 15 years there. It depends on what you put in before, so ask your plan for your amount.</small></div>
    <label class="check" style="margin:12px 0 0"><input type="checkbox" data-p="${i}" data-k="afterTax">My plan allows after-tax contributions with Roth conversion ("mega backdoor Roth")</label>
    <div id="after${i}">${pair(i, 'afterPct', 'After-tax contributions')}<small id="afterInfo${i}"></small></div></div>
  </div>
  <div class="contrib">
    <div class="top"><h3>IRA</h3><select data-p="${i}" data-k="iraType" aria-label="IRA type"><option value="roth">Roth</option><option value="trad">Traditional</option><option value="backdoor">Backdoor Roth</option></select></div>
    ${pair(i, 'iraPct', 'IRA')}<small id="iraInfo${i}"></small>
    <label id="balance${i}" style="margin-top:10px">Pre-tax money you already have in traditional, SEP or SIMPLE IRAs, $<input type="number" step="1000" data-p="${i}" data-k="iraBalance"></label>
  </div></div>`
	)
	.join('');

$('hsaPair').innerHTML = pair(0, 'hsaPct', 'HSA');

const IRA_NAMES = { roth: 'Roth IRA', trad: 'Traditional IRA', backdoor: 'Backdoor Roth IRA' };

const holder = (el) => (el.dataset.p === undefined ? S : S.persons[el.dataset.p]);
// The page's number boxes get their range from the same rules that clean the values.
document.querySelectorAll('input[type=number][data-k]').forEach((el) => {
	const rule = RULES[el.dataset.k];
	el.min = rule.min;
	el.max = rule.max;
});

const EXAMPLE = JSON.stringify(cleanState(DEFAULTS));
// Screen readers hear only the take-home, once the numbers settle.
let announced, announceTimer;
function announce(message) {
	clearTimeout(announceTimer);
	announced ??= message; // nothing to say when the page opens
	announceTimer = setTimeout(() => {
		if (message !== announced) $('announce').textContent = announced = message;
	}, 800);
}

function render({ save = true } = {}) {
	const r = compute(S),
		Y = FED[S.year],
		joint = S.status === 'mfj',
		plan = planName(r.people),
		m = (x) => x / 12;
	if (save && remember && !savePlan(S)) {
		remember = $('remember').checked = false;
		showNote('resetMsg', 'warn', "This browser didn't let Meowney save your numbers. Use Export plan to keep them.");
	}

	document.querySelectorAll('[data-k]').forEach((el) => {
		const v = holder(el)[el.dataset.k];
		el.type === 'checkbox' ? (el.checked = v) : setValue(el, typeof v === 'number' ? +v.toFixed(2) : v);
	});
	$('person1').hidden = $('who1').hidden = !joint;
	document.querySelectorAll('.who').forEach((el) => (el.hidden = !joint));
	$('statePctRow').hidden = $('statePctHint').hidden = S.state !== 'other';
	$('youngRow').hidden = S.state !== 'MA' || S.kids === 0;
	$('hsaRow').hidden = S.hsaCover === 'none';
	const careReason =
		joint && r.fsaCareLimit < FIXED.dependentCare.most
			? ", because it can't be more than the lower-paid spouse earns"
			: '';
	$('fsaInfo').textContent =
		`Yearly limits: ${usd(FED[S.year].fsa)} for health, ${usd(r.fsaCareLimit)} for dependent care${careReason}.` +
		(S.fsaHealth > r.fsaHealth || S.fsaCare > r.fsaCare ? ' Only the amount allowed is counted.' : '') +
		(r.fsa > 0 ? ' Skips income tax and payroll tax. You can lose money you do not spend in time.' : '');
	$('hsaSpouseRow').hidden = !(joint && S.hsaCover === 'family' && S.persons[1].age >= 55);

	const show = (i, key) => {
		const { limit, amount, base } = account(r, i, key),
			at = `[data-p="${i}"]`,
			atMax = limit > 0 && amount >= limit - 0.5;
		const cap = sliderMax({ limit, base }),
			pct = base > 0 ? +((amount / base) * 100).toFixed(1) : 0;
		document.querySelectorAll(`${at}[data-pct="${key}"]`).forEach((el) => {
			el.disabled = !(limit > 0);
			if (el.type === 'range') el.max = cap;
			setValue(el, el.type === 'range' && atMax ? cap : pct);
		});
		const dollars = document.querySelector(`${at}[data-amt="${key}"]`),
			max = document.querySelector(`${at}[data-max="${key}"]`);
		dollars.disabled = !(limit > 0);
		setValue(dollars, Math.round(amount));
		max.disabled = !(limit > 0) || atMax;
	};
	const amountLine = (amount, limit) =>
		`${usd(m(amount))} a month. ` +
		(limit <= 0
			? 'There is no pay left to put in.'
			: amount >= limit - 0.5
				? `You're at your ${usd(limit)} maximum.`
				: `Your maximum is ${usd(limit)} a year.`);
	document.querySelectorAll('[data-plan-name="all"]').forEach((el) => (el.textContent = plan));
	r.people.forEach((p, i) => {
		$('k' + i).hidden = !p.plan;
		show(i, 'kPct');
		show(i, 'afterPct');
		show(i, 'iraPct');
		$('after' + i).hidden = !p.afterTax;
		$('service' + i).hidden = p.planType !== '403b';
		document.querySelector(`[data-plan-name="${i}"]`).textContent = planName([{ ...p, plan: true }]);
		$('afterInfo' + i).textContent =
			amountLine(p.after, p.afterLimit) + ' No tax break now, but it grows tax-free once converted to Roth.';
		$('balance' + i).hidden = p.iraType !== 'backdoor';
		$('kInfo' + i).textContent =
			amountLine(p.k, p.kLimit) +
			(p.match + p.employer > 0 ? ` Your employer adds ${usd(p.match + p.employer)} a year.` : '');
		const ofPay = (x) => (p.salary > 0 ? +((x / p.salary) * 100).toFixed(1) : 0);
		const split = {
			trad: Math.round(p.kTrad),
			tradPct: ofPay(p.kTrad),
			roth: Math.round(p.kRoth),
			rothPct: ofPay(p.kRoth),
			// The bar reads left to right, pre-tax then Roth, so the handle sits at the pre-tax share.
			share: p.k > 0 ? Math.round((p.kTrad / p.k) * 100) : 100
		};
		document.querySelectorAll(`[data-p="${i}"][data-split]`).forEach((el) => {
			el.disabled = !((el.type === 'range' ? p.k : p.kLimit) > 0);
			setValue(el, split[el.dataset.split]);
		});
		const slider = document.querySelector(`[data-p="${i}"][data-split="share"]`),
			ends = [`Pre-tax ${split.share}%`, `Roth ${100 - split.share}%`];
		slider.style.setProperty('--split', split.share + '%');
		slider.setAttribute('aria-valuetext', ends.join(', '));
		$('tradShare' + i).textContent = ends[0];
		$('rothShare' + i).textContent = ends[1];
		$('splitInfo' + i).textContent =
			p.k > 0
				? `Drag to divide your ${usd(p.k)}. The boxes show percent of your pay before tax. The full amount goes in either way. Tax on the Roth part comes out of your take-home now, and tax on the pre-tax part comes later, when you withdraw it.`
				: 'Enter an amount for either one to start.';
		$('iraInfo' + i).textContent =
			p.rothLimit <= 0 && p.iraType === 'roth' && r.gross > 0
				? 'Your income is too high to put money directly into a Roth IRA. Choose Backdoor Roth to see the workaround.'
				: amountLine(p.ira, p.iraLimit) +
					(p.iraLimit > 0 && p.iraType === 'roth' && p.rothLimit < Y.ira
						? ' It is reduced because of your income.'
						: '') +
					(p.iraType === 'backdoor' ? ' Goes into a traditional IRA, then gets converted to Roth.' : '') +
					(joint ? ' The percentage is of household pay.' : '');
	});
	show(0, 'hsaPct');
	$('hsaInfo').textContent =
		S.hsaCover === 'none'
			? 'You need a high-deductible health plan to use an HSA. If you have one, choose your coverage.'
			: (r.hsaEmployer > 0 && r.hsaLimit < 1
					? 'Your employer already fills the yearly limit.'
					: amountLine(r.hsa, r.hsaLimit) +
						(S.hsaVia === 'paycheck'
							? ' Skips income tax and payroll tax.'
							: ' Lowers income tax, but not Social Security or Medicare.')) +
				(S.persons[0].age >= 65 ? ' Count only the months before Medicare starts.' : '') +
				(S.hsaMonths < 12
					? ' If you are covered on December 1, you may qualify for the full-year limit, but only if you stay covered all of the next year.'
					: '');

	renderBudget(S, r);
	renderOutlook(r);
	renderSteps(r);

	$('heroLab').textContent = joint ? 'Household monthly take-home' : 'Monthly take-home';
	$('hero').textContent = usd(m(r.net));
	$('heroSub').textContent = `after taxes, savings and deductions, or ${usd(r.net / 26)} every two weeks`;

	const groups = [
		['Take-home', r.net, 'take'],
		[
			'Taxes',
			r.taxes,
			'tax',
			[
				['Federal income tax', r.federal],
				['Social Security and Medicare', r.fica],
				['State income tax', r.state],
				['State paid leave', r.programs]
			]
		],
		[
			'Your savings',
			r.saved,
			'save',
			[
				['Pre-tax ' + plan, r.people.reduce((sum, p) => sum + p.kTrad, 0)],
				['Roth ' + plan, r.people.reduce((sum, p) => sum + p.kRoth, 0)],
				['After-tax ' + plan, r.after],
				['IRA', r.ira],
				['HSA', r.hsa]
			]
		],
		[
			'Other deductions',
			r.other,
			'other',
			r.fsa > 0
				? [
						['Premiums and other pre-tax', r.pretax],
						['FSA', r.fsa],
						['After-tax deductions', r.posttax]
					]
				: undefined
		]
	];
	const share = (x) => (r.gross > 0 ? ((x / r.gross) * 100).toFixed(0) + '%' : '0%');
	$('bar').innerHTML = groups
		.filter((g) => g[1] > 0)
		.map(
			([n, v, c]) =>
				`<i tabindex="0" role="img" aria-label="${n}: ${usd(m(v))} a month, ${share(v)} of pay" data-tip="${n}: ${usd(m(v))} (${share(v)})" style="flex:${v} 1 0;background:var(--c-${c})"></i>`
		)
		.join('');
	const line = (n, v, cls = '', key = '') =>
		`<tr class="${cls}"><td>${key}${n}</td><td>${usd(m(v))}</td><td>${usd(v)}</td></tr>`;
	$('flow').innerHTML =
		`<tr><th scope="col"></th><th scope="col">Month</th><th scope="col">Year</th></tr>` +
		line('Pay before tax', r.gross, 'group') +
		groups
			.slice(1)
			.filter((g) => g[1] > 0)
			.map(
				([n, v, c, subs]) =>
					line(n, v, 'group', `<span class="key" style="background:var(--c-${c})"></span>`) +
					(subs || [])
						.filter((x) => x[1] > 0)
						.map((x) => line(...x, 'sub'))
						.join('')
			)
			.join('') +
		line('Take-home', r.net, 'total', '<span class="key" style="background:var(--c-take)"></span>');

	// Don't judge numbers nobody entered.
	const example = JSON.stringify(S) === EXAMPLE,
		feeling = example ? 'calm' : mood(r);
	const cat = $('cat');
	if (cat.dataset.mood !== feeling || !cat.classList.contains('wave')) {
		cat.dataset.mood = feeling;
		cat.classList.remove('wave');
		cat.getBoundingClientRect();
		cat.classList.add('wave'); // restart the animation
	}
	const used = limitsUsed(r),
		// Rounded down, so 99.6% never reads as finished.
		percent = Math.floor((used ?? 0) * 100 + 1e-9) + '%',
		accounts = [
			[plan, 'kLimit'],
			['IRA', 'iraLimit']
		]
			.filter(([, limit]) => r.people.some((p) => p[limit] > 0))
			.map(([name]) => name)
			.join(' and ');
	$('catSay').textContent = {
		celebrating: `恭喜发财 (congratulations, and may you get rich)! You maxed out your ${accounts}.`,
		calm: example
			? 'These are example numbers. Enter yours to get started.'
			: used === null
				? 'Money is coming your way.'
				: `Over halfway: ${percent} of your ${accounts} limit. Keep going!`,
		crying: `吃土 (eating dirt, or broke)! You're at ${percent} of your ${accounts} limit. Reach 50% to cheer the cat up.`,
		worried: r.net < 0 ? "Uh oh, that's more than you earn." : "Psst, you're leaving free money on the table."
	}[feeling];
	cat.setAttribute('aria-label', `A lucky cat, ${feeling}`);
	$('usedLine').hidden = used === null;
	$('usedText').textContent = `${percent} of your ${accounts} limit used`;
	$('usedMeter').style.width = (used ?? 0) * 100 + '%';
	$('peekCat').textContent = { celebrating: '🤑', calm: '😺', crying: '😿', worried: '🙀' }[feeling];
	$('peekPay').textContent = usd(m(r.net));
	announce(`${$('heroLab').textContent} ${usd(m(r.net))}`);
	$('peekUsed').textContent = used === null ? '' : `${percent} of limits`;

	const alerts = [],
		note = (cls, t) => alerts.push(`<div class="note ${cls}">${t}</div>`);
	if (r.net < 0)
		note(
			'warn',
			'Your contributions and deductions are more than your pay after tax. Lower a percentage to get back above zero.'
		);
	r.people.forEach((p, i) => {
		if (p.missedMatch > 1)
			note(
				'warn',
				`${i ? 'Your spouse is' : 'You are'} missing ${usd(p.missedMatch)} a year of employer match. Contribute at least ${+p.matchUpTo.toFixed(1)}% to the ${planName([p])} to get all of it.`
			);
	});
	if (r.fsaHealth > 0 && S.hsaCover !== 'none')
		note(
			'warn',
			"A regular health FSA usually means you can't contribute to an HSA. A limited one, for dental and vision only, is fine."
		);
	const cost = compute(withoutSaving(S)).net - r.net;
	if (r.saved > 0)
		note(
			'good',
			`You save ${usd(m(r.saved))} a month${r.match + r.employer > 0 ? ` and your employer adds ${usd(m(r.match + r.employer))}` : ''}. Because of tax breaks, it lowers your take-home by ${usd(m(cost))}.`
		);
	const refund = r.refund.child + r.refund.earned + r.refund.state;
	if (refund > 1)
		note(
			'good',
			`You may also get about ${usd(refund)} back after filing your tax return, from ${[
				r.refund.child > 1 && 'the child tax credit',
				r.refund.earned > 1 && 'the earned income credit',
				r.refund.state > 1 && 'state credits'
			]
				.filter(Boolean)
				.join(', ')
				.replace(/, ([^,]*)$/, ' and $1')}. It isn't part of your monthly take-home.`
		);
	if (S.adj.federal || S.adj.state)
		note(
			'',
			`Income taxes are adjusted to match your paystub. <button class="link" id="clearAdj">Remove adjustment</button>`
		);
	// Leave unchanged alerts alone: replacing a button mid-click would swallow the click.
	if ($('alerts').innerHTML !== alerts.join('')) $('alerts').innerHTML = alerts.join('');

	$('limTitle').textContent = `Your ${S.year} limits`;
	const rows = [];
	r.people.forEach((p, i) => {
		const who = joint ? (i ? 'Spouse ' : 'Your ') : '';
		if (p.plan) rows.push([who + planName([p]), p.kLimit, p.k]);
		if (p.plan && p.afterTax) rows.push([who + 'after-tax ' + planName([p]), p.afterLimit, p.after]);
		rows.push([who + IRA_NAMES[p.iraType], p.iraLimit, p.ira]);
	});
	if (r.hsaLimit) rows.push(['HSA', r.hsaLimit, r.hsa]);
	$('limits').innerHTML =
		`<tr><th scope="col">Account</th><th scope="col">Limit</th><th scope="col">You're at</th><th scope="col">Left</th></tr>` +
		rows
			.map(
				([n, l, a]) =>
					`<tr><td>${n}<div class="meter"><i class="savings" style="width:${l > 0 ? Math.min(100, (a / l) * 100) : 0}%"></i></div></td><td>${usd(l)}</td><td>${usd(a)}</td><td>${usd(pos(l - a))}</td></tr>`
			)
			.join('');
	const notes = [],
		[lo, hi] = Y.roth[S.status];
	notes.push(
		`Roth IRA: the limit shrinks once income passes ${usd(lo)} and reaches zero at ${usd(hi)}. Your income for this test is ${usd(r.magi)}.`
	);
	if (r.people.some((p) => p.iraType === 'roth' && p.rothLimit < Y.ira))
		notes.push(`Pre-tax ${plan} and HSA money lowers that income, so raising them can reopen Roth IRA room.`);
	r.people.forEach((p) => {
		if (p.iraType === 'trad' && p.ira > p.iraDeduct + 1)
			notes.push(
				`Traditional IRA: only ${usd(p.iraDeduct)} of ${usd(p.ira)} is tax-deductible at your income, because of a retirement plan at work.`
			);
		if (p.converted > 1)
			notes.push(
				`Backdoor Roth: ${usd(p.converted)} of the ${usd(p.ira)} you convert is taxed, because of the pre-tax money already in your IRAs. Moving that money into your plan at work first can avoid this.`
			);
		if (p.kRoth > (p.k * p.rothShare) / 100 + 1)
			notes.push(
				`${usd(p.forcedRoth)} of the ${planName([p])} is catch-up money that must go in as Roth, because pay is over ${usd(Y.rothCatchupWage)}.`
			);
	});
	$('limNotes').innerHTML = notes.map((t) => `<small style="margin-top:10px">${t}</small>`).join('');
}

function renderSteps(r) {
	const plan = planName(r.people);
	const adjusted = S.adj.federal || S.adj.state ? ' Adjusted to match your paystub.' : '';
	const about = {
		premiums: ['Health premiums and other pre-tax', 'Taken out before federal tax.'],
		fsa: ['FSA', 'Taken out before federal tax, to pay for health or dependent care costs.'],
		hsa: [
			'HSA',
			S.hsaVia === 'paycheck'
				? 'Taken out before federal tax.'
				: 'You pay this from your bank account. It lowers income tax only.'
		],
		k: ['Traditional ' + plan, 'Lowers income tax, but not Social Security or Medicare.'],
		federal: ['Federal income tax', `Worked out on ${usd(r.agi)}, less your standard deduction.${adjusted}`],
		fica: ['Social Security and Medicare', 'Worked out on pay after premiums, FSA and paycheck HSA money only.'],
		state: [
			'State income tax',
			(S.state === 'other'
				? `${S.statePct}% of ${usd(r.agi)}, the rate you entered.`
				: `Uses ${STATES[S.year][S.state].n}'s own deductions and credits.`) + adjusted
		],
		programs: ['State paid leave', 'Massachusetts Paid Family and Medical Leave.'],
		rothK: ['Roth ' + plan, 'No tax break now. Tax-free in retirement.'],
		after: ['After-tax ' + plan, 'No tax break now.'],
		ira: ['IRA', 'You usually pay this yourself from your bank account.'],
		posttax: ['After-tax deductions', 'Taken out after tax.']
	};
	const row = (cls, name, why, year) =>
		`<tr class="${cls}"><td>${name}${why && `<small>${why}</small>`}</td><td>${usd(year / 12)}</td><td>${usd(year)}</td></tr>`;
	const { planned, left } = budgetSummary(S, r);
	$('steps').innerHTML =
		'<tr><th scope="col"></th><th scope="col">Month</th><th scope="col">Year</th></tr>' +
		row('group', 'Pay before tax', '', r.gross) +
		paySteps(r)
			.map(([key, amount]) => row('', '− ' + about[key][0], about[key][1], amount))
			.join('') +
		row('total', '= Take-home', '', r.net) +
		row('', '− Your budget', 'Everything you entered below.', planned * 12) +
		row('total', '= Left to plan', '', left * 12);
	$('stepsNote').textContent =
		`The guidelines below are shares of ${usd((r.net + r.saved) / 12)} a month: your take-home plus the ${usd(r.saved / 12)} you save from your pay.` +
		(r.match + r.employer > 0
			? ` Your employer's money isn't counted, because it goes straight into your ${plan}.`
			: '');
}

function renderOutlook(r) {
	const p = projectSavings(S, r);
	$('fit').textContent = `Keep ${usd(S.floor)}, save the rest`;
	$('growthTotal').textContent = usd(p.total);
	$('growthPeek').textContent = `${usd(p.total)} by ${S.retireAge}`;
	$('growthSub').textContent =
		p.years > 0
			? `by age ${S.retireAge}, in today's dollars. That could pay about ${usd(p.monthlyIncome)} a month.`
			: 'Choose a retirement age above your age now.';
	const row = (name, value) => `<tr><td>${name}</td><td>${usd(value)}</td></tr>`;
	$('growthTable').innerHTML =
		row('Saved already', S.nestEgg) +
		row(`Added over ${p.years} years, ${usd(p.yearly)} a year with employer money`, p.added) +
		row('Growth', p.growth) +
		p.ages.map(({ age, value }) => row(`Total at age ${age}`, value)).join('');

	const t = traditionalSavings(S);
	$('rothAdvice').textContent = t
		? `Traditional saves you ${usd(t.saved)} in tax this year on ${usd(t.amount)} of ${planName(r.people)} money, or ${t.rate.toFixed(0)}%. ` +
			`Roth comes out ahead if you expect to pay more than ${t.rate.toFixed(0)}% on withdrawals in retirement. Traditional does if you expect less.`
		: `Add a ${planName(r.people)} contribution to compare the two.`;
}

const clearMsg = (...ids) => ids.forEach((id) => ($(id).textContent = ''));
// Big changes can be undone until the next edit.
let undo = null;
const UNDO = ' <button class="link" data-undo>Undo</button>';
const update = (next) => {
	S = next;
	undo = null;
	clearMsg('fitMsg', 'transferMsg', 'resetMsg', 'restMsg');
	render();
};
function updateWithUndo(next, noteId, html) {
	const before = { plan: S, remember };
	update(next);
	undo = () => {
		remember = $('remember').checked = before.remember;
		update(before.plan);
		showNote(noteId, '', 'Your earlier numbers are back.');
	};
	showNote(noteId, 'good', html + UNDO);
}

document.addEventListener('input', (e) => {
	const el = e.target,
		{ k: key, pct, amt, split } = el.dataset,
		person = el.dataset.p === undefined ? null : +el.dataset.p;
	if (pct || amt)
		return update(
			setContribution(
				S,
				person,
				pct || amt,
				amt ? 'dollars' : el.type === 'range' ? 'slider' : 'percent',
				parseNumber(el.value)
			)
		);
	if (split)
		return update(setSplit(S, person, split, split === 'share' ? 100 - parseNumber(el.value) : parseNumber(el.value)));
	const budgeted = budgetInput(S, el);
	if (budgeted) return update(budgeted);
	if (!key) return;
	const value =
		el.type === 'checkbox' ? el.checked : el.type === 'number' || key === 'year' ? parseNumber(el.value) : el.value;
	const hadAdj = S.adj.federal || S.adj.state;
	clearFieldNote(el);
	update(setField(S, person, key, value));
	if (hadAdj && !(S.adj.federal || S.adj.state)) {
		clearMsg('stubMsg');
		fieldNote(el, 'Your paystub correction no longer applies, so taxes are estimated again.');
	}
});
// Browsers change a focused number box when you scroll over it. Leaving the box first lets the page scroll instead.
document.addEventListener(
	'wheel',
	(e) => {
		if (e.target.type === 'number' && e.target === document.activeElement) e.target.blur();
	},
	{ passive: true }
);
// Say so when an entry had to be changed to an allowed value.
document.addEventListener('change', (e) => {
	const el = e.target,
		{ k: key } = el.dataset;
	if (!key || el.type !== 'number') return;
	const kept = holder(el)[key],
		{ min, max } = RULES[key],
		number = (n) => n.toLocaleString('en-US');
	const typed = parseNumber(el.value);
	if (typed === kept) return;
	fieldNote(
		el,
		typed < min || typed > max
			? `Enter ${number(min)} to ${number(max)}. Using ${number(kept)}.`
			: `Whole numbers only. Using ${number(kept)}.`
	);
});
document.addEventListener('focusout', () => setTimeout(() => render({ save: false })));
document.addEventListener('click', (e) => {
	const { max, p } = e.target.dataset;
	if (max) update(setContribution(S, +p, max, 'max'));
	if (e.target.id === 'clearAdj') update({ ...S, adj: NO_ADJ });
	const before = S;
	const budgeted = budgetClick(S, compute(S), e.target);
	if (budgeted) update(budgeted);
	if (e.target.id === 'restToSavings') showNote('restMsg', ...savingsMessage(before, S, compute(S)));
	if (e.target.dataset.add) document.querySelector(`[data-category="${S.budget.length - 1}"]`)?.focus();
	if (e.target.id === 'budgetToFloor')
		showNote(
			'budgetMsg',
			'good',
			`"Least I can live on" is now ${usd(S.floor)}. Click "${$('fit').textContent}" near the top to put the rest into retirement.`
		);
	if (e.target.dataset.undo !== undefined) undo?.();
});

function fit(floor) {
	const { state, reachable, best } = fillAccounts(S, floor);
	if (!reachable)
		return showNote('fitMsg', 'warn', `Even with no savings, take-home is ${usd(best)} a month. Enter a lower amount.`);
	const r = compute(state);
	updateWithUndo(
		state,
		'fitMsg',
		`${isFull(r) ? 'Every account is maxed out.' : 'Your contributions are set.'} You'd save ${usd(r.saved)} a year and keep ${usd(r.net / 12)} a month.`
	);
}
$('fit').onclick = () => fit(S.floor);
$('max').onclick = () => fit(0);
const STUB_PROBLEMS = {
	'no-gross': 'Enter your gross pay first.',
	'too-large': 'That gross pay is too large. Check the amount.',
	'over-gross':
		'These deductions add up to more than gross pay. Check that you used the "current" column, not year-to-date.'
};
$('applyStub').onclick = () => {
	const stub = cleanStub(
		Object.fromEntries(
			['freq', 'gross', 'fed', 'state', 'k', 'after', 'hsa', 'pre', 'post'].map((key) => [
				key,
				parseNumber($('s-' + key).value)
			])
		)
	);
	const problem = stubProblem(stub);
	if (problem) return showNote('stubMsg', 'warn', STUB_PROBLEMS[problem]);
	const { state, calibrated } = applyPaystub(S, stub);
	update(state);
	showNote(
		'stubMsg',
		'good',
		calibrated
			? 'Done. Your pay, deductions and income taxes now follow your paystub.'
			: "Done. Your pay and deductions now follow your paystub. Income tax is still an estimate, because one paystub can't show tax for two incomes."
	);
};
// Save a copy to a file, or load one back.
function download(name, type, text) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(new Blob([text], { type }));
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$('exportPlan').onclick = () => {
	download('meowney-plan.json', 'application/json', toFile(S));
	showNote(
		'transferMsg',
		'',
		'Saved to your downloads. It holds your pay and budget, so only share it with people you trust.'
	);
};
// The mark at the start tells Excel the file is UTF-8, so names in any language show correctly.
$('exportSheet').onclick = () => download('meowney-budget.csv', 'text/csv', '\uFEFF' + toSpreadsheet(S));
$('importPlan').onclick = () => $('importFile').click();
const IMPORT_PROBLEMS = {
	'not-a-plan': "That file isn't a Meowney plan. Choose the .json file you exported.",
	'too-large': 'That file is too large to be a Meowney plan.',
	'other-version': 'That plan was made by a different version of Meowney.'
};
$('importFile').onchange = async (e) => {
	const file = e.target.files[0];
	if (!file) return;
	const result = file.size > MAX_IMPORT_BYTES ? { problem: 'too-large' } : fromFile(await file.text());
	e.target.value = ''; // so choosing the same file again still counts as a change
	if (result.problem) return showNote('transferMsg', 'warn', IMPORT_PROBLEMS[result.problem]);
	updateWithUndo(result.plan, 'transferMsg', 'Your plan is loaded.' + changedNote(result));
};
$('remember').onchange = (e) => {
	remember = e.target.checked;
	clearMsg('resetMsg');
	if (!remember) forgetPlan();
	render();
};
$('reset').onclick = () => {
	document.querySelectorAll('#stub input').forEach((i) => (i.value = ''));
	clearMsg('stubMsg', 'budgetMsg');
	updateWithUndo(cleanState(DEFAULTS), 'resetMsg', 'Everything is back to the starting example.');
	remember = $('remember').checked = false;
	forgetPlan();
};
// Two open tabs: follow the other one's changes, so neither overwrites or deletes what it saved.
onOtherTab((change) => {
	if (!remember) return;
	if (change?.plan) S = change.plan;
	else remember = $('remember').checked = false;
	undo = null;
	// Saving here would make the other tab react in turn, and the two could go back and forth forever.
	render({ save: false });
});
// On phones, keep the result in view once the main one scrolls away.
new IntersectionObserver(([entry]) => $('peek').classList.toggle('show', !entry.isIntersecting)).observe($('hero'));
$('peek').onclick = () => $('hero').scrollIntoView({ block: 'center' });
render();
