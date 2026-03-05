import { Router } from 'express';
import axios from 'axios';

const router = Router();

const YANDEX_MUSIC_API = 'https://api.music.yandex.net';
const YANDEX_MUSIC_CLIENT_ID = '23cabbbdc6cd418abb4b39c32c41195d';

export const yandexTokens = {
  accessToken: null,
  userId: null,
  username: null,
};

router.get('/token-url', (req, res) => {
  const params = new URLSearchParams({
    response_type: 'token',
    client_id: YANDEX_MUSIC_CLIENT_ID,
  });
  res.json({ url: `https://oauth.yandex.ru/authorize?${params}` });
});

router.post('/connect', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'Token is required' });

  try {
    const statusRes = await axios.get(`${YANDEX_MUSIC_API}/account/status`, {
      headers: { Authorization: `OAuth ${token}` },
    });

    yandexTokens.accessToken = token;
    yandexTokens.userId = statusRes.data.result.account.uid;
    yandexTokens.username = statusRes.data.result.account.login;

    res.json({
      connected: true,
      userId: yandexTokens.userId,
      username: yandexTokens.username,
    });
  } catch (err) {
    console.error('Yandex connect error:', err.response?.data || err.message);
    res.status(401).json({ error: 'Неверный токен или нет доступа к Яндекс.Музыке' });
  }
});

router.get('/status', (req, res) => {
  res.json({
    connected: !!yandexTokens.accessToken,
    userId: yandexTokens.userId,
    username: yandexTokens.username,
  });
});

router.post('/disconnect', (req, res) => {
  yandexTokens.accessToken = null;
  yandexTokens.userId = null;
  yandexTokens.username = null;
  res.json({ disconnected: true });
});

router.get('/playlists', async (req, res) => {
  if (!yandexTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const headers = { Authorization: `OAuth ${yandexTokens.accessToken}` };

  try {
    const [playlistsRes, likesRes] = await Promise.all([
      axios.get(`${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/playlists/list`, { headers }),
      axios.get(`${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/likes/tracks`, { headers }).catch(() => null),
    ]);

    const playlists = playlistsRes.data.result.map((p) => ({
      id: `${p.uid}:${p.kind}`,
      kind: p.kind,
      name: p.title,
      trackCount: p.trackCount,
      image: p.cover?.uri ? `https://${p.cover.uri.replace('%%', '200x200')}` : null,
      owner: yandexTokens.username,
    }));

    if (likesRes?.data?.result?.library) {
      const likesCount = likesRes.data.result.library.tracks?.length || 0;
      playlists.unshift({
        id: `${yandexTokens.userId}:likes`,
        kind: 'likes',
        name: 'Мне нравится ❤️',
        trackCount: likesCount,
        image: null,
        owner: yandexTokens.username,
      });
    }

    res.json(playlists);
  } catch (err) {
    console.error('Yandex playlists error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch playlists' });
  }
});

router.get('/tracks/:playlistKind', async (req, res) => {
  if (!yandexTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const headers = { Authorization: `OAuth ${yandexTokens.accessToken}` };
  const { playlistKind } = req.params;

  try {
    if (playlistKind === 'likes') {
      const likesRes = await axios.get(
        `${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/likes/tracks`,
        { headers }
      );

      const likedEntries = likesRes.data.result.library.tracks || [];
      const trackIds = likedEntries.map((e) => e.id);

      const allTracks = [];
      for (let i = 0; i < trackIds.length; i += 100) {
        const chunk = trackIds.slice(i, i + 100);
        const infoRes = await axios.post(
          `${YANDEX_MUSIC_API}/tracks`,
          new URLSearchParams({ 'track-ids': chunk.join(',') }),
          { headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' } }
        );
        allTracks.push(
          ...infoRes.data.result.map((t) => ({
            id: t.id,
            name: t.title,
            artist: t.artists?.map((a) => a.name).join(', ') || 'Unknown',
            album: t.albums?.[0]?.title || 'Unknown',
          }))
        );
      }

      return res.json(allTracks);
    }

    const response = await axios.get(
      `${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/playlists/${playlistKind}`,
      { headers }
    );

    const tracks = (response.data.result.tracks || []).map((item) => {
      const t = item.track;
      return {
        id: t.id,
        name: t.title,
        artist: t.artists?.map((a) => a.name).join(', ') || 'Unknown',
        album: t.albums?.[0]?.title || 'Unknown',
      };
    });

    res.json(tracks);
  } catch (err) {
    console.error('Yandex tracks error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch tracks' });
  }
});

router.post('/create-playlist', async (req, res) => {
  if (!yandexTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { name } = req.body;

  try {
    const response = await axios.post(
      `${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/playlists/create`,
      new URLSearchParams({ title: name, visibility: 'private' }),
      {
        headers: {
          Authorization: `OAuth ${yandexTokens.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    res.json({ kind: response.data.result.kind, name: response.data.result.title });
  } catch (err) {
    console.error('Yandex create playlist error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to create playlist' });
  }
});

router.post('/add-tracks', async (req, res) => {
  if (!yandexTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { playlistKind, tracks } = req.body;

  try {
    const playlistRes = await axios.get(
      `${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/playlists/${playlistKind}`,
      { headers: { Authorization: `OAuth ${yandexTokens.accessToken}` } }
    );
    const revision = playlistRes.data.result.revision;

    const diff = JSON.stringify([
      {
        op: 'insert',
        at: 0,
        tracks: tracks.map((t) => ({ id: t.id, albumId: t.albumId })),
      },
    ]);

    await axios.post(
      `${YANDEX_MUSIC_API}/users/${yandexTokens.userId}/playlists/${playlistKind}/change-relative`,
      new URLSearchParams({ diff, revision: String(revision) }),
      {
        headers: {
          Authorization: `OAuth ${yandexTokens.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    res.json({ added: tracks.length });
  } catch (err) {
    console.error('Yandex add tracks error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to add tracks' });
  }
});

router.get('/search', async (req, res) => {
  if (!yandexTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { q } = req.query;

  try {
    const response = await axios.get(`${YANDEX_MUSIC_API}/search`, {
      params: { text: q, type: 'track', page: 0, nococrrect: false },
      headers: { Authorization: `OAuth ${yandexTokens.accessToken}` },
    });

    const tracks = (response.data.result.tracks?.results || []).slice(0, 5).map((t) => ({
      id: t.id,
      name: t.title,
      artist: t.artists?.map((a) => a.name).join(', ') || 'Unknown',
      album: t.albums?.[0]?.title || 'Unknown',
      albumId: t.albums?.[0]?.id || null,
    }));

    res.json(tracks);
  } catch (err) {
    res.status(500).json({ error: 'Search failed' });
  }
});

export { router as yandexRouter };
