# holy

## The Forbidden Archive

*Chronicle of Computational Power*: desktop-виджет, который показывает реальное использование Claude. Все цифры берутся из документированных источников. Если источника нет, виджет пишет `N/A`.

Нужен только Node.js 20.12 или новее. npm-зависимостей нет, `npm install` не требуется.

```bash
npm start                  # отдельное окно (Chrome, Edge, Brave или Chromium)
npm run compact            # узкое окно
npm run server             # только сервер, адрес http://127.0.0.1:4666
npm run audit              # что доступно на этой машине, в терминале
npm test
```

Если браузера на Chromium нет, архив откроется вкладкой в браузере по умолчанию.

### Лимиты подписки

Claude Code передаёт лимиты только своей команде status line. Чтобы архив их видел, один раз установите мост:

```bash
npm run bridge:install
```

Команда меняет поле `statusLine` в `~/.claude/settings.json` и сохраняет копию прежнего файла в `~/.forbidden-archive/`. Если у вас уже была своя строка состояния, она продолжит работать. Вернуть всё назад: `npm run bridge:uninstall`.

Цифры появятся после первого ответа Claude в интерактивной сессии. Если папку проекта перенести, выполните установку ещё раз.

### Расход API организации

Нужен Admin-ключ (`sk-ant-admin...`) из Claude Console:

```bash
ANTHROPIC_ADMIN_KEY=sk-ant-admin... npm start
```

Ключ читается только из окружения, не сохраняется и не попадает в интерфейс.

### Настройки

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `CLAUDE_CONFIG_DIR` | папка Claude Code | `~/.claude` |
| `FORBIDDEN_ARCHIVE_HOME` | данные архива | `~/.forbidden-archive` |
| `FORBIDDEN_ARCHIVE_PORT` | порт | `4666` |
| `FORBIDDEN_ARCHIVE_BROWSER` | путь к браузеру для окна | найти автоматически |

Через прокси: `NODE_USE_ENV_PROXY=1 npm start` (Node 22.21 или новее).

### Устройство

```
bin/archive.mjs          запуск сервера и окна
bin/bridge.mjs           установка и удаление моста
bin/audit.mjs            сводка источников в терминале
src/sources/             по модулю на источник: transcripts, limits, organization, service
src/bridge/              команда status line и её установка
src/ledger.mjs           постоянная локальная история
src/stats.mjs            расчёт периодов и сессий
src/collector.mjs        расписание опроса, изоляция сбоев
src/server.mjs           локальный HTTP-сервер (только 127.0.0.1)
public/                  интерфейс
```

Источники, их точность и ограничения: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
