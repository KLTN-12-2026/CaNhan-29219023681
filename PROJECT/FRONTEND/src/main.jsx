import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import "./styles.css";
import { initializeSession } from "./services/session.js";

// A page left open across a deployment may still reference removed route chunks.
window.addEventListener("vite:preloadError", () => {
  const key = "nova-last-module-reload";
  const lastReload = Number(sessionStorage.getItem(key));
  if (navigator.onLine && Date.now() - lastReload > 60_000) {
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<p role="status">Đang mở cửa hàng…</p>);
initializeSession().then(() => root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
));
