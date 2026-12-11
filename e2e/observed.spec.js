import { expect, test } from '@playwright/test'

test('Amazon URL opens observed-price comparison', async ({ page }) => {
  await page.goto('/search')
  await page.getByRole('textbox', { name: 'Product name or store link' }).fill('https://www.amazon.in/dp/B012345678')
  const search = page.waitForResponse(response => response.url().endsWith('/api/search') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  expect((await search).status()).toBe(202)
  await expect(page).toHaveURL(/\/shopping\//)
  await expect(page.getByRole('heading', { name: 'Apple iPhone 16 128GB' }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Croma' })).toBeVisible()
  await expect(page.getByText('₹60,000', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Offer information unavailable').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Visit Store' }).first()).toHaveAttribute('href', 'https://www.croma.com/p/fixture')
  await expect(page.getByRole('heading', { name: 'Vijay Sales' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Croma' })).toBeVisible()
})

test('text search exposes a single-merchant comparison', async ({ page }) => {
  await page.goto('/search')
  await page.getByRole('textbox', { name: 'Product name or store link' }).fill('Logitech MX Master 3S')
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByRole('heading', { name: 'Logitech MX Master 3S' }).getByRole('link').click()
  await expect(page.getByText('₹64,999', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Visit Store' })).toHaveCount(1)
})
