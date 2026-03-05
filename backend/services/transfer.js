import axios from 'axios';
import { spotifyTokens, refreshSpotifyToken } from '../routes/spotify.js';

const SPOTIFY_API = 'https://api.spotify.com/v1';
const YANDEX_API = 'https://api.music.yandex.net';
const BATCH_SIZE = 50;

function getSpotifyToken() {
  return spotifyTokens.accessToken;
}

async function spotifyRequest(config, retries = 5) {
  config.headers = { ...config.headers, Authorization: `Bearer ${getSpotifyToken()}` };
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await axios(config);
    } catch (err) {
      const status = err.response?.status;

      if (status === 429) {
        const retryAfter = parseInt(err.response?.headers?.['retry-after'] || '5', 10);
        if (retryAfter > 120) {
          throw new Error(`Spotify rate limit: необходимо подождать ${Math.ceil(retryAfter / 60)} минут. Попробуйте позже.`);
        }
        const waitMs = (retryAfter + 1) * 1000;
        console.warn(`Rate limited (429), retrying in ${retryAfter + 1}s`);
        await delay(waitMs);
        continue;
      }

      if ((status === 401 || status === 403) && spotifyTokens.refreshToken) {
        const refreshed = await refreshSpotifyToken();
        if (refreshed) {
          config.headers.Authorization = `Bearer ${getSpotifyToken()}`;
          continue;
        }
      }

      throw err;
    }
  }
  throw new Error(`Spotify request failed after ${retries + 1} attempts`);
}

// ─── Source: fetch tracks ───

async function getSpotifyPlaylistTracks(playlistId) {
  const allTracks = [];
  let url = `${SPOTIFY_API}/playlists/${playlistId}/items?limit=100`;
  while (url) {
    const res = await spotifyRequest({ method: 'get', url });
    allTracks.push(
      ...res.data.items.filter((i) => i.item || i.track).map((i) => {
        const t = i.item || i.track;
        return {
          name: t.name,
          artist: t.artists.map((a) => a.name).join(', '),
          album: t.album?.name || '',
          uri: t.uri,
        };
      })
    );
    url = res.data.next;
  }
  return allTracks;
}

async function getSpotifyPlaylistName(playlistId) {
  const res = await spotifyRequest({ method: 'get', url: `${SPOTIFY_API}/playlists/${playlistId}` });
  return res.data.name;
}

