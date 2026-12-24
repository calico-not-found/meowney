// Small helpers shared by the page code.
export const $ = (id) => document.getElementById(id);
export const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
// html must be built from our own text and numbers. Anything a person typed goes through textContent or value instead.
export const showNote = (id, kind, html) => ($(id).innerHTML = `<div class="note ${kind}">${html}</div>`);
// Leave a box alone while someone is typing in it.
export const setValue = (el, value) => {
	if (el !== document.activeElement || el.type === 'range') el.value = value;
};
// A short message under one box.
export const clearFieldNote = (el) => el.parentElement.querySelector('.field-note')?.remove();
export function fieldNote(el, text) {
	clearFieldNote(el);
	const note = document.createElement('small');
	note.className = 'field-note';
	note.setAttribute('role', 'status');
	note.textContent = text;
	el.parentElement.append(note);
}
