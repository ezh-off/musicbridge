import { useRef, useEffect } from 'react';

export default function TransferProgress({ source, destination, progress }) {
  const sourceName = source === 'spotify' ? 'Spotify' : 'Яндекс.Музыка';
  const destName = destination === 'spotify' ? 'Spotify' : 'Яндекс.Музыка';
  const logRef = useRef(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [progress.log]);

  const pct = progress.total > 0
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  return (
    <div className="transfer-progress">
      <div className="transfer-animation">
        <div className={`transfer-node ${source}`}>
          <span>{sourceName}</span>
        </div>
        <div className="transfer-flow">
          <div className="flow-dot" />
          <div className="flow-dot" />
          <div className="flow-dot" />
        </div>
        <div className={`transfer-node ${destination}`}>
          <span>{destName}</span>
        </div>
      </div>

      {progress.playlistName && (
        <h3 className="progress-playlist-name">{progress.playlistName}</h3>
      )}

      <div className="progress-stats">
        <span className="stat-found">{progress.transferred} перенесено</span>
        <span className="stat-sep">/</span>
        <span className="stat-total">{progress.total} всего</span>
        {progress.skipped > 0 && (
          <span className="stat-skipped">{progress.skipped} дублей пропущено</span>
        )}
      </div>

      <div className="progress-bar-container">
        <div className="progress-bar" style={{ width: `${pct}%` }} />
        <span className="progress-pct">{pct}%</span>
      </div>

      <div className="transfer-log" ref={logRef}>
        {progress.log.map((entry, i) => (
          <div key={i} className={`log-entry log-${entry.status}`}>
            <span className="log-icon">
              {entry.status === 'found' && '✓'}
              {entry.status === 'not_found' && '✗'}
              {entry.status === 'skip' && '⊘'}
              {entry.status === 'info' && 'ℹ'}
            </span>
            <span className="log-text">
              {entry.status === 'info'
                ? entry.message
                : `${entry.artist} — ${entry.name}`}
            </span>
          </div>
        ))}
        {progress.current < progress.total && (
          <div className="log-entry log-loading">
            <span className="spinner-sm" />
            <span className="log-text">Ищем трек {progress.current + 1} из {progress.total}...</span>
          </div>
        )}
      </div>
    </div>
  );
}
