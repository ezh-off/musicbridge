export default function DirectionSelector({ onSelect, loading }) {
  return (
    <div className="direction-container">
      <button
        className="direction-card"
        onClick={() => onSelect('spotify')}
        disabled={loading}
      >
        <div className="direction-from">
          <div className="direction-service spotify-bg">
            <span>Spotify</span>
          </div>
        </div>
        <div className="direction-arrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </div>
        <div className="direction-to">
          <div className="direction-service yandex-bg">
            <span>Яндекс.Музыка</span>
          </div>
        </div>
      </button>

      <button
        className="direction-card"
        onClick={() => onSelect('yandex')}
        disabled={loading}
      >
        <div className="direction-from">
          <div className="direction-service yandex-bg">
            <span>Яндекс.Музыка</span>
          </div>
        </div>
        <div className="direction-arrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </div>
        <div className="direction-to">
          <div className="direction-service spotify-bg">
            <span>Spotify</span>
          </div>
        </div>
      </button>

      {loading && (
        <div className="loading-overlay">
          <div className="spinner" />
          <span>Загрузка плейлистов...</span>
        </div>
      )}
    </div>
  );
}
