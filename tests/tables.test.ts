import { describe, expect, test } from '@jest/globals';
import {
	applyTableDirection,
	applyTableDirections,
	arabicShare,
	clearTableDirections,
	directionForText,
	hasNoLetters,
} from '../tables';

const options = { enabled: true, arabicRatio: 0.5 };

function readingTable(rows: string[][]): HTMLElement {
	const root = document.createElement('div');
	root.className = 'markdown-preview-view';
	const table = document.createElement('table');
	for (const row of rows) {
		const tr = table.createTBody ? table.insertRow() : document.createElement('tr');
		for (const text of row) {
			const td = tr.insertCell();
			td.textContent = text;
		}
	}
	root.appendChild(table);
	document.body.appendChild(root);
	return table;
}

function livePreviewTable(rows: string[][]): HTMLElement {
	const source = document.createElement('div');
	source.className = 'markdown-source-view';
	const widget = document.createElement('div');
	widget.className = 'cm-table-widget';
	const table = document.createElement('table');
	for (const row of rows) {
		const tr = table.insertRow();
		for (const text of row) {
			const td = tr.insertCell();
			const wrapper = document.createElement('div');
			wrapper.className = 'table-cell-wrapper';
			wrapper.setAttribute('dir', 'auto');
			wrapper.textContent = text;
			td.appendChild(wrapper);
		}
	}
	widget.appendChild(table);
	source.appendChild(widget);
	document.body.appendChild(source);
	return table;
}

describe('direction detection', () => {
	test('Arabic text is rtl, English is ltr, no letters is null', () => {
		expect(directionForText('قلبي واحد طعمية', 0.5)).toBe('rtl');
		expect(directionForText('one falafel', 0.5)).toBe('ltr');
		expect(directionForText('# 1. 2 3', 0.5)).toBeNull();
	});

	test('mixed table follows the threshold', () => {
		const text = 'باراسيتامول Paracetamol 500 mg قرص';
		const share = arabicShare(text);
		expect(share).toBeGreaterThan(0);
		expect(share).toBeLessThan(1);
		expect(directionForText(text, 0.9)).toBe('ltr');
		expect(directionForText(text, 0.1)).toBe('rtl');
	});

	test('hasNoLetters', () => {
		expect(hasNoLetters('# 1.')).toBe(true);
		expect(hasNoLetters('12%')).toBe(true);
		expect(hasNoLetters('🫘 2')).toBe(true);
		expect(hasNoLetters('فول 2')).toBe(false);
		expect(hasNoLetters('A1')).toBe(false);
	});
});

describe('applyTableDirection', () => {
	test('Arabic table in Reading view becomes rtl and number cells are marked', () => {
		const table = readingTable([['# 1.', 'قلبي واحد طعمية', '1'], ['', 'نص فول', '2']]);
		applyTableDirection(table, options);
		expect(table.getAttribute('dir')).toBe('rtl');
		const cells = table.querySelectorAll('td');
		expect(cells[0].classList.contains('rtl-tables-symbol-cell')).toBe(true);
		expect(cells[1].classList.contains('rtl-tables-symbol-cell')).toBe(false);
		expect(cells[2].classList.contains('rtl-tables-symbol-cell')).toBe(true);
		expect(cells[3].classList.contains('rtl-tables-symbol-cell')).toBe(false); // empty cell
	});

	test('English table becomes ltr and has no marked cells', () => {
		const table = readingTable([['Name', 'Dose'], ['Paracetamol', '500']]);
		applyTableDirection(table, options);
		expect(table.getAttribute('dir')).toBe('ltr');
		expect(table.querySelectorAll('.rtl-tables-symbol-cell').length).toBe(0);
	});

	test('Live Preview: the widget wrapper gets the direction too', () => {
		const table = livePreviewTable([['# 1.', 'قلم']]);
		applyTableDirection(table, options);
		const widget = table.closest('.cm-table-widget') as HTMLElement;
		expect(widget.getAttribute('dir')).toBe('rtl');
	});

	test('cells re-rendered by Obsidian are marked again on the next pass', () => {
		const table = livePreviewTable([['# 1.', 'قلم']]);
		applyTableDirection(table, options);
		const cell = table.querySelector('td') as HTMLElement;
		cell.classList.remove('rtl-tables-symbol-cell'); // what a re-render does
		applyTableDirection(table, options);
		expect(cell.classList.contains('rtl-tables-symbol-cell')).toBe(true);
	});

	test('idempotent: a second pass changes nothing', () => {
		const table = readingTable([['# 1.', 'كتاب']]);
		applyTableDirection(table, options);
		const before = table.outerHTML;
		applyTableDirection(table, options);
		expect(table.outerHTML).toBe(before);
	});

	test('disabled option clears the direction', () => {
		const table = readingTable([['كتاب', '1']]);
		applyTableDirection(table, options);
		applyTableDirection(table, { enabled: false, arabicRatio: 0.5 });
		expect(table.hasAttribute('dir')).toBe(false);
		expect(table.querySelectorAll('.rtl-tables-symbol-cell').length).toBe(0);
	});

	test('tables outside a note (settings, other plugins) are ignored', () => {
		const table = document.createElement('table');
		table.insertRow().insertCell().textContent = 'كتاب';
		document.body.appendChild(table);
		applyTableDirections(document.body, options);
		expect(table.hasAttribute('dir')).toBe(false);
	});

	test('clearTableDirections leaves no trace', () => {
		const table = livePreviewTable([['# 1.', 'قلم']]);
		applyTableDirection(table, options);
		clearTableDirections(document.body);
		const widget = table.closest('.cm-table-widget') as HTMLElement;
		expect(table.hasAttribute('dir')).toBe(false);
		expect(table.hasAttribute('data-rtl-tables')).toBe(false);
		expect(widget.hasAttribute('dir')).toBe(false);
		expect(table.querySelectorAll('.rtl-tables-symbol-cell').length).toBe(0);
		expect(table.style.direction).toBe('');
	});

	test('performance: 50 tables x 20 rows in well under a frame budget per pass', () => {
		const tables: HTMLElement[] = [];
		for (let t = 0; t < 50; t++) {
			const rows: string[][] = [];
			for (let r = 0; r < 20; r++)
				rows.push([`# ${r}.`, 'دواء للصداع', 'Paracetamol 500mg', String(r * 3)]);
			tables.push(readingTable(rows));
		}
		const start = performance.now();
		for (const table of tables)
			applyTableDirection(table, options);
		const first = performance.now() - start;
		const start2 = performance.now();
		for (const table of tables)
			applyTableDirection(table, options);
		const second = performance.now() - start2;
		// jsdom is much slower than a real WebView; these are loose upper bounds.
		expect(first).toBeLessThan(1500);
		expect(second).toBeLessThan(1500);
		console.info(`50x20 tables: first pass ${first.toFixed(1)} ms, repeat pass ${second.toFixed(1)} ms`);
	});
});