async function getYandexLikedTracks(userId, token) {
  const headers = { Authorization: `OAuth ${token}` };
  const likesRes = await axios.get(`${YANDEX_API}/users/${userId}/likes/tracks`, { headers });
  const entries = likesRes.data.result.library.tracks || [];
  const trackIds = entries.map((e) => e.id);

  const allTracks = [];
  for (let i = 0; i < trackIds.length; i += 100) {
    const chunk = trackIds.slice(i, i + 100);
    const infoRes = await axios.post(
      `${YANDEX_API}/tracks`,
      new URLSearchParams({ 'track-ids': chunk.join(',') }),
      { headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    allTracks.push(
      ...infoRes.data.result.map((t) => ({
        name: t.title,
        artist: t.artists?.map((a) => a.name).join(', ') || '',
        album: t.albums?.[0]?.title || '',
      }))
    );
  }
  return allTracks;
}

async function getYandexPlaylistTracks(playlistKind, userId, token) {
  if (playlistKind === 'likes') return getYandexLikedTracks(userId, token);
  const res = await axios.get(`${YANDEX_API}/users/${userId}/playlists/${playlistKind}`, {
    headers: { Authorization: `OAuth ${token}` },
  });
  return (res.data.result.tracks || []).map((item) => {
    const t = item.track;
    return {
      name: t.title,
      artist: t.artists?.map((a) => a.name).join(', ') || '',
      album: t.albums?.[0]?.title || '',
    };
  });
}

async function getYandexPlaylistName(playlistKind, userId, token) {
  if (playlistKind === 'likes') return 'Мне нравится';
  const res = await axios.get(`${YANDEX_API}/users/${userId}/playlists/${playlistKind}`, {
    headers: { Authorization: `OAuth ${token}` },
  });
  return res.data.result.title;
}

// ─── Destination: existing tracks for dedup ───

async function getExistingSpotifyUris(playlistId) {
  const uris = new Set();
  let url = `${SPOTIFY_API}/playlists/${playlistId}/items?limit=100`;
  while (url) {
    const res = await spotifyRequest({ method: 'get', url });
    for (const item of res.data.items) {
      const t = item.item || item.track;
      if (t?.uri) uris.add(t.uri);
    }
    url = res.data.next;
  }
  return uris;
}

async function getExistingYandexTrackIds(playlistKind, userId, token) {
  const ids = new Set();
  const res = await axios.get(`${YANDEX_API}/users/${userId}/playlists/${playlistKind}`, {
    headers: { Authorization: `OAuth ${token}` },
  });
  for (const item of res.data.result.tracks || []) {
    ids.add(String(item.track.id));
  }
  return ids;
}

// ─── Clear playlist ───

async function clearSpotifyPlaylist(playlistId) {
  const uris = [];
  let url = `${SPOTIFY_API}/playlists/${playlistId}/items?limit=100`;
  while (url) {
    const res = await spotifyRequest({ method: 'get', url });
    for (const item of res.data.items) {
      const t = item.item || item.track;
      if (t?.uri) uris.push({ uri: t.uri });
    }
    url = res.data.next;
  }
  for (let i = 0; i < uris.length; i += 100) {
    const res = await fetch(`${SPOTIFY_API}/playlists/${playlistId}/items`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${getSpotifyToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: uris.slice(i, i + 100) }),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        await refreshSpotifyToken();
        const retry = await fetch(`${SPOTIFY_API}/playlists/${playlistId}/items`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${getSpotifyToken()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: uris.slice(i, i + 100) }),
        });
        if (!retry.ok) throw new Error(`DELETE playlist items [${retry.status}]`);
      } else {
        throw new Error(`DELETE playlist items [${res.status}]`);
      }
    }
  }
  return uris.length;
}

async function clearYandexPlaylist(playlistKind, userId, token) {
  const res = await axios.get(`${YANDEX_API}/users/${userId}/playlists/${playlistKind}`, {
    headers: { Authorization: `OAuth ${token}` },
  });
  const playlist = res.data.result;
  const trackCount = playlist.tracks?.length || 0;
  if (trackCount === 0) return 0;
  const revision = playlist.revision;
  const diff = JSON.stringify([{ op: 'delete', from: 0, to: trackCount }]);
  await axios.post(
    `${YANDEX_API}/users/${userId}/playlists/${playlistKind}/change-relative`,
    new URLSearchParams({ diff, revision: String(revision) }),
    { headers: { Authorization: `OAuth ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  return trackCount;
}

// ─── Search ───

async function searchSpotify(query) {
  try {
    const res = await spotifyRequest({
      method: 'get',
      url: `${SPOTIFY_API}/search`,
      params: { q: query, type: 'track', limit: 5 },
    });
    const track = res.data.tracks.items[0];
    return track ? { id: track.id, uri: track.uri, name: track.name, artist: track.artists[0]?.name } : null;
  } catch {
    return null;
  }
}

async function searchYandex(query, token) {
  try {
    const res = await axios.get(`${YANDEX_API}/search`, {
      params: { text: query, type: 'track', page: 0 },
      headers: { Authorization: `OAuth ${token}` },
    });
    const track = res.data.result.tracks?.results?.[0];
    return track
      ? { id: track.id, albumId: track.albums?.[0]?.id, name: track.title, artist: track.artists?.[0]?.name }
      : null;
  } catch {
    return null;
  }
}

// ─── Create & add ───

async function createSpotifyPlaylist(name) {
  const res = await spotifyRequest({
    method: 'post',
    url: `${SPOTIFY_API}/me/playlists`,
    data: { name, description: 'Transferred via MusicBridge', public: false },
  });
  return res.data.id;
}

async function addToSpotifyPlaylist(playlistId, uris, position) {
  for (let i = 0; i < uris.length; i += 100) {
    await spotifyRequest({
      method: 'post',
      url: `${SPOTIFY_API}/playlists/${playlistId}/items`,
      data: { uris: uris.slice(i, i + 100), position: position + i },
    });
  }
}

async function saveToSpotifyLiked(trackIds) {
  for (let i = 0; i < trackIds.length; i += 40) {
    const uris = trackIds.slice(i, i + 40).map((id) => `spotify:track:${id}`).join(',');
    const url = `${SPOTIFY_API}/me/library?uris=${encodeURIComponent(uris)}`;

    const doFetch = async () => {
      const res = await fetch(url, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${getSpotifyToken()}` },
      });
      if (!res.ok) {
        const body = await res.text();
        console.error(`saveToSpotifyLiked [${res.status}]:`, body);
        return { ok: false, status: res.status, body };
      }
      return { ok: true };
    };

    let result = await doFetch();
    if (!result.ok && (result.status === 401 || result.status === 403)) {
      await refreshSpotifyToken();
      result = await doFetch();
    }
    if (!result.ok) {
      throw new Error(`PUT /me/library [${result.status}]: ${result.body}`);
    }
  }
}

