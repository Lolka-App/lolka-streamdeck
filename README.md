# Lolka X для Stream Deck и Stream Dock

Плагины выводят управление Lolka X на кнопки и регуляторы: микрофон, звук, рация, камера, трансляция, голосовые и
текстовые каналы, звуковая панель, статус, громкость и режим голоса.

- Stream Deck от Elgato (приложение Stream Deck 7.1 и новее, Windows и macOS);
- Stream Dock от Ajazz и Mirabox (приложение Stream Dock 3.10.191 и новее, Windows и macOS).

Плагин подключается к локальному серверу Lolka X и ничего не хранит. Аккаунты и регистрация не нужны: при первом
подключении Lolka X сама спросит, разрешить ли плагину управлять ею. Выбор запоминается и меняется в настройках Lolka X.

## Установка

### Stream Deck

1. Скачай файл [`app.lolka.streamdeck.streamDeckPlugin`](https://github.com/Lolka-App/lolka-streamdeck/releases/latest/download/app.lolka.streamdeck.streamDeckPlugin).
2. Дважды щёлкни по нему: приложение Stream Deck предложит установить плагин. Подтверди.
3. Найди категорию «Lolka X» в списке действий и перетащи нужные действия на кнопки.
4. Запусти Lolka X и нажми «Разрешить» в окне, которое появится.

### Stream Dock

1. Скачай файл [`com.lolka.streamdock.lolkax.sdPlugin`](https://github.com/Lolka-App/lolka-streamdock/releases/latest/download/com.lolka.streamdock.lolkax.sdPlugin).
2. Дважды щёлкни по нему и подтверди установку в приложении Stream Dock.
3. Если приложение не открывает файл, установи вручную. Это ZIP-архив: переименуй файл так, чтобы он оканчивался на
   `.zip`, и распакуй. Папку `com.lolka.streamdock.lolkax.sdPlugin` (в ней сразу лежит `manifest.json`) положи в
   папку плагинов и перезапусти приложение Stream Dock:
   - Windows: `%APPDATA%\HotSpot\StreamDock\plugins\`;
   - macOS: `~/Library/Application Support/HotSpot/StreamDock/plugins/`.
4. Найди категорию «Lolka X» в списке действий и перетащи нужные действия на кнопки и регуляторы.
5. Запусти Lolka X и нажми «Разрешить» в окне, которое появится.

Если кнопки серые, открой настройки действия: сверху написано, что не так (Lolka X не запущена, нужно разрешение,
нужно обновить Lolka X или плагин), и есть кнопки «Запустить Lolka X» и «Попробовать снова».

## Разработка

Нужны Node.js 20.8.1 или новее и [pnpm](https://pnpm.io). Lolka X и устройство для сборки и тестов не нужны: тесты
поднимают мок Lolka X и эмулятор приложения-хозяина.

```
pnpm install
pnpm typecheck
pnpm lint
pnpm test                       # юниты, контракт против мока, интеграция
pnpm build:e2e && pnpm e2e      # сборка и E2E в эмуляторе приложения
pnpm build                      # dist/elgato и dist/mirabox
pnpm mock --port 6499           # мок Lolka X для разработки
```

Один код на два плагина:

- `packages/core` – клиент RPC, состояние, логика кнопок и отрисовка;
- `packages/elgato` и `packages/mirabox` – тонкие адаптеры под приложения Stream Deck и Stream Dock;
- `packages/pi` – страницы настроек действий;
- `packages/mock-rpc`, `packages/fake-host`, `packages/*-tests` – мок, эмулятор и тесты;
- `tools` – сборка манифестов, картинок и установщиков.

`pnpm build` собирает папки плагинов, `pnpm pack:mirabox` – установщик Stream Dock, `pnpm pack:elgato` – файл для
Stream Deck. Чтобы плагин ходил только на один порт, например на мок, собери его так:
`pnpm build --dev --rpc-port 6499`.

Как устроено общение с Lolka X: [документация RPC](https://lolka.app/developers/rpc) и [docs/rpc-contract.md](docs/rpc-contract.md).

## Лицензия

Код – [MIT](LICENSE), правообладатель – Lolka. Логотип и название Lolka под эту лицензию не попадают.

Сторонние компоненты и их лицензии: [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt). Иконки кнопок – из набора
[Lucide](https://lucide.dev) (ISC).
