// Looks ahead: what savings could grow to, and whether Roth or traditional fits better.
import { compute } from './calculate.js';

// Value after some years, adding the same amount at the end of each year.
export function futureValue(start, yearly, rate, years) {
	const growth = (1 + rate) ** years;
	return start * growth + (rate === 0 ? yearly * years : (yearly * (growth - 1)) / rate);
}

// In today's dollars, because returnPct is the return above inflation. r is the result of compute().
export function projectSavings(s, r) {
	const age = s.persons[0].age,
		years = Math.max(0, s.retireAge - age),
		yearly = r.saved + r.match,
		at = (n) => futureValue(s.nestEgg, yearly, s.returnPct / 100, n);
	const total = at(years),
		added = yearly * years;
	const ages = [10, 20, 30].filter((n) => n < years).map((n) => ({ age: age + n, value: at(n) }));
	return { years, yearly, total, added, growth: total - added - s.nestEgg, ages, monthlyIncome: (total * 0.04) / 12 };
}

// Tax saved this year by making the same 401(k) contributions traditional instead of Roth. Null without contributions.
export function traditionalSavings(s) {
	const as = (kType) => compute({ ...s, persons: s.persons.map((p) => ({ ...p, kType })) });
	const traditional = as('trad'),
		amount = traditional.people.reduce((total, p) => total + p.kTrad, 0);
	if (amount < 1) return null;
	const saved = as('roth').taxes - traditional.taxes;
	return { amount, saved, rate: (saved / amount) * 100 };
}
