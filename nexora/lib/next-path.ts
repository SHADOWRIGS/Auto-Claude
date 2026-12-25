const PATH = /^\/(app|profile|billing|security|owner|reset-password|agents\/new|agents\/[\w-]{36}(\/settings)?|chat\/[\w-]{36})$/

// Только известные страницы, чтобы ссылка не увела на чужой сайт.
export function nextPath(value: unknown) {
  return typeof value === 'string' && PATH.test(value) ? value : '/app'
}
