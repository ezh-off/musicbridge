import { Router } from 'express';
import axios from 'axios';

const router = Router();

export const spotifyTokens = {
  accessToken: null,
  refreshToken: null,
  userId: null,
};

export async function refreshSpotifyToken() {
  if (!spotifyTokens.refreshToken) return false;
  try {
    const res = await axios.post(
      'https://accounts.spotify.com/api/token',
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: spotifyTokens.refreshToken,
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
          ).toString('base64')}`,
        },
      }
    );
    spotifyTokens.accessToken = res.data.access_token;
    if (res.data.refresh_token) spotifyTokens.refreshToken = res.data.refresh_token;
    return true;
  } catch (err) {
    console.error('Token refresh failed:', err.response?.data || err.message);
    return false;
  }
}

const SCOPES = [
  'user-read-private',
  'user-read-email',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-library-read',
  'user-library-modify',
].join(' ');

router.get('/auth', (req, res) => {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.SPOTIFY_CLIENT_ID,
    scope: SCOPES,
    redirect_uri: process.env.SPOTIFY_REDIRECT_URI,
    show_dialog: 'true',
  });
  res.json({ url: `https://accounts.spotify.com/authorize?${params}` });
});

router.get('/callback', async (req, res) => {
  const { code, error } = req.query;
  if (error) return res.redirect(`http://localhost:5173/?error=${error}`);

  try {
    const tokenRes = await axios.post(
      'https://accounts.spotify.com/api/token',
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: process.env.SPOTIFY_REDIRECT_URI,
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
          ).toString('base64')}`,
        },
      }
    );

    spotifyTokens.accessToken = tokenRes.data.access_token;
    spotifyTokens.refreshToken = tokenRes.data.refresh_token;

    const profileRes = await axios.get('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` },
    });
    spotifyTokens.userId = profileRes.data.id;

    res.redirect('http://localhost:5173/?spotify=connected');
  } catch (err) {
    console.error('Spotify callback error:', err.response?.data || err.message);
    res.redirect('http://localhost:5173/?error=spotify_auth_failed');
  }
});

router.get('/status', (req, res) => {
  res.json({
    connected: !!spotifyTokens.accessToken,
    userId: spotifyTokens.userId,
  });
});

router.post('/disconnect', (req, res) => {
  spotifyTokens.accessToken = null;
  spotifyTokens.refreshToken = null;
  spotifyTokens.userId = null;
  res.json({ disconnected: true });
});

router.post('/clear-liked', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    await refreshSpotifyToken();

    const headers = () => ({
      Authorization: `Bearer ${spotifyTokens.accessToken}`,
      'Content-Type': 'application/json',
    });

    const apiCall = async (method, url, data) => {
      const config = { method, url, headers: headers() };
      if (data) config.data = data;
      try {
        return await axios(config);
      } catch (err) {
        if (err.response?.status === 401 || err.response?.status === 403) {
          const refreshed = await refreshSpotifyToken();
          if (refreshed) {
            config.headers = headers();
            return await axios(config);
          }
        }
        throw err;
      }
    };

    const firstPage = await apiCall('get', 'https://api.spotify.com/v1/me/tracks?limit=1');
    const total = firstPage.data.total;
    send({ type: 'start', total });

    let removed = 0;
    while (true) {
      const page = await apiCall('get', 'https://api.spotify.com/v1/me/tracks?limit=40');
      const ids = page.data.items.map((i) => i.track.id);
      if (ids.length === 0) break;

      const uris = ids.map((id) => `spotify:track:${id}`).join(',');
      const delRes = await fetch(`https://api.spotify.com/v1/me/library?uris=${encodeURIComponent(uris)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` },
      });
      if (!delRes.ok) {
        const errBody = await delRes.text();
        throw new Error(`DELETE /me/library [${delRes.status}]: ${errBody}`);
      }

      removed += ids.length;
      send({ type: 'progress', removed, total });
    }

    send({ type: 'done', removed });
    res.end();
  } catch (err) {
    const detail = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    console.error('Clear liked error:', detail);
    send({ type: 'error', error: `Spotify API [${err.response?.status}]: ${detail}` });
    res.end();
  }
});

router.get('/playlists', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });

  try {
    const allPlaylists = [];
    let url = 'https://api.spotify.com/v1/me/playlists?limit=50';

    while (url) {
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` },
      });
      allPlaylists.push(
        ...response.data.items.map((p) => ({
          id: p.id,
          name: p.name,
          trackCount: (p.items || p.tracks)?.total || 0,
          image: p.images?.[0]?.url || null,
          owner: p.owner.display_name,
        }))
      );
      url = response.data.next;
    }

    res.json(allPlaylists);
  } catch (err) {
    console.error('Spotify playlists error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch playlists' });
  }
});

router.get('/tracks/:playlistId', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });

  try {
    const allTracks = [];
    let url = `https://api.spotify.com/v1/playlists/${req.params.playlistId}/items?limit=100`;

    while (url) {
      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` },
      });
      allTracks.push(
        ...response.data.items
          .filter((item) => item.item || item.track)
          .map((item) => {
            const t = item.item || item.track;
            return {
              id: t.id,
              name: t.name,
              artist: t.artists.map((a) => a.name).join(', '),
              album: t.album?.name || '',
              uri: t.uri,
            };
          })
      );
      url = response.data.next;
    }

    res.json(allTracks);
  } catch (err) {
    console.error('Spotify tracks error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to fetch tracks' });
  }
});

router.post('/create-playlist', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { name, description } = req.body;

  try {
    const response = await axios.post(
      'https://api.spotify.com/v1/me/playlists',
      { name, description: description || 'Transferred via MusicBridge', public: false },
      { headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` } }
    );
    res.json({ id: response.data.id, name: response.data.name });
  } catch (err) {
    console.error('Spotify create playlist error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to create playlist' });
  }
});

router.post('/add-tracks', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { playlistId, uris } = req.body;

  try {
    const chunks = [];
    for (let i = 0; i < uris.length; i += 100) {
      chunks.push(uris.slice(i, i + 100));
    }

    for (const chunk of chunks) {
      await axios.post(
        `https://api.spotify.com/v1/playlists/${playlistId}/items`,
        { uris: chunk },
        { headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` } }
      );
    }

    res.json({ added: uris.length });
  } catch (err) {
    console.error('Spotify add tracks error:', err.response?.data || err.message);
    res.status(500).json({ error: 'Failed to add tracks' });
  }
});

router.get('/search', async (req, res) => {
  if (!spotifyTokens.accessToken) return res.status(401).json({ error: 'Not connected' });
  const { q } = req.query;

  try {
    const response = await axios.get('https://api.spotify.com/v1/search', {
      params: { q, type: 'track', limit: 10 },
      headers: { Authorization: `Bearer ${spotifyTokens.accessToken}` },
    });
    const tracks = response.data.tracks.items.map((t) => ({
      id: t.id,
      name: t.name,
      artist: t.artists.map((a) => a.name).join(', '),
      album: t.album.name,
      uri: t.uri,
    }));
    res.json(tracks);
  } catch (err) {
    res.status(500).json({ error: 'Search failed' });
  }
});

export { router as spotifyRouter };
