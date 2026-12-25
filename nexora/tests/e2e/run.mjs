// Полный путь владельца в браузере. Запуск: npm run test:e2e
// (tests/e2e/run.sh поднимает базу и собирает приложение). Нужен Playwright.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { startFakeServices, webhook, WEBHOOK_SECRET } from './fake-services.mjs'
import { SERVICE_KEY, startFakeSupabase, totp } from './fake-supabase.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const APP = 'http://127.0.0.1:3100'
const API = 'http://127.0.0.1:54399'
const SERVICES = 'http://127.0.0.1:54398'
const SHOTS = process.env.SHOTS_DIR
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const fake = await startFakeSupabase(54399)
const services = await startFakeServices(54398)
const start = (port, ai) => spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', port, '-H', '127.0.0.1'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    SUPABASE_SECRET_KEY: SERVICE_KEY,
    ...ai,
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_PRICE_PRO: 'price_test',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_API_BASE: SERVICES,
  },
})
const app = start('3100', { GEMINI_API_KEY: 'test', GEMINI_BASE_URL: `${SERVICES}/openai` })
// Та же база, но отвечает Claude.
const CLAUDE_APP = 'http://127.0.0.1:3101'
const claudeApp = start('3101', { ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: SERVICES })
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
    const ready = await Promise.all([APP, CLAUDE_APP].map((url) => fetch(`${url}/login`).then((r) => r.ok, () => false)))
    if (ready.every(Boolean)) break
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

  // --- Агент ---
  await owner.goto(`${APP}/app`)
  await shot(owner, 'home-empty')
  await owner.getByRole('button', { name: /Помощник на день/ }).click()
  await owner.waitForURL('**/agents/*-*')
  await shot(owner, 'agent')
  await button(owner, 'Помоги спланировать сегодняшний день').click()
  await see(owner, 'Выберите одно дело')
  await owner.waitForURL('**/chat/*')
  const chatUrl = owner.url()
  assert.equal(await owner.locator('.bubble.agent strong').innerText(), 'главного')
  await owner.getByLabel('Сообщение').fill('Я работаю по вечерам')
  await owner.getByLabel('Сообщение').press('Enter')
  await see(owner, 'Вы спросили: «Я работаю по вечерам»')
  assert.equal(services.state.prompts.at(-1).messages.length, 3)
  await button(owner, 'Запомнить').last().click()
  await see(owner, 'Запомнил')
  await shot(owner, 'chat')
  step('агент создан из шаблона, отвечает потоком и помнит переписку')

  services.state.fail = [400, 'API key not valid. Please pass a valid API key.']
  await owner.getByLabel('Сообщение').fill('Вопрос со сбоем')
  await button(owner, 'Отправить').click()
  await see(owner, 'не принял ключ')
  services.state.fail = [429, 'quota']
  await owner.getByLabel('Сообщение').fill('Вопрос со сбоем')
  await button(owner, 'Отправить').click()
  await see(owner, 'исчерпан его бесплатный лимит')
  assert.equal(await owner.getByLabel('Сообщение').inputValue(), 'Вопрос со сбоем')
  await button(owner, 'Отправить').click()
  await see(owner, 'Вы спросили: «Вопрос со сбоем»')
  await owner.reload()
  assert.equal(await owner.locator('.bubble.user').count(), 3)
  assert.match(services.state.prompts.at(-1).system, /Я работаю по вечерам/)
  step('после сбоя вопрос можно повторить без дублей, факт из памяти передан агенту')

  await owner.getByRole('link', { name: 'Настроить' }).click()
  await owner.getByLabel('Имя').fill('Планировщик')
  await owner.getByLabel('Розовый').check({ force: true })
  await owner.getByLabel('Модель').selectOption('smart')
  await button(owner, 'Сохранить').click()
  await see(owner, 'Сохранено')
  await owner.getByLabel('Новый факт').fill('Не ем мясо')
  await button(owner, 'Добавить факт').click()
  await owner.getByRole('listitem').filter({ hasText: 'Не ем мясо' }).waitFor()
  await owner.getByRole('listitem').filter({ hasText: 'из чата' }).getByRole('link').waitFor()
  await shot(owner, 'agent-settings')
  await owner.getByRole('listitem').filter({ hasText: 'Я работаю' }).getByRole('button', { name: 'Забыть' }).click()
  await owner.getByRole('listitem').filter({ hasText: 'Я работаю' }).waitFor({ state: 'detached' })
  await owner.goto(chatUrl)
  await owner.getByLabel('Сообщение').fill('Что на ужин?')
  await button(owner, 'Отправить').click()
  await see(owner, 'Вы спросили: «Что на ужин?»')
  const prompt = services.state.prompts.at(-1)
  assert.equal(prompt.model, 'gemini-3.8-flash')
  assert.match(prompt.system, /Планировщик/)
  assert.match(prompt.system, /Не ем мясо/)
  assert.doesNotMatch(prompt.system, /работаю по вечерам/)
  step('настройки и память меняют ответы, забытый факт больше не передаётся')

  // 500 входных и 100 выходных токенов, включая размышления, по цене gemini-3.8-flash.
  assert.deepEqual(await fake.q("select provider, model, cost_usd::float as cost from public.ai_runs order by created_at desc limit 1"), [{ provider: 'gemini', model: 'smart', cost: 0.0015 }])
  step('расход Gemini учтён вместе с размышлениями')

  await owner.goto(chatUrl.replace(APP, CLAUDE_APP))
  await see(owner, 'Claude компании Anthropic')
  await owner.getByLabel('Сообщение').fill('Вопрос для Claude')
  await button(owner, 'Отправить').click()
  await see(owner, 'Вы спросили: «Вопрос для Claude»')
  assert.equal(services.state.prompts.at(-1).model, 'claude-sonnet-5-6')
  await owner.goto(chatUrl)
  await see(owner, 'Google Gemini')
  step('с ключом Anthropic отвечает Claude')

  // Человек ушёл со страницы посреди ответа: ответ должен дописаться в чат.
  services.state.delay = 1500
  await owner.getByLabel('Сообщение').fill('Долгий вопрос')
  await button(owner, 'Отправить').click()
  await see(owner, 'Вы спросили: «Долгий вопрос»')
  await owner.goto('about:blank')
  services.state.delay = 0
  await new Promise((resolve) => setTimeout(resolve, 2500))
  await owner.goto(chatUrl)
  await see(owner, 'Вы спросили: «Долгий вопрос»')
  assert.deepEqual(await fake.q("select count(*)::int as n from public.ai_runs where status = 'running'"), [{ n: 0 }])
  step('уход со страницы не теряет ответ')

  await owner.goto(`${APP}/owner`)
  await see(owner, 'Тестовый режим')
  await shot(owner, 'owner')
  await owner.getByLabel('Агенты включены').uncheck()
  await owner.locator('section').filter({ has: owner.getByLabel('Агенты включены') }).getByRole('button', { name: 'Сохранить' }).click()
  await see(owner, 'Сохранено')
  await owner.goto(chatUrl)
  await owner.getByLabel('Сообщение').fill('Ты тут?')
  await button(owner, 'Отправить').click()
  await see(owner, 'временно выключены')
  await owner.goto(`${APP}/owner`)
  await owner.getByLabel('Агенты включены').check()
  await owner.locator('section').filter({ has: owner.getByLabel('Агенты включены') }).getByRole('button', { name: 'Сохранить' }).click()
  await see(owner, 'Сохранено')
  step('выключатель агентов в панели владельца работает')

  // --- Оплата (гость, телефон) ---
  await guest.goto(chatUrl)
  await see(guest, 'Такой страницы нет')
  await guest.goto(`${APP}/profile`)
  await guest.getByLabel('О себе').fill('Люблю горы')
  await button(guest, 'Сохранить').click()
  await see(guest, 'Сохранено')
  await guest.goto(`${APP}/billing`)
  await see(guest, 'Сейчас: Бесплатный')
  await button(guest, 'Подключить Pro').click()
  await guest.waitForURL('**/billing?result=success')
  await see(guest, 'Сейчас: Бесплатный') // страница «спасибо» прав не даёт
  const checkout = services.state.checkout
  const user = checkout['subscription_data[metadata][user_id]']
  assert.equal(checkout['line_items[0][price]'], 'price_test')
  services.state.subscription = {
    id: 'sub_test', object: 'subscription', customer: 'cus_test', status: 'active', metadata: { user_id: user },
    cancel_at_period_end: false, cancel_at: null, items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 2592000 }] },
  }
  const hook = `${APP}/api/stripe/webhook`
  assert.equal((await webhook(hook, 'customer.subscription.created', { id: 'sub_test' }, 'whsec_wrong')).status, 400)
  await guest.reload()
  await see(guest, 'Сейчас: Бесплатный')
  assert.equal((await webhook(hook, 'customer.subscription.created', { id: 'sub_test' })).status, 200)
  await guest.reload()
  await see(guest, 'Сейчас: Pro')
  await see(guest, 'Следующее списание')
  await shot(guest, 'billing-mobile')
  await button(guest, 'Карта, счета и отмена').click()
  await guest.waitForURL('**/billing')
  services.state.subscription.status = 'canceled'
  assert.equal((await webhook(hook, 'customer.subscription.deleted', { id: 'sub_test' })).status, 200)
  await guest.reload()
  await see(guest, 'Сейчас: Бесплатный')
  const foreign = await fetch(`${APP}/api/billing/checkout`, { method: 'POST', headers: { origin: 'https://evil.test' } })
  assert.equal(foreign.status, 403)
  step('Pro включается только подписанным событием Stripe и выключается после отмены')

  await guest.goto(`${APP}/app`)
  await button(guest, 'Меню').click()
  await guest.getByRole('link', { name: 'Тариф и оплата' }).waitFor()
  await shot(guest, 'menu-mobile')
  await guest.goto(`${APP}/app`)
  await guest.getByRole('button', { name: /Редактор/ }).click()
  await guest.waitForURL('**/agents/*-*')
  await button(guest, 'Напиши вежливый отказ').click()
  await see(guest, 'Выберите одно дело')
  await shot(guest, 'chat-mobile')
  const width = await guest.evaluate(() => document.documentElement.scrollWidth)
  assert.equal(width, 390)
  step('на телефоне меню и чат помещаются в экран')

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
  console.log('OK: весь путь пройден')
} catch (error) {
  // Что было на экране в момент сбоя.
  for (const [index, context] of browser.contexts().entries()) {
    const page = context.pages()[0]
    console.error(`--- окно ${index}: ${page.url()}\n${await page.locator('body').innerText().catch(() => '')}`)
  }
  console.error(problems)
  throw error
} finally {
  await browser.close()
  app.kill()
  claudeApp.kill()
  services.close()
  await fake.close()
}
