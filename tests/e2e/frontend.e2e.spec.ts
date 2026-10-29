import { test, expect } from '@playwright/test'

test('LocalSky public browsing and account navigation', async ({ page }) => {
  await page.goto('http://localhost:3000/anchorage-alaska')
  await expect(page).toHaveTitle(/Anchorage Alaska.*LocalSky/)
  await expect(page.getByRole('heading', { name: 'Anchorage', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use my location' })).toBeVisible()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByLabel('Search city or state').fill('Seattle')
  await page.getByRole('button', { name: /Seattle Washington/ }).click()
  await expect(page.getByRole('heading', { name: 'Seattle', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save place', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Saved place', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
  await expect(page.getByLabel('Email address')).toBeVisible()
})

test('denied location permission preserves public browsing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (_success: PositionCallback, error: PositionErrorCallback) =>
        error({ code: 1 } as GeolocationPositionError),
    })
  })
  await page.goto('http://localhost:3000/anchorage-alaska')
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(
    page.getByText('Location permission was denied. Search by city and state.'),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Anchorage', exact: true })).toBeVisible()
  await expect(page.locator('.location-list button').first()).toBeVisible()
})

test('nearby discovery uses published coverage and shows distance', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (success: PositionCallback) =>
        success({ coords: { latitude: 61.2181, longitude: -149.9003 } } as GeolocationPosition),
    })
  })
  await page.goto('http://localhost:3000/seattle-washington')
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(page.getByRole('heading', { name: 'Anchorage', exact: true })).toBeVisible()
  await expect(page.getByText('0 miles away')).toBeVisible()
})
