// Loads the engine script out of the page, plus helpers for building test plans.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export const html = readFileSync(new URL('../meowney.html', import.meta.url), 'utf8');
export const engineSource = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
export const E = new Function(engineSource + `; return { RATES, FED, STATES, STATE_CHANGES, PROGRAMS, DEFAULTS, RULES, MAXED, MAX_MONEY, bracketTax, phaseLimit,
  compute, optimize, applyPaystub, cleanState, cleanStub, stubProblem, parseNumber, setField, setContribution, fillAccounts, account, isFull, mood };`)();

// A plain plan: Texas, 2027, single, $100k, no contributions or deductions.
export const plan = (top = {}, me = {}, spouse = {}) => ({ ...E.DEFAULTS, state: 'TX', pretaxMo: 0, ...top,
  persons: [{ ...E.DEFAULTS.persons[0], salary: 100000, kPct: 0, iraPct: 0, ...me }, { ...E.DEFAULTS.persons[1], ...spouse }] });
export const run = (...args) => E.compute(plan(...args));
export const near = (actual, expected, tolerance = .01, label = '') => assert.ok(Math.abs(actual - expected) <= tolerance, `${label} got ${actual}, expected ${expected}`);

// Repeatable random numbers, so a failure can be reproduced.
export function random(seed) {
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return { next, pick: list => list[Math.floor(next() * list.length)] };
}
export function randomPlan({ next, pick }) {
  const person = () => ({ salary: Math.round(pick([0, 30000, 90000, 200000, 600000]) * next()), age: pick([25, 50, 55, 61, 65, 70]), plan: next() < .8, kPct: 100 * next(),
    kType: pick(['trad', 'roth']), matchRate: pick([0, 50, 100]), matchUpTo: pick([0, 4, 6]), iraPct: 20 * next(), iraType: pick(['roth', 'trad']) });
  return { ...E.DEFAULTS, year: pick(E.RULES.year.choices), status: pick(E.RULES.status.choices), state: pick(E.RULES.state.choices), kids: pick([0, 0, 1, 3]),
    localPct: pick([0, 3]), hsaCover: pick(['none', 'self', 'family']), hsaPct: 10 * next(), pretaxMo: pick([0, 200]), posttaxMo: pick([0, 50]), persons: [person(), person()] };
}
