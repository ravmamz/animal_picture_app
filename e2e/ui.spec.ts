import { expect, test, type Page } from '@playwright/test';

// Each test uses a different animal so tests do not depend on each other's data.

async function expectImagesLoaded(page: Page, selector: string, count: number) {
  const images = page.locator(`${selector} img`);
  await expect(images).toHaveCount(count);
  for (const img of await images.all()) {
    await expect(img).toHaveJSProperty('complete', true);
    expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('shows a message when no picture of an animal has been saved', async ({ page }) => {
  await page.getByRole('button', { name: 'Show latest bear' }).click();

  await expect(page.locator('#latest-status')).toHaveText('No bear picture saved yet.');
  await expect(page.getByTestId('latest-result').locator('img')).toHaveCount(0);
});

test('fetches and displays the requested number of pictures', async ({ page }) => {
  await page.getByLabel('Animal').selectOption('dog');
  await page.getByLabel('Count').fill('3');
  await page.getByRole('button', { name: 'Fetch & save' }).click();

  await expect(page.locator('#fetch-status')).toHaveText('Saved 3 dog picture(s).');
  await expectImagesLoaded(page, '[data-testid="fetch-results"]', 3);
});

test('shows the latest saved picture after fetching', async ({ page }) => {
  await page.getByLabel('Animal').selectOption('cat');
  await page.getByLabel('Count').fill('2');
  await page.getByRole('button', { name: 'Fetch & save' }).click();
  await expect(page.locator('#fetch-status')).toHaveText('Saved 2 cat picture(s).');

  const fetchedIds = await page
    .getByTestId('fetch-results')
    .locator('img')
    .evaluateAll((imgs) =>
      imgs.map((img) => Number(img.getAttribute('alt')?.match(/#(\d+)/)?.[1])),
    );

  await page.getByRole('button', { name: 'Show latest cat' }).click();

  await expect(page.locator('#latest-status')).toHaveText('Latest cat picture:');
  await expectImagesLoaded(page, '[data-testid="latest-result"]', 1);
  await expect(page.getByTestId('latest-result').locator('img')).toHaveAttribute(
    'alt',
    `cat picture #${Math.max(...fetchedIds)}`,
  );
});

test('shows a validation error for an invalid count', async ({ page }) => {
  await page.getByLabel('Count').fill('11');
  await page.getByRole('button', { name: 'Fetch & save' }).click();

  await expect(page.locator('#fetch-status')).toHaveText('count must be at most 10');
  await expect(page.locator('#fetch-status')).toHaveClass(/error/);
  await expect(page.getByTestId('fetch-results').locator('img')).toHaveCount(0);
});
