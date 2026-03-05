import { useState } from 'react';

export default function PlaylistSelector({
  playlists,
  selected,
  onSelectionChange,
  onTransfer,
  onBack,
  mode,
  onModeChange,
  showLikedOption,
}) {
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = playlists.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const isSelected = (playlist) => selected.some((s) => s.id === playlist.id);

  const togglePlaylist = (playlist) => {
    if (isSelected(playlist)) {
      onSelectionChange(selected.filter((s) => s.id !== playlist.id));
    } else {
      onSelectionChange([...selected, playlist]);
    }
  };

  const selectAll = () => onSelectionChange([...filtered]);
  const deselectAll = () => onSelectionChange([]);

  return (
    <div className="playlist-selector">
      <div className="playlist-toolbar">
        <div className="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            placeholder="Поиск плейлистов..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="playlist-actions-bar">
          <button className="btn btn-sm" onClick={selectAll}>Выбрать все</button>
          <button className="btn btn-sm" onClick={deselectAll}>Снять все</button>
          <span className="selection-count">
            Выбрано: {selected.length} из {playlists.length}
          </span>
        </div>
      </div>

      <div className="playlist-grid">
        {filtered.map((playlist) => (
          <div
            key={playlist.id}
            className={`playlist-item ${isSelected(playlist) ? 'selected' : ''}`}
            onClick={() => togglePlaylist(playlist)}
          >
            <div className="playlist-check">
              {isSelected(playlist) && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </div>
            <div className="playlist-cover">
              {playlist.image ? (
                <img src={playlist.image} alt={playlist.name} />
              ) : (
                <div className="playlist-cover-placeholder">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55C7.79 13 6 14.79 6 17s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
                  </svg>
                </div>
              )}
            </div>
            <div className="playlist-info">
              <span className="playlist-name">{playlist.name}</span>
              <span className="playlist-meta">{playlist.trackCount} треков</span>
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="empty-state">
          <p>Плейлисты не найдены</p>
        </div>
      )}

      <div className="playlist-footer">
        <button className="btn btn-outline" onClick={onBack}>Назад</button>

        <div className="transfer-mode-group">
          <div className="mode-toggle">
            <button
              className={`mode-btn ${mode === 'skip_dupes' ? 'active' : ''}`}
              onClick={() => onModeChange('skip_dupes')}
            >
              Дополнить
            </button>
            <button
              className={`mode-btn mode-overwrite ${mode === 'overwrite' ? 'active' : ''}`}
              onClick={() => onModeChange('overwrite')}
            >
              Перезаписать
            </button>
            {showLikedOption && (
              <button
                className={`mode-btn mode-liked ${mode === 'to_liked' ? 'active' : ''}`}
                onClick={() => onModeChange('to_liked')}
              >
                ♥ В Любимые
              </button>
            )}
          </div>
          <button
            className="btn btn-primary"
            disabled={selected.length === 0}
            onClick={onTransfer}
          >
            Перенести {selected.length > 0 ? `(${selected.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
