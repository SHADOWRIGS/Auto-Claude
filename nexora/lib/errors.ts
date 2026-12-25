const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Неверная почта или пароль.'],
  [/email not confirmed/i, 'Сначала подтвердите почту по ссылке из письма.'],
  [/invalid totp|invalid.*code/i, 'Код не подошёл. Дождитесь нового кода и проверьте время на телефоне.'],
  [/database error saving new user|registration_closed/i, 'Регистрация закрыта или код владельца не подошёл.'],
  [/backup_factor_required/i, 'Сначала добавьте запасное устройство в разделе «Безопасность».'],
  [/not_allowed/i, 'Недостаточно прав. Войдите заново со вторым фактором.'],
  [/mfa_required|aal2/i, 'Нужен вход со вторым фактором.'],
  [/rate limit|too many|security purposes/i, 'Слишком много попыток. Подождите минуту.'],
  [/different from the old/i, 'Новый пароль должен отличаться от старого.'],
  [/password/i, 'Пароль слишком простой: нужно не меньше 10 символов.'],
  [/fetch|network/i, 'Нет связи с сервером. Проверьте интернет.'],
]

export function errorText(error: { message: string }) {
  return MESSAGES.find(([pattern]) => pattern.test(error.message))?.[1] ?? 'Не получилось. Попробуйте ещё раз.'
}
