import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { AiError, complete } from '@/lib/ai'
import { aiProvider, PROVIDERS } from '@/lib/config'
import { finishRun } from '@/lib/finish-run'
import { postPrompt, readMade, taskPrompt } from '@/lib/make'
import { sameOrigin } from '@/lib/same-origin'
import { serverClient } from '@/lib/supabase-server'
import { TASKS, type TaskKey } from '@/lib/tasks'

export const maxDuration = 60

const fail = (code: string, status = 400) => Response.json({ code }, { status })
const line = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

// Делает пост из идеи или выполняет задание помощника. Ничего не публикует.
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail('not_allowed', 403)
  const provider = aiProvider()
  if (!provider) return fail('ai_not_configured', 503)
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const kind = body?.kind === 'task' ? 'task' : 'post'
  const text = line(body?.text, 2000)

  let system = postPrompt
  let content = text
  if (kind === 'task') {
    const task = typeof body?.task === 'string' && Object.hasOwn(TASKS, body.task) ? (body.task as TaskKey) : null
    const answers = (Array.isArray(body?.answers) ? body.answers.slice(0, 3) : []) as { q?: unknown; a?: unknown }[]
    system = taskPrompt(task, task !== null || answers.length > 0)
    content = [text, ...answers.map(({ q, a }) => `${line(q, 300)}\n${line(a, 2000) || '—'}`)].filter(Boolean).join('\n\n')
  }
  if (!content) return fail('invalid_message')

  const supabase = await serverClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user && kind === 'task') return fail('not_allowed', 403)
  const p_bytes = Buffer.byteLength(system + content) + 200
  const { data: run, error } = auth.user
    ? await supabase.rpc('start_create_run', { p_client_id: crypto.randomUUID(), p_provider: provider, p_bytes })
    : await supabase.rpc('start_guest_run', {
        // Ключ сервиса служит секретом: по хешу адрес не восстановить.
        p_visitor: createHash('sha256').update(`${process.env[PROVIDERS[provider].key]}${request.headers.get('x-real-ip') ?? ''}`).digest('hex'),
        p_provider: provider,
        p_bytes,
      })
  if (error) return fail(error.message)

  let code = 'ai_failed'
  try {
    const answer = await complete(provider, { model_id: run.model_id, max_tokens: run.max_tokens, system, messages: [{ role: 'user', content }], json: true })
    const made = answer.refused ? { refused: true as const } : readMade(answer.text, kind)
    if (run.run_id) await finishRun(supabase, run.run_id, made !== null, null, answer.input, answer.output)
    if (made && !('refused' in made)) return Response.json(made)
    if (made) code = 'ai_refused'
  } catch (cause) {
    if (cause instanceof AiError) code = cause.code
    console.error('make failed', cause instanceof Error ? cause.message : cause)
    if (run.run_id) await finishRun(supabase, run.run_id, false, null, null, null)
  }
  return fail(code, code === 'ai_refused' ? 422 : 502)
}
