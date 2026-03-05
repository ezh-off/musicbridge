# MusicBridge

Перенос плейлистов между Spotify и Яндекс.Музыкой.

## Настройка

1. Создайте приложение в [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Добавьте Redirect URI: `http://127.0.0.1:3001/api/spotify/callback`
3. Скопируйте Client ID и Client Secret в `backend/.env`:

```bash
cp backend/.env.example backend/.env
```

Для Яндекс.Музыки регистрация не нужна — авторизация через токен.

## Запуск

```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

Откройте http://localhost:5173

## Режимы переноса

- **Дополнить** — добавить треки, пропуская дубликаты
- **Перезаписать** — очистить плейлист и записать заново
- **В Любимые** — сохранить в Spotify Saved Tracks
