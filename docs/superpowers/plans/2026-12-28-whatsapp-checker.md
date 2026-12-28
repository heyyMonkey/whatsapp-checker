# План: проверка номеров в WhatsApp

**Spec:** docs/superpowers/specs/2026-12-28-whatsapp-checker-design.md
**Стек:** Node.js >= 20, baileys 7.3.1, qrcode 1.5.4, node:test. Выполняется в одной сессии.

- [x] lib/numbers.js: parseNumbers(text) -> [{input, phone|null, note}]
- [x] lib/checker.js: classifyReply(node) -> yes|no|invalid|unknown; runCheck(items, lookup, opts)
- [x] lib/csv.js: toCsv(results)
- [x] lib/whatsapp.js: WhatsApp { state, start(), lookup(phone), logout() }
- [x] server.js: createApp(wa) (state, check, stop, logout, results.csv), только 127.0.0.1
- [x] public/index.html, start.bat
- [x] Проверка в браузере

**Review Focus:** ошибка внутри ответа не считается «нет»; обрыв связи посреди списка;
10 цифр без кода страны; больше 100 номеров (отказ, а не обрезка); «+7…» в Excel остаётся текстом.
