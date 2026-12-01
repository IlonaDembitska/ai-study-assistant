import { expect, test } from '@playwright/test';

test('головна сторінка описує AI Study Assistant і показує результати', async ({ page }, testInfo) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'AI Study Assistant' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Результати на 15 запитах' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '11/15' })).toBeVisible();

  // Скріншот як доказ: лишається артефактом у test-results/.
  const screenshotPath = testInfo.outputPath('home.png');
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach('home', { path: screenshotPath, contentType: 'image/png' });
});
