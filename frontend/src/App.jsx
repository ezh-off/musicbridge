import { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import ServiceCard from './components/ServiceCard';
import DirectionSelector from './components/DirectionSelector';
import PlaylistSelector from './components/PlaylistSelector';
import TransferProgress from './components/TransferProgress';
import {
  getSpotifyStatus,
  getYandexStatus,
  getSpotifyAuthUrl,
  getYandexTokenUrl,
  connectYandex,
  disconnectSpotify,
  disconnectYandex,
  getPlaylists,
  startTransferStream,
  clearSpotifyLiked,
} from './api';
import './App.css';

const STEPS = {
  CONNECT: 0,
  DIRECTION: 1,
  PLAYLISTS: 2,
  TRANSFER: 3,
  RESULTS: 4,
};

export default function App() {
  const [spotify, setSpotify] = useState({ connected: false, userId: null });
  const [yandex, setYandex] = useState({ connected: false, userId: null, username: null });
  const [step, setStep] = useState(STEPS.CONNECT);
  const [source, setSource] = useState(null);
  const [playlists, setPlaylists] = useState([]);
  const [selectedPlaylists, setSelectedPlaylists] = useState([]);
  const [transferring, setTransferring] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [transferMode, setTransferMode] = useState('skip_dupes');
  const [clearing, setClearing] = useState(null);
  const [progress, setProgress] = useState({
    playlistName: '',
    current: 0,
    total: 0,
    transferred: 0,
    skipped: 0,
    log: [],
  });

  const checkStatuses = useCallback(async () => {
    try {
      const [sp, ya] = await Promise.all([getSpotifyStatus(), getYandexStatus()]);
      setSpotify(sp);
      setYandex(ya);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    checkStatuses();
    const params = new URLSearchParams(window.location.search);
    if (params.has('spotify') || params.has('yandex')) {
      window.history.replaceState({}, '', '/');
      checkStatuses();
    }
    if (params.has('error')) {
      setError(params.get('error'));
      window.history.replaceState({}, '', '/');
    }
  }, [checkStatuses]);

  useEffect(() => {
    if (spotify.connected && yandex.connected && step === STEPS.CONNECT) {
      setStep(STEPS.DIRECTION);
    }
  }, [spotify.connected, yandex.connected, step]);

  const handleConnect = async (service) => {
    if (service === 'spotify') {
      const url = await getSpotifyAuthUrl();
      window.location.href = url;
    }
  };

  const handleYandexToken = async (token) => {
    const result = await connectYandex(token);
    setYandex({ connected: true, userId: result.userId, username: result.username });
  };

  const handleDisconnect = async (service) => {
    if (service === 'spotify') {
      await disconnectSpotify();
      setSpotify({ connected: false, userId: null });
    } else {
      await disconnectYandex();
      setYandex({ connected: false, userId: null, username: null });
    }
    setStep(STEPS.CONNECT);
    setSource(null);
    setPlaylists([]);
    setSelectedPlaylists([]);
    setResults(null);
  };

  const handleDirectionSelect = async (src) => {
    setSource(src);
    setLoadingPlaylists(true);
    setError(null);
    try {
      const data = await getPlaylists(src);
      setPlaylists(data);
      setStep(STEPS.PLAYLISTS);
    } catch (err) {
      setError('Не удалось загрузить плейлисты: ' + err.message);
    } finally {
      setLoadingPlaylists(false);
    }
  };

  const handleTransfer = () => {
    setTransferring(true);
    setError(null);
    setStep(STEPS.TRANSFER);
    setProgress({ playlistName: '', current: 0, total: 0, transferred: 0, skipped: 0, log: [] });

    const ids = selectedPlaylists.map((p) => (source === 'yandex' ? String(p.kind) : p.id));

    startTransferStream(source, ids, transferMode, {
      onProgress: (data) => {
        setProgress((prev) => {
          const newLog = [...prev.log];

          if (data.type === 'track') {
            newLog.push({ status: data.status, name: data.trackName, artist: data.trackArtist });
            return {
              ...prev,
              playlistName: data.playlistName,
              current: data.current,
              total: data.total,
              transferred: data.transferred,
              skipped: data.status === 'skip' ? prev.skipped + 1 : prev.skipped,
              log: newLog,
            };
          }

          if (data.type === 'playlist_start') {
            newLog.push({ status: 'info', message: `Начинаем: "${data.playlistName}" (${data.totalTracks} треков)` });
            return { ...prev, playlistName: data.playlistName, total: data.totalTracks, current: 0, transferred: 0, skipped: 0, log: newLog };
          }

          if (data.type === 'info') {
            newLog.push({ status: 'info', message: data.message });
            return { ...prev, log: newLog };
          }

          if (data.type === 'playlist_done') {
            newLog.push({ status: 'info', message: `Готово: ${data.transferred}/${data.totalTracks} перенесено, ${data.skippedDupes} дублей пропущено` });
            return { ...prev, log: newLog };
          }

          return prev;
        });
      },
      onDone: (data) => {
        setResults(data);
        setStep(STEPS.RESULTS);
        setTransferring(false);
      },
      onError: (data) => {
        setError('Ошибка переноса: ' + (data.error || 'Unknown'));
        setStep(STEPS.PLAYLISTS);
        setTransferring(false);
      },
    });
  };

  const handleClearLiked = () => {
    if (!window.confirm('Вы уверены? Все треки из «Любимых» в Spotify будут удалены!')) return;
    setClearing({ removed: 0, total: 0 });
    clearSpotifyLiked({
      onProgress: (data) => setClearing({ removed: data.removed, total: data.total }),
      onDone: (data) => {
        setClearing(null);
        alert(`Готово! Удалено ${data.removed} треков из «Любимых».`);
      },
      onError: (data) => {
        setClearing(null);
        setError('Ошибка очистки: ' + (data.error || 'Unknown'));
      },
    });
  };

  const handleReset = () => {
    setStep(STEPS.DIRECTION);
    setSource(null);
    setPlaylists([]);
    setSelectedPlaylists([]);
    setResults(null);
    setError(null);
  };

  const destination = source === 'spotify' ? 'yandex' : 'spotify';

  return (
    <div className="app">
      <div className="bg-glow bg-glow-1" />
      <div className="bg-glow bg-glow-2" />
      <Header />

      <main className="main">
        {error && (
          <div className="error-banner">
            <span>{error}</span>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className="steps-indicator">
          {['Подключение', 'Направление', 'Плейлисты', 'Перенос'].map((label, i) => (
            <div key={i} className={`step-dot ${step >= i ? 'active' : ''} ${step === i ? 'current' : ''}`}>
              <div className="dot">{step > i ? '✓' : i + 1}</div>
              <span>{label}</span>
            </div>
          ))}
        </div>

        {step === STEPS.CONNECT && (
          <section className="section fade-in">
            <h2 className="section-title">Подключите сервисы</h2>
            <p className="section-subtitle">
              Войдите в оба сервиса, чтобы начать перенос музыки
            </p>
            <div className="services-grid">
              <ServiceCard
                service="spotify"
                connected={spotify.connected}
                userId={spotify.userId}
                onConnect={() => handleConnect('spotify')}
                onDisconnect={() => handleDisconnect('spotify')}
              />
              <ServiceCard
                service="yandex"
                connected={yandex.connected}
                userId={yandex.username || yandex.userId}
                onDisconnect={() => handleDisconnect('yandex')}
                onTokenSubmit={handleYandexToken}
                onGetTokenUrl={getYandexTokenUrl}
              />
            </div>

            {spotify.connected && (
              <div className="clear-liked-section">
                {clearing ? (
                  <div className="clear-progress">
                    <div className="clear-bar-bg">
                      <div
                        className="clear-bar-fill"
                        style={{ width: clearing.total ? `${(clearing.removed / clearing.total) * 100}%` : '0%' }}
                      />
                    </div>
                    <span>Удаление: {clearing.removed} / {clearing.total}</span>
                  </div>
                ) : (
                  <button className="btn btn-danger-outline" onClick={handleClearLiked}>
                    Очистить «Любимые треки» Spotify
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {step === STEPS.DIRECTION && (
          <section className="section fade-in">
            <h2 className="section-title">Выберите направление</h2>
            <p className="section-subtitle">Откуда и куда переносить музыку?</p>
            <DirectionSelector
              onSelect={handleDirectionSelect}
              loading={loadingPlaylists}
            />
          </section>
        )}

        {step === STEPS.PLAYLISTS && (
          <section className="section fade-in">
            <h2 className="section-title">Выберите плейлисты</h2>
            <p className="section-subtitle">
              Из <strong className={`text-${source}`}>{source === 'spotify' ? 'Spotify' : 'Яндекс.Музыка'}</strong>
              {' → '}
              <strong className={`text-${destination}`}>{destination === 'spotify' ? 'Spotify' : 'Яндекс.Музыка'}</strong>
            </p>
            <PlaylistSelector
              playlists={playlists}
              selected={selectedPlaylists}
              onSelectionChange={setSelectedPlaylists}
              onTransfer={handleTransfer}
              onBack={() => setStep(STEPS.DIRECTION)}
              mode={transferMode}
              onModeChange={setTransferMode}
              showLikedOption={destination === 'spotify'}
            />
          </section>
        )}

        {step === STEPS.TRANSFER && (
          <section className="section fade-in">
            <TransferProgress
              source={source}
              destination={destination}
              progress={progress}
            />
          </section>
        )}

        {step === STEPS.RESULTS && results && (
          <section className="section fade-in">
            <h2 className="section-title">Перенос завершён!</h2>
            <div className="results-list">
              {results.map((r, i) => (
                <div key={i} className="result-card">
                  <div className="result-header">
                    <h3>{r.playlistName}</h3>
                    <span className="result-badge">
                      {r.transferred}/{r.totalTracks}
                      {r.skippedDupes > 0 && ` (${r.skippedDupes} дублей)`}
                    </span>
                  </div>
                  <div className="result-bar-container">
                    <div
                      className="result-bar"
                      style={{ width: `${r.totalTracks ? (r.transferred / r.totalTracks) * 100 : 0}%` }}
                    />
                  </div>
                  {r.notFound.length > 0 && (
                    <details className="not-found-details">
                      <summary>Не найдено треков: {r.notFound.length}</summary>
                      <ul>
                        {r.notFound.map((t, j) => (
                          <li key={j}>{t.artist} — {t.name}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ))}
            </div>
            <button className="btn btn-primary" onClick={handleReset}>
              Перенести ещё
            </button>
          </section>
        )}
      </main>

      <footer className="footer">
        <p>MusicBridge — перенос музыки между Spotify и Яндекс.Музыкой</p>
      </footer>
    </div>
  );
}
