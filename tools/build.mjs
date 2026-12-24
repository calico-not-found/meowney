// Combines src/ into meowney.html, the one file people open. Use --check to only verify it is up to date.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Each module may only import from the ones before it.
export const MODULES = [
	'tax-data.js',
	'calculate.js',
	'inputs.js',
	'plan.js',
	'budget.js',
	'insights.js',
	'transfer.js',
	'page.js',
	'storage.js',
	'budget-view.js',
	'app.js'
];
const OUTPUT = new URL('../meowney.html', import.meta.url);
export const readSource = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');

export const scriptHash = (code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`;

export function build() {
	const modules = MODULES.map((name, i) => {
		const code = readSource(name);
		for (const [, from] of code.matchAll(/from '\.\/([^']+)'/g)) {
			if (MODULES.indexOf(from) < 0 || MODULES.indexOf(from) >= i) throw new Error(`${name} can't import ${from}`);
		}
		return code.replace(/^import [^;]*;\n/gm, '').replace(/^export /gm, '');
	});
	const script = `\n(() => {\n'use strict';\n${modules.join('\n')}})();\n`;
	if (/<\/script/i.test(script)) throw new Error('A script contains </script');
	const parts = {
		'<!-- styles -->': `<style>\n${readSource('styles.css')}</style>`,
		'<!-- script -->': `<script>${script}</script>`,
		"'SCRIPT_HASH'": scriptHash(script)
	};
	return Object.entries(parts).reduce((page, [marker, content]) => {
		if (page.split(marker).length !== 2) throw new Error(`index.html needs exactly one ${marker}`);
		return page.replace(marker, () => content);
	}, readSource('index.html'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const page = build();
	if (!process.argv.includes('--check')) writeFileSync(OUTPUT, page);
	else if (readFileSync(OUTPUT, 'utf8') !== page) {
		console.error('meowney.html is out of date. Run: npm run build');
		process.exit(1);
	}
}
