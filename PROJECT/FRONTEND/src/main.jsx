import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import "./styles.css";
import { initializeSession } from "./services/session.js";

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<p role="status">Đang mở cửa hàng…</p>);
initializeSession().then(() => root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
));
