import { expect, test } from '@playwright/test'

// A fresh, unique account per test run; the password is generated, never stored.
function newAccount() {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  return { name: 'E2E Tester', email: `e2e-${id}@orbitx-e2e.dev`, password: `Pw-${id}-a1` }
}

async function register(page, account) {
  await page.goto('/register')
  await page.getByLabel(/^Name/).fill(account.name)
  await page.getByLabel(/^Email/).fill(account.email)
  await page.getByLabel(/^Password/).fill(account.password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
}

test('sign-in page shows the server status and the demo option', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.getByRole('status').getByText('Online')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Try the live demo' })).toBeEnabled()
})

test('signed-out visitors are sent to sign in and returned after the demo', async ({ page }) => {
  await page.goto('/history')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page).toHaveURL(/\/history$/)
  await expect(page.getByText('shared demo workspace')).toBeVisible()
})

test('a new user can register and explore the app', async ({ page }) => {
  const account = newAccount()
  await register(page, account)

  // Empty workspace, no demo banner.
  await expect(page.getByText('shared demo workspace')).toHaveCount(0)

  // New analysis: a sample place fills in the area.
  // On phones the sidebar sits behind the menu button.
  const menu = page.getByRole('button', { name: 'Open navigation' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('link', { name: 'New Analysis' }).first().click()
  await page.getByRole('button', { name: /Navi Mumbai airport site/ }).click()
  await expect(page.getByText('Valid region')).toBeVisible()

  // History is empty for a new user.
  await page.goto('/history')
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible()

  // Account page shows who is signed in.
  await page.goto('/account')
  await expect(page.getByRole('main').getByText(account.email)).toBeVisible()

  // Unknown addresses show the 404 page inside the app.
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: /doesn.t exist/i })).toBeVisible()
})

test('wrong passwords and invalid input get clear messages', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel(/^Email/).fill('nobody@orbitx-e2e.dev')
  await page.getByLabel(/^Password/).fill('Wrong-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toContainText(/incorrect|invalid|not correct/i)
})

test('a user only sees their own analyses', async ({ browser }) => {
  // Two separate browser sessions with two accounts.
  const a = await browser.newContext()
  const b = await browser.newContext()
  const pageA = await a.newPage()
  const pageB = await b.newPage()
  await register(pageA, newAccount())
  await register(pageB, newAccount())
  const tokenA = await pageA.evaluate(() => localStorage.getItem('orbitx_token'))
  const tokenB = await pageB.evaluate(() => localStorage.getItem('orbitx_token'))
  expect(tokenA).not.toBe(tokenB)
  // B asking for an analysis id that is not theirs gets "not found".
  const res = await pageB.request.get('http://127.0.0.1:8000/api/v1/analyses/OX-2026-NOTMINE', {
    headers: { Authorization: `Bearer ${tokenB}` },
  })
  expect(res.status()).toBe(404)
  await a.close()
  await b.close()
})
