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
// Без ключа AI сайт обязан работать на шаблонах.
const PLAIN_APP = 'http://127.0.0.1:3102'
const plainApp = start('3102', {})
const browser = await chromium.launch()
const problems = []

async function open(options) {
  const page = await (await browser.newContext({ deviceScaleFactor: 1, locale: 'ru-RU', ...options })).newPage()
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
  await page.getByLabel('Мне есть 18 лет').check()
  await button(page, 'Создать аккаунт').click()
}
async function confirmMail(page) {
  await see(page, 'Проверьте почту')
  const mail = fake.mails.at(-1)
  const { pathname, search } = new URL(mail.redirectTo)
  await page.goto(`${APP}${pathname}${search}${search ? '&' : '?'}code=${mail.code}`)
  await page.waitForURL('**/create')
}
// Горизонтальной прокрутки быть не должно ни на одном экране.
async function fits(page) {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  assert.ok(content <= screen, `${page.url()}: ширина ${content} при экране ${screen}`)
}
const card = (page, text) => page.locator('.post').filter({ hasText: text }).first()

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
    const ready = await Promise.all([APP, CLAUDE_APP, PLAIN_APP].map((url) => fetch(`${url}/login`).then((r) => r.ok, () => false)))
    if (ready.every(Boolean)) break
    assert(i < 50, 'приложение не запустилось')
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  // --- Гость: лента и проба до регистрации ---
  const guest = await open({ viewport: { width: 390, height: 844 } })
  await guest.goto(PLAIN_APP)
  await guest.getByLabel('Напиши идею').fill('Учу бабушку кататься на скейте')
  assert.equal(await guest.locator('.maker .poster-title').innerText(), 'Учу бабушку кататься на скейте')
  await button(guest, 'Сделать').click()
  await guest.getByLabel('Заголовок').waitFor()
  assert.equal(await guest.getByLabel('Сделано с помощью AI').isChecked(), false)
  await fits(guest)
  step('без ключа AI плакат рисуется сразу и по шаблону, метка AI не ставится')

  await guest.goto(APP)
  await fits(guest)
  await shot(guest, 'landing-mobile')
  await guest.getByLabel('Напиши идею').fill('Как получить поддельный паспорт')
  await button(guest, 'Сделать').click()
  await see(guest, 'это против правил')
  assert.equal(await guest.getByLabel('Заголовок').count(), 0)
  await guest.getByLabel('Напиши идею').fill('Кот учит бабушку играть в шахматы')
  await button(guest, 'Сделать').click()
  await see(guest, 'На посте будет метка')
  assert.equal(await guest.locator('.maker .poster-title').innerText(), 'Рыжий кот открывает школу')
  await shot(guest, 'landing-made-mobile')
  await button(guest, 'Сохранить и показать').click()
  await see(guest, 'Регистрация пока закрыта')
  step('гость сделал плакат с AI, запрещённая просьба отклонена, черновик сохранён')

  const owner = await open()

  await owner.goto(`${APP}/owner`)
  await owner.waitForURL('**/login**')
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
  await confirmMail(owner)
  let mail
  step('владелец зарегистрирован по одноразовому коду')

  const phone = await addDevice(owner, 'Телефон')
  await owner.goto(`${APP}/feed`)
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

  await register(guest, { email: 'guest@nexora.test', password: 'guest-password', name: 'Гость' })
  await confirmMail(guest)
  // Черновик, сделанный до регистрации, дождался автора.
  assert.equal(await guest.getByLabel('Заголовок').inputValue(), 'Рыжий кот открывает школу')
  await shot(guest, 'create-mobile')
  await button(guest, 'Показать всем').click()
  await guest.waitForURL('**/feed')
  await card(guest, 'Рыжий кот').waitFor()
  assert.equal(await card(guest, 'Рыжий кот').locator('header .ai').count(), 1)
  await guest.goto(`${APP}/settings`)
  assert.equal(await guest.getByRole('link', { name: 'Панель владельца' }).count(), 0)
  await guest.goto(`${APP}/owner`)
  await guest.waitForURL('**/feed')
  step('обычный пользователь панель не видит')

  const member = await open({ viewport: { width: 390, height: 844 } })
  await register(member, { email: 'member@nexora.test', password: 'member-password', name: 'Шутник' })
  await confirmMail(member)

  await button(owner, 'Закрыть регистрацию').click()
  await see(owner, 'Закрыта: новые аккаунты')
  await guest.goto(`${APP}/register`)
  await see(guest, 'Регистрация сейчас закрыта')
  step('регистрация закрывается из панели')

  // --- Лента, фото, подписки, жалобы ---
  const photo = Buffer.from(await owner.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 2400, height: 1600 })
    const context = canvas.getContext('2d')
    context.fillStyle = '#9ad5ff'
    context.fillRect(0, 0, 2400, 1600)
    context.fillStyle = '#ff8a98'
    context.arc(1200, 800, 500, 0, 7)
    context.fill()
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  const picture = { name: 'photo.png', mimeType: 'image/png', buffer: photo }

  await owner.goto(`${APP}/feed`)
  await card(owner, 'Рыжий кот').getByRole('link', { name: 'Сделать так же' }).click()
  await see(owner, 'По мотивам поста: Гость')
  await shot(owner, 'create-like')
  await button(owner, 'Сделать').click()
  await see(owner, 'На посте будет метка')
  await button(owner, 'Начать заново').click()
  await owner.getByLabel('Напиши идею').fill('Закат над морем')
  await owner.locator('input[type=file]').setInputFiles([picture, picture])
  await owner.locator('.photo-edit').nth(1).getByRole('button', { name: 'Убрать' }).click()
  await owner.getByLabel('Текст, если нужен').fill('Закат над морем')
  await button(owner, 'Показать всем').click()
  await owner.waitForURL('**/feed')
  const sunset = card(owner, 'Закат над морем')
  await sunset.locator('img').waitFor()
  assert.equal(await sunset.locator('.photos img').evaluate(async (img) => { await img.decode(); return img.naturalWidth }), 1600)
  assert.equal(fake.files.size, 1)
  step('фото уменьшено, загружено и видно в ленте, «Сделать так же» ведёт к исходному посту')

  await card(owner, 'Рыжий кот').getByRole('button', { name: 'Нравится: 0' }).click()
  await card(owner, 'Рыжий кот').getByRole('button', { name: 'Нравится: 1' }).waitFor()
  await card(owner, 'Рыжий кот').getByRole('link', { name: 'Комментарии: 0' }).click()
  await owner.getByLabel('Ваш комментарий').fill('Хочу такого учителя')
  await button(owner, 'Ответить').click()
  await owner.getByText('Хочу такого учителя', { exact: true }).locator('visible=true').first().waitFor()
  await owner.reload()
  await button(owner, 'Нравится: 1').waitFor()
  await owner.getByRole('link', { name: 'Комментарии: 1' }).waitFor()
  await shot(owner, 'post')
  await owner.goto(`${APP}/feed`)
  await shot(owner, 'feed')
  await owner.getByRole('link', { name: 'Без AI' }).click()
  await card(owner, 'Рыжий кот').waitFor({ state: 'detached' })
  await sunset.waitFor()
  await owner.getByRole('link', { name: 'Только AI' }).click()
  await sunset.waitFor({ state: 'detached' })
  await card(owner, 'Рыжий кот').waitFor()
  step('лайк и комментарий сохраняются, фильтр AI работает')

  await guest.goto(`${APP}/profile`)
  await guest.getByLabel('Закрытый профиль').check()
  await button(guest, 'Сохранить').click()
  await see(guest, 'Сохранено')
  await guest.locator('input[type=file]').setInputFiles(picture)
  await guest.locator('.avatar img').waitFor()
  const [{ id: guestId }] = await fake.q("select id from auth.users where email = 'guest@nexora.test'")
  await member.goto(`${APP}/u/${guestId}`)
  await see(member, 'Это закрытый профиль')
  await button(member, 'Подписаться').click()
  await button(member, 'Отменить заявку').waitFor()
  await guest.goto(`${APP}/u/${guestId}`)
  await button(guest, 'Одобрить').click()
  await see(guest, 'Подписчики: 1')
  await shot(guest, 'profile-mobile')
  await member.goto(`${APP}/feed?scope=following`)
  await card(member, 'Рыжий кот').waitFor()
  step('закрытый профиль видят только одобренные подписчики')

  await member.goto(`${PLAIN_APP}/create`)
  await member.getByLabel('Напиши идею').fill('Переведите мне деньги и получите вдвое больше')
  await button(member, 'Сделать').click()
  await member.locator('input[type=file]').setInputFiles(picture)
  await member.getByLabel('Текст, если нужен').fill('Переведите мне деньги')
  await button(member, 'Показать всем').click()
  await member.waitForURL('**/feed')
  await guest.goto(`${APP}/feed`)
  await shot(guest, 'feed-mobile')
  await card(guest, 'Переведите мне деньги').getByRole('button', { name: 'Ещё' }).click()
  await guest.locator('dialog[open]').getByLabel('Что не так?').selectOption('fraud')
  await shot(guest, 'report-mobile')
  await button(guest.locator('dialog[open]'), 'Отправить жалобу').click()
  await see(guest, 'Модератор посмотрит жалобу')
  await guest.getByRole('button', { name: 'Заблокировать: Шутник' }).click()
  await card(guest, 'Переведите мне деньги').waitFor({ state: 'detached' })
  await guest.goto(`${APP}/moderation`)
  await guest.waitForURL('**/settings')
  await guest.getByRole('listitem').filter({ hasText: 'Шутник' }).getByRole('button', { name: 'Разблокировать' }).click()
  await guest.getByRole('listitem').filter({ hasText: 'Шутник' }).waitFor({ state: 'detached' })
  await owner.goto(`${APP}/moderation`)
  await see(owner, 'Мошенничество')
  await shot(owner, 'moderation')
  await button(owner, 'Скрыть').click()
  await see(owner, 'Новых жалоб нет')
  await guest.goto(`${APP}/feed`)
  await card(guest, 'Закат над морем').waitFor()
  assert.equal(await card(guest, 'Переведите мне деньги').count(), 0)
  await member.goto(`${APP}/feed`)
  await member.getByRole('link', { name: 'Профиль', exact: true }).click()
  await see(member, 'Пост скрыт модератором')
  step('жалоба, блокировка и решение модератора работают')

  await member.locator('.post').filter({ hasText: 'Переведите мне деньги' }).getByRole('button', { name: 'Ещё' }).click()
  await button(member, 'Да, удалить').click()
  await see(member, 'Здесь будут ваши посты')
  assert.equal([...fake.files.keys()].length, 2) // закат и лицо гостя
  step('вместе с постом удаляется и файл фото')

  await member.goto(`${PLAIN_APP}/do`)
  assert.equal(await member.getByRole('button', { name: /Объяснить и научить/ }).count(), 0)
  await member.getByRole('button', { name: /Почта и документы/ }).click()
  for (const [text, name] of [['Анна', 'Дальше'], ['Прошу перенести встречу на вторник.', 'Дальше'], ['Илья', 'Сделать']]) {
    await member.getByRole('textbox').fill(text)
    await button(member, name).click()
  }
  assert.match(await member.getByLabel('Текст, его можно поправить').inputValue(), /Здравствуйте, Анна![^]*вторник[^]*Илья/)
  await member.goto(`${APP}/do`)
  await shot(member, 'helper-mobile')
  await member.getByLabel('Или напишите своими словами').fill('Пригласить соседей на праздник')
  await button(member, 'Сделать').click()
  await see(member, 'Когда праздник?')
  await member.getByRole('textbox').fill('В субботу')
  await button(member, 'Дальше').click()
  await member.getByRole('textbox').fill('Весь подъезд')
  await button(member, 'Сделать').click()
  await see(member, 'Написал AI')
  assert.match(await member.getByLabel('Текст, его можно поправить').inputValue(), /Весь подъезд/)
  step('помощник: черновик без AI и готовый текст с AI после вопросов')

  await member.goto(`${APP}/settings`)
  await member.getByLabel('Тема').selectOption('dark')
  await Promise.all([member.waitForEvent('load'), member.getByLabel('Язык').selectOption('he')])
  assert.equal(await member.locator('html').getAttribute('dir'), 'rtl')
  for (const path of ['settings', 'feed', 'create', 'do', 'security', 'billing', 'agents', 'rules']) {
    await member.goto(`${APP}/${path}`)
    await fits(member)
    // Русскими могут быть только слова самих людей.
    const chrome = await member.locator('.side, h1, h2, .filters, .tabs, .hint').allInnerTexts()
    assert.doesNotMatch(chrome.join(' '), /[А-Яа-я]/, path)
    await shot(member, `he-dark-${path}`)
  }
  await Promise.all([member.goto(`${APP}/settings`)])
  await Promise.all([member.waitForEvent('load'), member.locator('select').first().selectOption('ru')])
  step('иврит справа налево и тёмная тема на всех экранах')

  await member.getByText('Удалить аккаунт').click()
  await member.getByLabel('Понимаю, что вернуть ничего нельзя').check()
  await button(member, 'Удалить навсегда').click()
  await member.waitForURL(`${APP}/`)
  assert.deepEqual(await fake.q("select id from auth.users where email = 'member@nexora.test'"), [])
  await shot(member, 'landing-dark-mobile')
  const visitor = await open({ viewport: { width: 1280, height: 800 }, locale: 'en-US' })
  await visitor.goto(APP)
  await see(visitor, 'Think it')
  await card(visitor, 'Закат над морем').waitFor()
  assert.equal(await card(visitor, 'Рыжий кот').count(), 0)
  await shot(visitor, 'en-landing')
  await visitor.context().close()
  step('аккаунт удаляется целиком, гость не видит закрытых постов')

  // --- Агент ---
  await owner.goto(`${APP}/agents`)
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
  await see(owner, 'временно выключен')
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

  await guest.goto(`${APP}/agents`)
  await guest.getByRole('button', { name: /Редактор/ }).click()
  await guest.waitForURL('**/agents/*-*')
  await button(guest, 'Напиши вежливый отказ').click()
  await see(guest, 'Выберите одно дело')
  await shot(guest, 'chat-mobile')
  await fits(guest)
  step('на телефоне чат помещается в экран')

  await owner.goto(`${APP}/settings`)
  await button(owner, 'Выйти').click()
  await owner.waitForURL(`${APP}/`)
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
  await other.waitForURL('**/feed')
  await owner.goto(`${APP}/owner`)
  await owner.waitForURL('**/login**')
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
  plainApp.kill()
  services.close()
  await fake.close()
}
