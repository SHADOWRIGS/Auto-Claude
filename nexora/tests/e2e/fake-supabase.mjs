// Тестовая замена Supabase Auth и PostgREST поверх настоящего Postgres.
// Триггеры, RLS и функции работают по-настоящему, коды TOTP проверяются.
// Не для продакшена: поддержано только то, что вызывает приложение.
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import pg from 'pg'

const SECRET = 'test-only-secret'
const b64 = (value) => Buffer.from(value).toString('base64url')
const sha = (value) => createHash('sha256').update(value).digest('base64url')

export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', key).update(counter).digest()
  const offset = mac[19] & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0')
}

const sign = (claims) => {
  const body = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify(claims))}`
  return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`
}
function claimsOf(token = '') {
  const [head, body, mac] = token.split('.')
  if (!mac || createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url') !== mac) return null
  return JSON.parse(Buffer.from(body, 'base64url'))
}

class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    Object.assign(this, { status, code })
  }
}

export const SERVICE_KEY = 'test-service-key'

export async function startFakeSupabase(port) {
  const pool = new pg.Pool({ max: 5 })
  const q = async (sql, params) => (await pool.query(sql, params)).rows
  const mails = [] // { email, type, code, tokenHash, redirectTo }
  const links = new Map() // одноразовые code и token_hash
  const refresh = new Map()

  async function asRole(role, claims, sql, params) {
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ''])
      await client.query(`set local role ${role}`)
      const { rows } = await client.query(sql, params)
      await client.query('commit')
      return rows
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
  }

  async function userJson(id) {
    const [user] = await q('select * from auth.users where id = $1', [id])
    const factors = await q(
      "select id, friendly_name, status, 'totp' as factor_type, created_at, created_at as updated_at from auth.mfa_factors where user_id = $1 order by created_at", [id])
    return {
      id, aud: 'authenticated', role: 'authenticated', email: user.email, email_confirmed_at: user.email_confirmed_at,
      user_metadata: user.raw_user_meta_data, app_metadata: {}, identities: [], factors, created_at: user.created_at,
    }
  }
  async function issue(userId, sessionId) {
    const [session] = await q('select * from auth.sessions where id = $1', [sessionId])
    const now = Math.floor(Date.now() / 1000)
    const refresh_token = randomBytes(12).toString('hex')
    refresh.set(refresh_token, sessionId)
    return {
      access_token: sign({ sub: userId, session_id: sessionId, aal: session.aal, amr: [], role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 }),
      token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token, user: await userJson(userId),
    }
  }
  async function newSession(userId) {
    const [{ id }] = await q('insert into auth.sessions (user_id) values ($1) returning id', [userId])
    return issue(userId, id)
  }
  function sendMail(user, type, body, redirectTo) {
    const link = { userId: user.id, type, challenge: body.code_challenge }
    const code = randomUUID()
    const tokenHash = randomBytes(16).toString('hex')
    links.set(code, link)
    links.set(tokenHash, link)
    mails.push({ email: user.email, type, code, tokenHash, redirectTo })
  }
  async function useLink(key, verifier) {
    const link = links.get(key)
    links.delete(key)
    if (!link || (verifier !== undefined && sha(verifier) !== link.challenge)) throw new ApiError(403, 'otp_expired', 'Email link is invalid or has expired')
    await q('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [link.userId])
    return newSession(link.userId)
  }

  async function auth(method, path, query, body, token) {
    if (path === '/settings') return { external: { email: true, google: false, phone: false } }
    if (path === '/signup') {
      let user
      try {
        ;[user] = await asRole('supabase_auth_admin', null,
          'insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3) returning *',
          [body.email.toLowerCase(), sha(body.password), body.data ?? {}])
      } catch {
        throw new ApiError(500, 'unexpected_failure', 'Database error saving new user')
      }
      sendMail(user, 'signup', body, query.get('redirect_to'))
      return userJson(user.id)
    }
    if (path === '/recover') {
      const [user] = await q('select * from auth.users where email = $1', [body.email])
      if (user) sendMail(user, 'recovery', body, query.get('redirect_to'))
      return {}
    }
    if (path === '/verify') return useLink(body.token_hash)
    if (path === '/token') {
      const grant = query.get('grant_type')
      if (grant === 'pkce') return useLink(body.auth_code, body.code_verifier)
      if (grant === 'refresh_token') {
        const [session] = await q('select * from auth.sessions where id = $1', [refresh.get(body.refresh_token) ?? null])
        if (!session) throw new ApiError(400, 'refresh_token_not_found', 'Invalid Refresh Token')
        return issue(session.user_id, session.id)
      }
      const [user] = await q('select * from auth.users where email = $1 and encrypted_password = $2', [body.email, sha(body.password)])
      if (!user) throw new ApiError(400, 'invalid_credentials', 'Invalid login credentials')
      if (!user.email_confirmed_at) throw new ApiError(400, 'email_not_confirmed', 'Email not confirmed')
      return newSession(user.id)
    }

    const claims = claimsOf(token)
    const [session] = await q('select * from auth.sessions where id = $1', [claims?.session_id ?? null])
    if (!session) throw new ApiError(403, 'session_not_found', 'Session from session_id claim in JWT does not exist')
    const userId = session.user_id
    const factors = await q('select * from auth.mfa_factors where user_id = $1', [userId])
    const verified = factors.filter((factor) => factor.status === 'verified')
    const needAal2 = () => {
      if (verified.length && session.aal !== 'aal2') throw new ApiError(403, 'insufficient_aal', 'AAL2 required')
    }

    if (path === '/user') {
      if (method === 'PUT') {
        needAal2()
        await q('update auth.users set encrypted_password = $2 where id = $1', [userId, sha(body.password)])
      }
      return userJson(userId)
    }
    if (path === '/logout') {
      const others = query.get('scope') === 'others'
      await q(`delete from auth.sessions where user_id = $1 and (id = $2) = ${!others}`, [userId, session.id])
      return {}
    }
    if (path === '/factors') {
      needAal2()
      const secret = [...randomBytes(32)].map((byte) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[byte & 31]).join('')
      const [factor] = await q("insert into auth.mfa_factors (user_id, friendly_name, status, secret) values ($1, $2, 'unverified', $3) returning id", [userId, body.friendly_name, secret])
      const qr = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h4v4H0zM6 0h4v4H6zM0 6h4v4H0zM6 6h2v2H6z"/></svg>'
      return { id: factor.id, type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: qr, secret, uri: '' } }
    }
    const [, id, action] = path.match(/^\/factors\/([\w-]+)(?:\/(\w+))?$/) ?? []
    const factor = factors.find((item) => item.id === id)
    if (!factor) throw new ApiError(404, 'mfa_factor_not_found', 'Factor not found')
    if (method === 'DELETE') {
      if (factor.status === 'verified') needAal2()
      await q('delete from auth.mfa_factors where id = $1', [id])
      return { id }
    }
    if (action === 'challenge') return { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }
    const step = Math.floor(Date.now() / 30000)
    if (![step - 1, step, step + 1].some((item) => totp(factor.secret, item) === body.code)) {
      throw new ApiError(422, 'mfa_verification_failed', 'Invalid TOTP code entered')
    }
    await q("update auth.mfa_factors set status = 'verified' where id = $1", [id])
    await q("update auth.sessions set aal = 'aal2' where id = $1", [session.id])
    return issue(userId, session.id)
  }

  async function rest(method, path, query, body, token, single) {
    const claims = claimsOf(token)
    const role = token === SERVICE_KEY ? 'service_role' : claims ? 'authenticated' : 'anon'
    const name = path.match(/^\/(?:rpc\/)?(\w+)$/)[1]
    if (path.startsWith('/rpc/')) {
      const keys = Object.keys(body)
      const args = keys.map((key, index) => `${pg.escapeIdentifier(key)} => $${index + 1}`).join(', ')
      const [row] = await asRole(role, claims, `select public.${name}(${args}) as result`, Object.values(body))
      return row.result === '' ? null : row.result
    }
    const params = []
    const param = (value) => `$${params.push(value)}`
    const id = pg.escapeIdentifier
    const list = (text) => text.split(',').map((column) => id(column.trim())).join(', ')
    const returning = query.has('select') ? `returning ${list(query.get('select'))}` : ''
    const filters = [...query].filter(([, value]) => value.startsWith('eq.'))
    const where = () => (filters.length ? `where ${filters.map(([key, value]) => `${id(key)} = ${param(value.slice(3))}`).join(' and ')}` : '')
    let sql
    if (method === 'GET') {
      const [order, direction] = (query.get('order') ?? '').split('.')
      sql = `select ${list(query.get('select'))} from public.${name} ${where()}
        ${order ? `order by ${id(order)} ${direction === 'desc' ? 'desc' : 'asc'}` : ''} limit ${Number(query.get('limit') ?? 1000)}`
    } else if (method === 'POST') {
      const keys = Object.keys(body)
      sql = `insert into public.${name} (${keys.map(id).join(', ')}) values (${keys.map((key) => param(body[key])).join(', ')}) ${returning}`
    } else {
      // Как safeupdate в Supabase: менять и удалять можно только с условием.
      if (!filters.length) throw new ApiError(400, '21000', `${method} requires a WHERE clause`)
      const set = method === 'PATCH' && Object.keys(body).map((key) => `${id(key)} = ${param(body[key])}`).join(', ')
      sql = method === 'PATCH' ? `update public.${name} set ${set} ${where()} ${returning}` : `delete from public.${name} ${where()} ${returning}`
    }
    const rows = await asRole(role, claims, sql, params)
    if (!single) return rows
    if (rows.length !== 1) throw new ApiError(406, 'PGRST116', 'Cannot coerce the result to a single JSON object')
    return rows[0]
  }

  // Хранилище: права проверяют политики storage.objects, сами файлы лежат в памяти.
  const files = new Map()
  async function storage(method, path, request, token) {
    const claims = claimsOf(token)
    const run = (sql, params) => asRole(claims ? 'authenticated' : 'anon', claims, sql, params)
    const json = async () => JSON.parse((await request.text()) || '{}')
    if (path === '/object/sign/photos') {
      const { paths } = await json()
      const rows = await run('select name from storage.objects where bucket_id = $1 and name = any($2)', ['photos', paths])
      return paths.map((name) => (rows.some((row) => row.name === name)
        ? { path: name, error: null, signedURL: `/object/sign/photos/${name}?token=${sign({ name })}` }
        : { path: name, error: 'Either the object does not exist or you do not have access to it', signedURL: null }))
    }
    if (path === '/object/list/photos') {
      const { prefix } = await json()
      return (await run("select id, name from storage.objects where bucket_id = 'photos' and name like $1", [`${prefix}/%`]))
        .map((row) => ({ ...row, name: row.name.split('/').at(-1) }))
    }
    if (method === 'DELETE') {
      const { prefixes } = await json()
      const rows = await run("delete from storage.objects where bucket_id = 'photos' and name = any($1) returning name", [prefixes])
      for (const { name } of rows) files.delete(name)
      return rows
    }
    const name = path.replace('/object/photos/', '')
    const form = await request.formData()
    const file = [...form.values()].find((value) => typeof value !== 'string')
    await run("insert into storage.objects (bucket_id, name) values ('photos', $1)", [name])
    files.set(name, Buffer.from(await file.arrayBuffer()))
    return { Key: `photos/${name}` }
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] ?? '*')
    response.setHeader('Access-Control-Allow-Methods', '*')
    if (request.method === 'OPTIONS') return response.end()
    if (request.method === 'GET' && url.pathname.startsWith('/storage/v1/object/sign/photos/')) {
      const file = files.get(claimsOf(url.searchParams.get('token') ?? '')?.name)
      return response.writeHead(file ? 200 : 400, { 'Content-Type': 'image/jpeg' }).end(file)
    }
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const raw = Buffer.concat(chunks)
    const token = request.headers.authorization?.replace('Bearer ', '')
    const [, service, path] = url.pathname.match(/^\/(auth|rest|storage)\/v1(\/.*)$/) ?? []
    let status = 200
    let result
    try {
      result = service === 'storage'
        ? await storage(request.method, path, new Response(raw, { headers: { 'Content-Type': request.headers['content-type'] ?? '' } }), token)
        : await (service === 'auth' ? auth : rest)(request.method, path, url.searchParams, raw.length ? JSON.parse(raw) : {}, token,
          request.headers.accept?.includes('vnd.pgrst.object'))
    } catch (error) {
      status = error.status ?? 400
      result = { code: error.code, error_code: error.code, msg: error.message, message: error.message }
    }
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return {
    mails,
    files,
    q,
    async close() {
      server.closeAllConnections()
      server.close()
      await pool.end()
    },
  }
}
