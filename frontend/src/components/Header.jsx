export default function Header() {
  return (
    <header className="header">
      <div className="header-content">
        <div className="logo">
          <div className="logo-icon">
            <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect rx="10" width="40" height="40" fill="url(#logo-gradient)" />
              <path
                d="M12 20C12 15.58 15.58 12 20 12C24.42 12 28 15.58 28 20C28 24.42 24.42 28 20 28"
                stroke="white"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M20 16V22L24 24"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <defs>
                <linearGradient id="logo-gradient" x1="0" y1="0" x2="40" y2="40">
                  <stop stopColor="#1DB954" />
                  <stop offset="1" stopColor="#FFCC00" />
                </linearGradient>
              </defs>
            </svg>
          </div>
          <span className="logo-text">MusicBridge</span>
        </div>
        <nav className="nav-links">
          <a
            href="https://developer.spotify.com/dashboard"
            target="_blank"
            rel="noreferrer"
          >
            Spotify Dev
          </a>
          <a
            href="https://oauth.yandex.ru/client/new"
            target="_blank"
            rel="noreferrer"
          >
            Yandex Dev
          </a>
        </nav>
      </div>
    </header>
  );
}
