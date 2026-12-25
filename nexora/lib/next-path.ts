const PATHS = ['/app', '/security', '/owner', '/reset-password'] as const
export type NextPath = (typeof PATHS)[number]

// Только известные страницы, чтобы ссылка не увела на чужой сайт.
export function nextPath(value: unknown): NextPath {
  return PATHS.find((path) => path === value) ?? '/app'
}
