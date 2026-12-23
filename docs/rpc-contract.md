# RPC Lolka X

Плагины работают с локальным RPC-сервером Lolka X по WebSocket. Протокол, вход, команды, события и коды закрытия
описаны на https://lolka.app/developers/rpc. Здесь только то, что относится к этим плагинам.

## Плагины

- Зарезервированные client_id: `1001` – Stream Deck (Elgato), `1002` – Stream Dock (Ajazz, Mirabox). Значения лежат в
  `packages/core/src/rpc/clients.ts`.
- Lolka X узнаётся по первому кадру: READY с блоком `data.lolka` и целым `protocol` не меньше 1. Чужим серверам
  плагин не шлёт ничего.
- Типы, на которые опирается плагин: `packages/core/src/rpc/types.ts`.

## Проверка

Контрактные тесты лежат в `packages/contract-tests` и по умолчанию идут против мока. Против настоящей Lolka X:

```
LOLKA_RPC_URL=ws://127.0.0.1:6472 LOLKA_RPC_CLIENT_ID=1001 pnpm contract-test
```

Согласие для `1001` в Lolka X должно быть дано заранее. Мок для разработки: `pnpm mock --port 6499`.
