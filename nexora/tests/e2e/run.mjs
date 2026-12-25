// Полный путь владельца в браузере. Запуск: npm run test:e2e
// (tests/e2e/run.sh поднимает базу и собирает приложение). Нужен Playwright.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { startFakeSupabase, totp } from './fake-supabase.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const APP = 'http://127.0.0.1:3100'
const API = 'http://127.0.0.1:54399'
const SHOTS = process.env.SHOTS_DIR
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const fake = await startFakeSupabase(54399)
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', '3100', '-H', '127.0.0.1'], { stdio: 'inherit' })
const browser = await chromium.launch()
const problems = []

async function open(options) {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, ...options })).newPage()
  page.setDefaultTimeout(10_000)
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    // Отказы API (4xx и 5xx) в сценарии ожидаемы, нарушения CSP и гидрации — нет.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text())
  })
  return page
}
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
const step = (name) => console.log(`✓ ${name}`)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const see = (page, text) => page.getByText(text).first().waitFor()

async function login(page, email, password) {
  await page.goto(`${APP}/login`)
  await page.getByLabel('Почта').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await button(page, 'Войти').click()
}
async function register(page, { email, password, name, code }) {
  await page.goto(`${APP}/register`)
  if (code) {
    await page.getByText('У меня есть код владельца').click()
    await page.getByLabel('Код владельца').fill(code)
  }
  await page.getByLabel('Имя').fill(name)
  await page.getByLabel('Почта').fill(email)
  await page.getByLabel('Пароль').fill(password)
  await button(page, 'Создать аккаунт').click()
}
async function addDevice(page, name) {
  await page.goto(`${APP}/security`)
  await page.getByLabel('Название устройства').fill(name)
  await button(page, 'Показать QR-код').click()
  const secret = await page.getByTestId('totp-secret').innerText()
  await shot(page, `security-${name === 'Телефон' ? 'first' : 'backup'}`)
  await page.getByLabel('Код из приложения').fill(totp(secret))
  await button(page, 'Подключить').click()
  await page.getByRole('listitem').filter({ hasText: name }).waitFor()
  return secret
}

try {
  for (let i = 0; ; i++) {
    if (await fetch(`${APP}/login`).then((r) => r.ok, () => false)) break
    assert(i < 50, 'приложение не запустилось')
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  const owner = await open()

  await owner.goto(`${APP}/owner`)
  await owner.waitForURL('**/login')
  step('без входа панель не открывается')

  await owner.goto(`${APP}/register`)
  await see(owner, 'Регистрация сейчас закрыта')
  await shot(owner, 'register-closed')
  const direct = await fetch(`${API}/auth/v1/signup`, { method: 'POST', body: JSON.stringify({ email: 'x@evil.test', password: '1234567890' }) })
  assert.equal(direct.status, 500)
  step('регистрация закрыта и на странице, и при прямом запросе к API')

  const [{ code }] = await fake.q("select private.configure_owner('owner@nexora.test') as code")
  await register(owner, { email: 'owner@nexora.test', password: 'first-password', name: 'Владелец', code: 'wrong-code' })
  await see(owner, 'код владельца не подошёл')
  await register(owner, { email: 'owner@nexora.test', password: 'first-password', name: 'Владелец', code })
  await see(owner, 'Проверьте почту')
  let mail = fake.mails.at(-1)
  await owner.goto(`${mail.redirectTo}?code=${mail.code}`)
  await owner.waitForURL('**/app')
  await see(owner, 'Здравствуйте, Владелец')
  step('владелец зарегистрирован по одноразовому коду')

  const phone = await addDevice(owner, 'Телефон')
  await owner.goto(`${APP}/app`)
  await button(owner, 'Стать владельцем').click()
  await owner.waitForURL('**/owner')
  await see(owner, 'добавьте запасное устройство')
  assert.equal(await button(owner, 'Открыть регистрацию').count(), 0)
  step('права получены после второго фактора, открыть регистрацию без запасного нельзя')

  const backup = await addDevice(owner, 'Запасное')
  await owner.goto(`${APP}/owner`)
  await button(owner, 'Открыть регистрацию').click()
  await see(owner, 'Открыта: аккаунт может создать любой')
  await shot(owner, 'owner')
  step('с запасным устройством регистрация открывается')

  const guest = await open({ viewport: { width: 390, height: 844 } })
  await register(guest, { email: 'guest@nexora.test', password: 'guest-password', name: 'Гость' })
  await see(guest, 'Проверьте почту')
  mail = fake.mails.at(-1)
  await guest.goto(`${mail.redirectTo}?code=${mail.code}`)
  await see(guest, 'Здравствуйте, Гость')
  assert.equal(await guest.getByRole('link', { name: 'Панель владельца' }).count(), 0)
  await guest.goto(`${APP}/owner`)
  await guest.waitForURL('**/app')
  await shot(guest, 'app-mobile')
  step('обычный пользователь панель не видит')

  await button(owner, 'Закрыть регистрацию').click()
  await see(owner, 'Закрыта: новые аккаунты')
  await guest.goto(`${APP}/register`)
  await see(guest, 'Регистрация сейчас закрыта')
  step('регистрация закрывается из панели')

  await button(owner, 'Выйти').click()
  await owner.waitForURL('**/login')
  await login(owner, 'owner@nexora.test', 'first-password')
  await owner.waitForURL('**/mfa**')
  await owner.goto(`${APP}/owner`)
  await owner.waitForURL('**/mfa?next=%2Fowner')
  await shot(owner, 'mfa')
  await owner.getByLabel('Код из приложения').fill(String((Number(totp(phone)) + 1) % 1e6).padStart(6, '0'))
  await button(owner, 'Подтвердить').click()
  await see(owner, 'Код не подошёл')
  await owner.getByLabel('Устройство').selectOption({ label: 'Запасное' })
  await owner.getByLabel('Код из приложения').fill(totp(backup))
  await button(owner, 'Подтвердить').click()
  await owner.waitForURL('**/owner')
  step('вход владельца: одного пароля мало, запасное устройство подходит')

  const other = await open()
  const answers = []
  for (const email of ['nobody@nexora.test', 'owner@nexora.test']) {
    await other.goto(`${APP}/forgot`)
    await other.getByLabel('Почта').fill(email)
    await button(other, 'Прислать ссылку').click()
    answers.push(await other.getByRole('status').innerText())
  }
  assert.equal(answers[0], answers[1])
  mail = fake.mails.at(-1)
  assert.equal(mail.type, 'recovery')
  await other.goto(`${APP}/auth/confirm?token_hash=${mail.tokenHash}&type=recovery`)
  await other.waitForURL('**/mfa?next=%2Freset-password')
  await other.getByLabel('Код из приложения').fill(totp(phone))
  await button(other, 'Подтвердить').click()
  await other.waitForURL('**/reset-password')
  await other.getByLabel('Новый пароль').fill('second-password')
  await button(other, 'Сохранить пароль').click()
  await other.waitForURL('**/app')
  await owner.goto(`${APP}/owner`)
  await owner.waitForURL('**/login')
  await login(owner, 'owner@nexora.test', 'first-password')
  await see(owner, 'Неверная почта или пароль')
  step('пароль восстановлен через второй фактор, старые сессии закрыты')

  await owner.goto(`${APP}/auth/confirm?code=bad&next=https://evil.test`)
  await owner.waitForURL(`${APP}/login?notice=link`)
  step('плохая ссылка ведёт на вход')

  assert.deepEqual(problems, [])
  console.log('OK: путь владельца пройден')
} finally {
  await browser.close()
  app.kill()
  await fake.close()
}
