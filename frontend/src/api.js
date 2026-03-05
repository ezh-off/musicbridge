const API = '/api';

export async function getSpotifyAuthUrl() {
  const res = await fetch(`${API}/spotify/auth`);
  const data = await res.json();
  return data.url;
}

export async function getYandexTokenUrl() {
  const res = await fetch(`${API}/yandex/token-url`);
  const data = await res.json();
  return data.url;
}

export async function connectYandex(token) {
  const res = await fetch(`${API}/yandex/connect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Connection failed');
  return data;
}

export async function getSpotifyStatus() {
  const res = await fetch(`${API}/spotify/status`);
  return res.json();
}

export async function getYandexStatus() {
  const res = await fetch(`${API}/yandex/status`);
  return res.json();
}

export async function disconnectSpotify() {
  await fetch(`${API}/spotify/disconnect`, { method: 'POST' });
}

export async function disconnectYandex() {
  await fetch(`${API}/yandex/disconnect`, { method: 'POST' });
}

export async function getPlaylists(service) {
  const res = await fetch(`${API}/${service}/playlists`);
  if (!res.ok) throw new Error('Failed to fetch playlists');
  return res.json();
}

export function clearSpotifyLiked({ onProgress, onDone, onError }) {
  const controller = new AbortController();

  fetch(`${API}/spotify/clear-liked`, {
    method: 'POST',
    signal: controller.signal,
  })
    .then(async (response) => {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'done') onDone?.(data);
            else if (data.type === 'error') onError?.(data);
            else onProgress?.(data);
          }
        }
      }
    })
    .catch((err) => {
      if (err.name !== 'AbortError') onError?.({ error: err.message });
    });

  return () => controller.abort();
}

export function startTransferStream(source, playlistIds, mode, { onProgress, onDone, onError }) {
  const controller = new AbortController();

  fetch(`${API}/transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, playlistIds, mode }),
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Transfer failed');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        let eventName = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventName = line.slice(7);
          } else if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));
            if (eventName === 'progress') onProgress?.(data);
            else if (eventName === 'done') onDone?.(data);
            else if (eventName === 'error') onError?.(data);
            eventName = '';
          }
        }
      }
    })
    .catch((err) => {
      if (err.name !== 'AbortError') onError?.({ error: err.message });
    });

  return () => controller.abort();
}
