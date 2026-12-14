export function App() {
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span>Make it groove MF</span>
          <span className="version" title={`Commit ${__COMMIT__}`}>
            v{__APP_VERSION__} · {__BUILD_DATE__}
          </span>
        </div>
      </header>
      <p>Interface en construction.</p>
    </div>
  );
}
