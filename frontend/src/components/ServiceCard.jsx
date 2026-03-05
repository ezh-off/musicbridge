import { useState } from 'react';

const SERVICES = {
  spotify: {
    name: 'Spotify',
    color: '#1DB954',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="24" fill="#1DB954" />
        <path
          d="M34.4 21.8C28.8 18.6 19.2 18.2 14.4 19.6C13.6 19.8 12.6 19.4 12.4 18.4C12.2 17.6 12.6 16.6 13.6 16.4C19.2 14.8 29.6 15.2 36 18.8C36.8 19.2 37 20.2 36.6 21C36.2 21.6 35.2 21.8 34.4 21.8ZM34 26.6C33.6 27.2 32.8 27.4 32.2 27C27.4 24.2 20.2 23.4 15 25C14.4 25.2 13.6 24.8 13.4 24.2C13.2 23.6 13.6 22.8 14.2 22.6C20.2 20.8 28.2 21.6 33.6 24.8C34 25.2 34.2 26 34 26.6ZM32 31.2C31.6 31.6 31 31.8 30.6 31.4C26.4 28.8 21.2 28.2 15.2 29.6C14.6 29.8 14.2 29.4 14 28.8C13.8 28.2 14.2 27.8 14.8 27.6C21.2 26.2 27.2 26.8 31.8 29.6C32.2 29.8 32.4 30.6 32 31.2Z"
          fill="white"
        />
      </svg>
    ),
  },
  yandex: {
    name: 'Яндекс.Музыка',
    color: '#FFCC00',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="24" fill="#FFCC00" />
        <path
          d="M27 12H24.5C20.36 12 17 15.36 17 19.5C17 22.2 18.48 24.56 20.68 25.78L16 36H19.5L23.4 27.12V36H26.4V15H27.4L27 12ZM23.4 24.2C21.2 24.2 19.4 22.1 19.4 19.6C19.4 17.1 21.1 15 23.4 15V24.2Z"
          fill="white"
        />
      </svg>
    ),
  },
};

export default function ServiceCard({
  service,
  connected,
  userId,
  onConnect,
  onDisconnect,
  onTokenSubmit,
  onGetTokenUrl,
}) {
  const info = SERVICES[service];
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [tokenError, setTokenError] = useState(null);

  const isYandex = service === 'yandex';

  const handleTokenSubmit = async () => {
    if (!token.trim()) return;
    setLoading(true);
    setTokenError(null);
    try {
      await onTokenSubmit(token.trim());
      setToken('');
      setShowTokenInput(false);
    } catch (err) {
      setTokenError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGetToken = async () => {
    const url = await onGetTokenUrl();
    window.open(url, '_blank');
    setShowTokenInput(true);
  };

  return (
    <div className={`service-card ${connected ? 'connected' : ''}`} style={{ '--accent': info.color }}>
      <div className="service-icon">{info.icon}</div>
      <h3 className="service-name">{info.name}</h3>
      {connected ? (
        <>
          <div className="service-status">
            <span className="status-dot" />
            <span>Подключено</span>
          </div>
          <p className="service-user">{userId}</p>
          <button className="btn btn-outline" onClick={onDisconnect}>
            Отключить
          </button>
        </>
      ) : isYandex ? (
        <>
          <div className="service-status disconnected">
            <span className="status-dot" />
            <span>Не подключено</span>
          </div>
          {!showTokenInput ? (
            <div className="yandex-auth-flow">
              <button className="btn btn-accent" onClick={handleGetToken} style={{ background: info.color, color: '#000' }}>
                Получить токен
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setShowTokenInput(true)}
                style={{ marginTop: '0.5rem' }}
              >
                У меня уже есть токен
              </button>
            </div>
          ) : (
            <div className="token-input-area">
              <p className="token-hint">
                Авторизуйтесь в Яндексе в открывшемся окне, скопируйте токен из адресной строки и вставьте сюда:
              </p>
              <div className="token-field">
                <input
                  type="text"
                  placeholder="Вставьте токен сюда..."
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleTokenSubmit()}
                />
              </div>
              {tokenError && <p className="token-error">{tokenError}</p>}
              <div className="token-actions">
                <button
                  className="btn btn-accent"
                  onClick={handleTokenSubmit}
                  disabled={!token.trim() || loading}
                  style={{ background: info.color, color: '#000' }}
                >
                  {loading ? 'Проверка...' : 'Подключить'}
                </button>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => { setShowTokenInput(false); setTokenError(null); }}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="service-status disconnected">
            <span className="status-dot" />
            <span>Не подключено</span>
          </div>
          <button className="btn btn-accent" onClick={onConnect} style={{ background: info.color }}>
            Войти в {info.name}
          </button>
        </>
      )}
    </div>
  );
}
