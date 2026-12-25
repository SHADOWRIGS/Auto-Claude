import { after, type NextRequest } from 'next/server'
import { AiError, answer, type Answer, type Run } from '@/lib/ai'
import type { ChatEvent } from '@/lib/chat-events'
import { aiProvider } from '@/lib/config'
import { serviceClient } from '@/lib/service'
import { serverClient } from '@/lib/supabase-server'

export const maxDuration = 120

const fail = (code: string, status: number) => Response.json({ code }, { status })

export async function POST(request: NextRequest) {
  const provider = aiProvider()
  if (!provider) return fail('ai_not_configured', 503)
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return fail('invalid_message', 400)

  // Все проверки прав, лимитов и повторов делает база от имени пользователя.
  const supabase = await serverClient()
  const { data, error } = await supabase.rpc('start_ai_run', {
    p_agent: body.agent,
    p_conversation: body.conversation ?? null,
    p_client_id: body.clientId,
    p_text: body.text,
    p_provider: provider,
  })
  if (error) return fail(error.message, 400)
  const run = data as Run

  const encoder = new TextEncoder()
  let open = true
  let controller: ReadableStreamDefaultController<Uint8Array>
  const send = (event: ChatEvent) => {
    if (open) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
  }
  const stream = new ReadableStream<Uint8Array>({
    start: (value) => void (controller = value),
    // Человек закрыл страницу: ответ уже оплачен, поэтому дописываем его в чат.
    cancel: () => void (open = false),
  })

  async function work() {
    send({ type: 'start', conversation: run.conversation_id })
    let result: Answer | null = null
    let started = false
    let streamed = ''
    let code = 'ai_failed'
    try {
      result = await answer(provider!, run, (text) => {
        started = true
        streamed += text
        if (text) send({ type: 'text', text })
      })
    } catch (cause) {
      if (cause instanceof AiError) code = cause.code
      console.error('ai run failed', run.run_id, cause instanceof Error ? cause.message : cause)
    }
    // До начала ответа ничего не потрачено. После обрыва расход неизвестен,
    // и база оставляет верхнюю оценку.
    const unknown = started ? null : 0
    const { error } = await serviceClient().rpc('finish_ai_run', {
      p_run: run.run_id,
      p_ok: result !== null && !result.refused,
      p_text: result ? result.text : streamed,
      p_input: result ? result.input : unknown,
      p_output: result ? result.output : unknown,
    })
    if (error) console.error('finish_ai_run failed', run.run_id, error.message)

    if (!result || error) send({ type: 'error', code })
    else send({ type: 'done', ...(result.refused ? { note: 'refused' } : result.cut && { note: 'cut' }) })
    if (open) controller.close()
    open = false
  }
  after(work())

  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
