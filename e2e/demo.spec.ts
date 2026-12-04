import { test, expect, Page } from '@playwright/test';

/** Screenshots for docs/screenshots (SCREENSHOTS=1). Waits for the scroll-reveal animations to finish. */
async function shot(page: Page, name: string, target?: ReturnType<Page['locator']>) {
  if (!process.env.SCREENSHOTS) return;
  await page.waitForTimeout(1500);
  const path = `docs/screenshots/${test.info().project.name}-${name}.png`;
  await (target ? target.screenshot({ path }) : page.screenshot({ path }));
}

async function loadStudioDemo(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /WHICH VAN DO YOU NEED/ })).toBeVisible();
  await shot(page, '1-home');
  await page.getByRole('button', { name: /TRY A DEMO MOVE/ }).click();
  await page.getByRole('button', { name: /Studio Move \(15 items\)/ }).click();
}

test('demo flow: Small Studio Flat → Small van passes → load animation → cost', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await loadStudioDemo(page);

  // Answer: Micro fails (mattress longer than its floor), Small recommended, all 6 checks pass
  await expect(page.getByText(/BOOK THE SMALL VAN/)).toBeVisible();
  await expect(page.getByText(/MICRO VAN FAILS \(2 LEFTOVERS\)/)).toBeVisible();
  await expect(page.getByText(/ALL 6 CHECKS PASSED/)).toBeVisible();
  await shot(page, '2-answer', page.locator('.manifest-sheet', { has: page.getByText(/BOOK THE SMALL VAN/) }).first());

  // Cost: itemised receipt whose total matches the headline
  const total = page.getByText('TOTAL MOVE COST').first();
  await total.scrollIntoViewIfNeeded();
  await expect(total).toBeVisible();
  await expect(page.getByText(/£91 TOTAL/)).toBeVisible();
  // Part E: the receipt says it is an estimate and when the rates were checked
  await expect(page.getByTestId('estimate-notice')).toContainText('This is an estimate. Rates checked 4 Dec 2026');
  await shot(page, '3-receipt', page.locator('div', { has: page.getByText('ITEMISED TILL RECEIPT') }).filter({ has: page.getByText('TOTAL MOVE COST') }).last());

  // 3D loading animation: auto-plays; step through to the end
  const loaded = page.getByText(/LOADED: \d+ \/ 15/);
  await loaded.scrollIntoViewIfNeeded();
  await expect(loaded).toBeVisible();
  await page.getByRole('button', { name: /Reset to Pavement/i }).click();
  await expect(page.getByText('LOADED: 0 / 15')).toBeVisible();
  await page.getByRole('button', { name: /Play Loading/i }).click();
  await expect(page.getByText(/LOADED: ([1-9]|1[0-4]) \/ 15/)).toBeVisible(); // animating
  // Regression (failure_analysis.md #5): playback must not scroll the page under the user.
  const yBefore = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(2500);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - yBefore)).toBeLessThan(2);
  await expect(page.getByText('LOADED: 15 / 15')).toBeVisible({ timeout: 90_000 });
  const canvas = page.locator('canvas').first();
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(page, '4-3d-van', canvas);

  // Demo mode (no key): the note must not claim Gemini wrote it
  if (!process.env.BASE_URL) await expect(page.getByText("DISPATCHER'S NOTE (WRITTEN BY CODE)")).toBeVisible();
  await expect(page.getByText('FIGURES CHECKED ✓')).toBeVisible();

  // No horizontal scrolling at this width
  const [scrollW, innerW] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scrollW).toBeLessThanOrEqual(innerW);
  expect(errors).toEqual([]);
});

test('postcodes HA9 0WS → SE1 7PB auto-suggest the Congestion Charge', async ({ page }) => {
  // Stub postcodes.io so the test is deterministic and offline-safe.
  const coords: Record<string, [number, number, string]> = { 'HA9%200WS': [51.55669, -0.27964, 'Brent'], 'SE1%207PB': [51.50197, -0.119, 'Lambeth'] };
  await page.route('https://api.postcodes.io/postcodes/**', (route) => {
    const key = route.request().url().split('/postcodes/')[1];
    const c = coords[key];
    return c
      ? route.fulfill({ json: { status: 200, result: { latitude: c[0], longitude: c[1], admin_district: c[2] } } })
      : route.fulfill({ status: 404, json: { status: 404 } });
  });

  await loadStudioDemo(page);
  await page.getByRole('button', { name: /2 (YOUR )?MOVE/ }).click();
  const from = page.getByPlaceholder('e.g. SW7 2AZ');
  const to = page.getByPlaceholder('e.g. E2 8AA');
  await from.fill('HA9 0WS');
  await to.fill('SE1 7PB');
  await to.blur();
  await expect(page.getByRole('checkbox', { name: /Congestion Charge zone/ })).toBeChecked();
  await expect(page.getByText(/TfL boundary: HA9 0WS outside, SE1 7PB inside/)).toBeVisible();
  await shot(page, '5-your-move');

  // Every default rate shows its source and the date it was checked
  await page.getByRole('button', { name: /Details ▾ \(Show Deterministic Cost Formulas/ }).click();
  const sources = page.getByTestId('rate-sources');
  await expect(sources).toContainText('RATES CHECKED 4 DEC 2026');
  await expect(sources).toContainText('DESNZ weekly road fuel prices');
});

test('postcodes N1 9GU → SE16 4DG: partly-inside districts are resolved by the real boundary (no charge)', async ({ page }) => {
  const coords: Record<string, [number, number, string]> = { 'N1%209GU': [51.53491, -0.12167, 'Islington'], 'SE16%204DG': [51.49397, -0.06191, 'Southwark'] };
  await page.route('https://api.postcodes.io/postcodes/**', (route) => {
    const c = coords[route.request().url().split('/postcodes/')[1]];
    return c ? route.fulfill({ json: { status: 200, result: { latitude: c[0], longitude: c[1], admin_district: c[2] } } }) : route.fulfill({ status: 404, json: { status: 404 } });
  });
  await loadStudioDemo(page);
  await page.getByRole('button', { name: /2 (YOUR )?MOVE/ }).click();
  await page.getByPlaceholder('e.g. SW7 2AZ').fill('N1 9GU');
  const to = page.getByPlaceholder('e.g. E2 8AA');
  await to.fill('SE16 4DG');
  await to.blur();
  await expect(page.getByText(/TfL boundary: N1 9GU outside, SE16 4DG outside/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Congestion Charge zone/ })).not.toBeChecked();
});
