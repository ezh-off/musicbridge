import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { spotifyRouter, spotifyTokens, refreshSpotifyToken } from './routes/spotify.js';
import { yandexRouter, yandexTokens } from './routes/yandex.js';
import { transferTracks } from './services/transfer.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'], credentials: true }));
app.use(express.json());

app.use('/api/spotify', spotifyRouter);
app.use('/api/yandex', yandexRouter);

app.post('/api/transfer', async (req, res) => {
  const { source, playlistIds, mode } = req.body;

  if (!source || !playlistIds?.length) {
    return res.status(400).json({ error: 'source and playlistIds required' });
  }

  const destination = source === 'spotify' ? 'yandex' : 'spotify';
  const sourceToken = source === 'spotify' ? spotifyTokens.accessToken : yandexTokens.accessToken;
  const destToken = destination === 'spotify' ? spotifyTokens.accessToken : yandexTokens.accessToken;

  if (!sourceToken || !destToken) {
    return res.status(401).json({ error: 'Both services must be connected' });
  }

  if (spotifyTokens.refreshToken) {
    await refreshSpotifyToken();
  }

  const freshSourceToken = source === 'spotify' ? spotifyTokens.accessToken : sourceToken;
  const freshDestToken = destination === 'spotify' ? spotifyTokens.accessToken : destToken;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  transferTracks({
    source,
    destination,
    playlistIds,
    sourceToken: freshSourceToken,
    destToken: freshDestToken,
    yandexUserId: yandexTokens.userId,
    spotifyUserId: spotifyTokens.userId,
    mode: mode || 'skip_dupes',
    onProgress: (data) => send('progress', data),
  })
    .then((results) => {
      send('done', results);
      res.end();
    })
    .catch((err) => {
      console.error('Transfer error:', err);
      send('error', { error: err.message });
      res.end();
    });

  req.on('close', () => {
    res.end();
  });
});

const server = app.listen(PORT, () => {
  console.log(`MusicBridge backend running on http://localhost:${PORT}`);
});

process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
