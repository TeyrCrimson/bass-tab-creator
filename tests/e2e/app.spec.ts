import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const events = (page: Page) => page.locator('[data-testid="score"] [data-event-id]');
const position = async (page: Page) => parseFloat((await page.getByTestId('position').textContent()) ?? '0');

async function newScore(page: Page) {
	await page.goto('/');
	await page.getByRole('button', { name: 'New score' }).click();
	await expect(page).toHaveURL(/editor\?id=/);
	await expect(events(page).first()).toBeVisible();
}

test('draft a bar in each notation, save, reload, still there', async ({ page }) => {
	await newScore(page);
	const entry = page.getByLabel('Entry notation');
	// tab: tap the A string, then fret 5 (D2), as a quarter note
	await entry.selectOption('tab');
	await page.getByRole('button', { name: 'quarter note 1/4' }).click();
	await page.getByRole('button', { name: 'A string' }).click();
	await page.getByRole('button', { name: 'Fret 5', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Added D2, A string fret 5, quarter note' })).toBeVisible();
	// harmonics only ring at some frets: the others are disabled instead of failing on tap
	await page.getByText('Techniques (none)').click();
	await page.getByRole('button', { name: 'harmonic' }).click();
	await expect(page.getByRole('button', { name: 'Fret 6', exact: true })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Fret 7', exact: true })).toBeEnabled();
	await page.getByRole('button', { name: 'harmonic' }).click();
	// staff: tap note D in octave 2
	await entry.selectOption('staff');
	await page.getByRole('button', { name: 'Note D2' }).click();
	// out-of-range notes are disabled: E1 is the lowest note on a 4-string, so C1 and D1 can't be played
	await page.getByRole('button', { name: 'Octave down' }).click();
	await expect(page.getByRole('button', { name: 'Note D1' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Note E1' })).toBeEnabled();
	await expect(page.getByRole('button', { name: 'Octave down' })).toBeDisabled();
	await page.getByRole('button', { name: 'Octave up' }).click();
	// letters: typed entry still works
	await entry.selectOption('letter');
	await page.getByText('Type notes instead').click();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('alert')).toContainText('Type a note first');
	await page.getByLabel('Note entry').fill('E2/8 G2/8');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page.getByText('Saved')).toBeVisible();
	const first4 = async () => (await events(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).slice(0, 4).map((l) => l?.split(' ')[0]);
	expect(await first4()).toEqual(['D2', 'D2', 'E2', 'G2']);
	// semitone nudge on the selected note: G2 -> G#2 -> G2
	await events(page).nth(3).click();
	await page.getByRole('button', { name: '▲ +1 semitone' }).click();
	await expect.poll(first4).toEqual(['D2', 'D2', 'E2', 'G#2']);
	for (const view of ['staff', 'letter', 'tab+staff']) {
		await page.getByLabel('View').selectOption(view);
		await expect(events(page).first()).toBeVisible();
	}
	await page.reload();
	await expect(events(page).first()).toBeVisible();
	expect(await first4()).toEqual(['D2', 'D2', 'E2', 'G#2']);
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'Untitled' })).toBeVisible();
});

test('play, pause, play-from, stop, metronome', async ({ page }) => {
	await page.goto('/editor?lesson=sections-repeats/verse-chorus');
	await expect(events(page).first()).toBeVisible();
	await page.getByLabel('Metronome', { exact: true }).check();
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect.poll(() => position(page), { timeout: 15_000 }).toBeGreaterThan(0.3);
	await page.getByRole('button', { name: 'Pause', exact: true }).click();
	const paused = await position(page);
	await page.waitForTimeout(400);
	expect(await position(page)).toBe(paused);
	await page.getByLabel('Metronome', { exact: true }).uncheck();
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect.poll(() => position(page)).toBeGreaterThan(paused + 0.1);
	// play-from: tap a note in bar 3 while playing
	const target = events(page).nth(9);
	await target.click();
	await expect.poll(() => position(page)).toBeGreaterThan(4.7);
	await expect(page.locator('[data-testid="score"] text[fill="#ffb347"]').first()).toBeVisible();
	await page.getByRole('button', { name: 'Stop' }).click();
	await expect.poll(() => position(page)).toBe(0);
});

test('export PDF, ASCII and WAV', async ({ page }) => {
	await page.goto('/editor?lesson=chord-symbols/arpeggios');
	await expect(events(page).first()).toBeVisible();
	for (const [button, ext] of [['Export PDF', '.pdf'], ['Export ASCII tab', '.txt'], ['Export WAV', '.wav'], ['Export .basstab.json', '.basstab.json']]) {
		const dl = page.waitForEvent('download');
		await page.getByRole('button', { name: button }).click();
		const d = await dl;
		expect(d.suggestedFilename()).toMatch(new RegExp(`${ext.replace('.', '\\.')}$`));
		const path = await d.path();
		expect(path).toBeTruthy();
	}
	await page.getByLabel('PDF notation').selectOption('tab+staff');
	await page.getByLabel('PDF theme').selectOption('light');
	const dl = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export PDF' }).click();
	expect((await dl).suggestedFilename()).toBe('arpeggios-tab-staff.pdf');
});

test('offline reload still plays a lesson', async ({ page, context }) => {
	await page.goto('/lessons');
	await page.evaluate(async () => { await navigator.serviceWorker.ready; });
	await page.reload();
	await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
	await page.evaluate(async () => {
		const keys = await caches.keys();
		const c = await caches.open(keys[0]);
		if (!(await c.match('/samples/finger-28.wav'))) throw new Error('samples not precached');
	});
	await context.setOffline(true);
	await page.reload();
	await page.getByRole('link', { name: 'Legato slide up' }).click();
	await expect(events(page).first()).toBeVisible();
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect.poll(() => position(page), { timeout: 15_000 }).toBeGreaterThan(0.3);
	await context.setOffline(false);
});

for (const [name, url] of [['library', '/'], ['lessons', '/lessons'], ['editor', '/editor?lesson=double-stops/octaves']]) {
	test(`axe: ${name} has no serious or critical issues`, async ({ page }) => {
		await page.goto(url);
		await page.waitForLoadState('networkidle');
		if (name === 'editor') await expect(events(page).first()).toBeVisible();
		const views = name === 'editor' ? ['tab', 'tab+staff', 'letter'] : [null];
		for (const view of views) {
			if (view) {
				await page.getByLabel('View').selectOption(view);
				await expect(events(page).first()).toBeVisible();
			}
			const { violations } = await new AxeBuilder({ page }).analyze();
			const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
			expect(bad.map((v) => `${view ?? name} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
		}
	});
}
