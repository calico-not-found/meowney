// Keeps a plan in this browser, but only once someone ticks "Remember my numbers".
import { fromFile, readPlan, toFile } from './transfer.js';

const KEY = 'meowney-plan-2';
// Older copies save here, newest first. They drop settings they don't know, so they must not share a key with this one.
const OLD_KEYS = ['meowney-plan', 'paycheck-planner-v1'];
const forgetOld = () => OLD_KEYS.forEach((key) => localStorage.removeItem(key));

// Same results as fromFile. Also reads plans saved before they used the export format.
export function readSaved(text) {
	const result = fromFile(text);
	if (result.problem !== 'not-a-plan') return result;
	try {
		const old = JSON.parse(text);
		if (Array.isArray(old.persons)) return readPlan(old);
	} catch {}
	return result;
}

// Null when nothing is saved or the browser doesn't allow storage.
export function loadPlan() {
	try {
		const text = [KEY, ...OLD_KEYS].map((key) => localStorage.getItem(key)).find((saved) => saved !== null) ?? null;
		return text === null ? null : readSaved(text);
	} catch {
		return null;
	}
}
// False if the browser refused.
export function savePlan(s) {
	try {
		localStorage.setItem(KEY, toFile(s));
		forgetOld();
		return true;
	} catch {
		return false;
	}
}
export function forgetPlan() {
	try {
		localStorage.removeItem(KEY);
		forgetOld();
	} catch {}
}
// Runs when another tab saves or forgets the plan.
export const onOtherTab = (react) =>
	window.addEventListener('storage', (e) => {
		if (e.key === KEY || e.key === null) react(e.newValue ? readSaved(e.newValue) : null);
	});