async function createYandexPlaylist(name, userId, token) {
  const res = await axios.post(
    `${YANDEX_API}/users/${userId}/playlists/create`,
    new URLSearchParams({ title: name, visibility: 'private' }),
    { headers: { Authorization: `OAuth ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
  return res.data.result.kind;
}

async function addToYandexPlaylist(playlistKind, tracks, userId, token, position) {
  const playlistRes = await axios.get(
    `${YANDEX_API}/users/${userId}/playlists/${playlistKind}`,
    { headers: { Authorization: `OAuth ${token}` } }
  );
  const revision = playlistRes.data.result.revision;
  const diff = JSON.stringify([{
    op: 'insert',
    at: position,
    tracks: tracks.map((t) => ({ id: t.id, albumId: t.albumId })),
  }]);
  await axios.post(
    `${YANDEX_API}/users/${userId}/playlists/${playlistKind}/change-relative`,
    new URLSearchParams({ diff, revision: String(revision) }),
    { headers: { Authorization: `OAuth ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' } }
  );
}

// ─── Find existing playlist by name (dedup) ───

async function findSpotifyPlaylistByName(name) {
  let url = `${SPOTIFY_API}/me/playlists?limit=50`;
  while (url) {
    const res = await spotifyRequest({ method: 'get', url });
    const match = res.data.items.find((p) => p.name === name);
    if (match) return match.id;
    url = res.data.next;
  }
  return null;
}

async function findYandexPlaylistByName(name, userId, token) {
  const res = await axios.get(`${YANDEX_API}/users/${userId}/playlists/list`, {
    headers: { Authorization: `OAuth ${token}` },
  });
  const match = res.data.result.find((p) => p.title === name);
  return match ? match.kind : null;
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Main transfer ───

export async function transferTracks({
  source,
  destination,
  playlistIds,
  sourceToken,
  destToken,
  yandexUserId,
  spotifyUserId,
  mode,
  onProgress,
}) {
  const results = [];

  for (const playlistId of playlistIds) {
    let playlistName, sourceTracks;

    if (source === 'spotify') {
      playlistName = await getSpotifyPlaylistName(playlistId);
      sourceTracks = await getSpotifyPlaylistTracks(playlistId);
    } else {
      const kind = playlistId.includes(':') ? playlistId.split(':')[1] : playlistId;
      playlistName = await getYandexPlaylistName(kind, yandexUserId, sourceToken);
      sourceTracks = await getYandexPlaylistTracks(kind, yandexUserId, sourceToken);
    }

    onProgress?.({
      type: 'playlist_start',
      playlistName,
      totalTracks: sourceTracks.length,
    });

    const toLiked = mode === 'to_liked' && destination === 'spotify';

    let destPlaylistId;
    let existingTracks = new Set();

    if (toLiked) {
      onProgress?.({ type: 'info', message: 'Треки будут добавлены в «Любимые треки» Spotify' });
    } else if (destination === 'spotify') {
      destPlaylistId = await findSpotifyPlaylistByName(playlistName);
      if (destPlaylistId) {
        if (mode === 'overwrite') {
          const cleared = await clearSpotifyPlaylist(destPlaylistId);
          onProgress?.({ type: 'info', message: `Плейлист "${playlistName}" очищен (удалено ${cleared} треков), перезаписываем` });
        } else {
          existingTracks = await getExistingSpotifyUris(destPlaylistId);
          onProgress?.({ type: 'info', message: `Плейлист "${playlistName}" уже существует, дубли будут пропущены (${existingTracks.size} треков)` });
        }
      } else {
        destPlaylistId = await createSpotifyPlaylist(playlistName);
        onProgress?.({ type: 'info', message: `Создан плейлист "${playlistName}"` });
      }
    } else {
      destPlaylistId = await findYandexPlaylistByName(playlistName, yandexUserId, destToken);
      if (destPlaylistId) {
        if (mode === 'overwrite') {
          const cleared = await clearYandexPlaylist(destPlaylistId, yandexUserId, destToken);
          onProgress?.({ type: 'info', message: `Плейлист "${playlistName}" очищен (удалено ${cleared} треков), перезаписываем` });
        } else {
          existingTracks = await getExistingYandexTrackIds(destPlaylistId, yandexUserId, destToken);
          onProgress?.({ type: 'info', message: `Плейлист "${playlistName}" уже существует, дубли будут пропущены (${existingTracks.size} треков)` });
        }
      } else {
        destPlaylistId = await createYandexPlaylist(playlistName, yandexUserId, destToken);
        onProgress?.({ type: 'info', message: `Создан плейлист "${playlistName}"` });
      }
    }

    const notFound = [];
    const skippedDupes = [];
    let transferred = 0;
    let insertPosition = existingTracks.size;
    let batch = [];

    for (let i = 0; i < sourceTracks.length; i++) {
      const track = sourceTracks[i];
      const query = `${track.artist} ${track.name}`;

      const found = destination === 'spotify'
        ? await searchSpotify(query)
        : await searchYandex(query, destToken);

      if (found) {
        const isDupe = !toLiked && (destination === 'spotify'
          ? existingTracks.has(found.uri)
          : existingTracks.has(String(found.id)));

        if (isDupe) {
          skippedDupes.push({ name: track.name, artist: track.artist });
          onProgress?.({
            type: 'track',
            status: 'skip',
            trackName: track.name,
            trackArtist: track.artist,
            current: i + 1,
            total: sourceTracks.length,
            transferred,
            playlistName,
          });
        } else {
          batch.push(found);
          if (!toLiked) {
            if (destination === 'spotify') existingTracks.add(found.uri);
            else existingTracks.add(String(found.id));
          }

          onProgress?.({
            type: 'track',
            status: 'found',
            trackName: found.name,
            trackArtist: found.artist,
            current: i + 1,
            total: sourceTracks.length,
            transferred: transferred + batch.length,
            playlistName,
          });
        }
      } else {
        notFound.push({ name: track.name, artist: track.artist });
        onProgress?.({
          type: 'track',
          status: 'not_found',
          trackName: track.name,
          trackArtist: track.artist,
          current: i + 1,
          total: sourceTracks.length,
          transferred,
          playlistName,
        });
      }

      if (batch.length >= BATCH_SIZE || (i === sourceTracks.length - 1 && batch.length > 0)) {
        try {
          if (toLiked) {
            await saveToSpotifyLiked(batch.map((t) => t.id));
          } else if (destination === 'spotify') {
            await addToSpotifyPlaylist(destPlaylistId, batch.map((t) => t.uri), insertPosition);
          } else {
            await addToYandexPlaylist(destPlaylistId, batch, yandexUserId, destToken, insertPosition);
          }
          insertPosition += batch.length;
          transferred += batch.length;
        } catch (err) {
          console.error('Batch add failed:', err.message);
          onProgress?.({ type: 'info', message: `⚠ Ошибка добавления пачки: ${err.message}` });
        }
        batch = [];
      }

      await delay(1000);
    }

    const result = {
      playlistName,
      totalTracks: sourceTracks.length,
      transferred,
      skippedDupes: skippedDupes.length,
      notFound,
    };
    results.push(result);

    onProgress?.({
      type: 'playlist_done',
      ...result,
    });
  }

  return results;
}
