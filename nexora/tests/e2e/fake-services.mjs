// Имитация Gemini, Claude API и Stripe. Отвечает только на то, что вызывает приложение.
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'

export const WEBHOOK_SECRET = 'whsec_test'

export async function startFakeServices(port) {
  const state = { prompts: [], fail: null, delay: 0, checkout: null, subscription: null }

  const reply = (question) => ['Начнём с **главного**. ', `Вы спросили: «${question}». `, '\n\n1. Выберите одно дело\n2. Выделите на него час\n3. Остальное перенесите']

  // Создание поста и помощник просят JSON.
  function made(system, text) {
    if (text.includes('поддельный паспорт')) return { refused: true }
    if (system.includes('"palette"')) return { title: 'Рыжий кот открывает школу', text: `Готово по идее: ${text}`, emoji: '🐈', palette: 'coral', pattern: 'rays' }
    if (system.includes('"questions"')) return { questions: ['Когда праздник?', 'Кого приглашаем?'] }
    return { result: `Готовый текст.\n\n${text}` }
  }

  // Формат OpenAI Chat Completions: так отвечают Gemini и DeepSeek.
  function compatible({ model, response_format, messages: [system, ...messages] }, response) {
    state.prompts.push({ model, system: system.content, messages })
    if (state.fail) {
      const [status, message] = state.fail
      state.fail = null
      return response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message } }))
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const chunk = (delta, rest) => response.write(`data: ${JSON.stringify({ model, choices: [{ index: 0, delta, finish_reason: null, ...rest }] })}\n\n`)
    const last = messages.at(-1).content
    for (const content of response_format ? [JSON.stringify(made(system.content, last))] : reply(last)) chunk({ content })
    setTimeout(() => {
      chunk({}, { finish_reason: 'stop' })
      // 60 токенов размышлений видны только в общей сумме.
      response.end(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 500, completion_tokens: 40, total_tokens: 600 } })}\n\ndata: [DONE]\n\n`)
    }, state.delay)
  }

  function claude(body, response) {
    state.prompts.push(body)
    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const event = (data) => response.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`)
    const question = body.messages.at(-1).content
    const usage = { input_tokens: 500, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
    event({ type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } })
    event({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } })
    event({ type: 'content_block_stop', index: 0 })
    event({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } })
    for (const text of reply(question)) {
      event({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } })
    }
    setTimeout(() => {
      event({ type: 'content_block_stop', index: 1 })
      event({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { ...usage, output_tokens: 100 } })
      event({ type: 'message_stop' })
      response.end()
    }, state.delay)
  }

  function stripe(method, path, form) {
    if (path.startsWith('/v1/prices/')) return { id: 'price_test', object: 'price', active: true, currency: 'usd', unit_amount: 900, recurring: { interval: 'month', interval_count: 1 } }
    if (path === '/v1/checkout/sessions') {
      state.checkout = Object.fromEntries(form)
      return { id: 'cs_test', object: 'checkout.session', url: form.get('success_url') }
    }
    if (path === '/v1/billing_portal/sessions') return { id: 'bps_test', object: 'billing_portal.session', url: form.get('return_url') }
    if (path.startsWith('/v1/subscriptions/')) return state.subscription
    return null
  }

  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    const { pathname } = new URL(request.url, 'http://localhost')
    if (pathname === '/openai/chat/completions') return compatible(JSON.parse(raw), response)
    if (pathname === '/v1/messages') return claude(JSON.parse(raw), response)
    const result = stripe(request.method, pathname, new URLSearchParams(raw))
    response.writeHead(result ? 200 : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(result ?? { error: { message: `no fake for ${pathname}` } }))
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return {
    state,
    close() {
      server.closeAllConnections()
      server.close()
    },
  }
}

export function webhook(url, type, object, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify({ id: 'evt_test', object: 'event', type, data: { object } })
  const time = Math.floor(Date.now() / 1000)
  const mac = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex')
  return fetch(url, { method: 'POST', body, headers: { 'stripe-signature': `t=${time},v1=${mac}` } })
}
