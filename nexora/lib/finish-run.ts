import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { serviceClient } from './service'

// С серверным ключом записываем настоящий расход, без него остаётся верхняя оценка.
export async function finishRun(
  supabase: SupabaseClient, run: string, ok: boolean, text: string | null, input: number | null, output: number | null) {
  const result = { p_run: run, p_ok: ok, p_text: text }
  const { error } = process.env.SUPABASE_SECRET_KEY
    ? await serviceClient().rpc('finish_ai_run', { ...result, p_input: input, p_output: output })
    : await supabase.rpc('finish_own_run', result)
  if (error) console.error('finish run failed', run, error.message)
  return !error
}
