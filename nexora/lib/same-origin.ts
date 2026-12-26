// Адрес сайта берём из Origin и сверяем с Host: чужой сайт не начнёт оплату за человека.
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  return origin && new URL(origin).host === host ? origin : null
}
