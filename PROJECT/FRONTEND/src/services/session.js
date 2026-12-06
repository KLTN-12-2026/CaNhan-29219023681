import { isApiConfigured, tryRefreshAccessToken } from "./http.js";

// Share identity changes. Each tab obtains its own access token from the HttpOnly cookie.
const identityKey = "nova-session-identity";
const tabIdentity = () => JSON.stringify([
  sessionStorage.getItem("nova-auth-user"),
  sessionStorage.getItem("nova-role"),
]);

function clearTab() {
  for (const key of ["nova-access-token", "nova-auth-user", "nova-role", "nova-auth-role"]) {
    sessionStorage.removeItem(key);
  }
}

export async function initializeSession() {
  const signedOut = JSON.stringify([null, null]);
  const shared = localStorage.getItem(identityKey);
  window.addEventListener("storage", event => {
    if ((event.key === identityKey || event.key === null) &&
        localStorage.getItem(identityKey) !== tabIdentity()) {
      clearTab();
      window.location.reload();
    }
  });
  window.addEventListener("nova-auth-changed", () => {
    localStorage.setItem(identityKey, tabIdentity());
  });

  if (shared && shared !== tabIdentity()) clearTab();
  if (shared === signedOut) return;
  if (isApiConfigured()) {
    if (!sessionStorage.getItem("nova-access-token")) await tryRefreshAccessToken();
  } else if (shared) {
    const [email, role] = JSON.parse(shared);
    if (email && role) {
      sessionStorage.setItem("nova-auth-user", email);
      sessionStorage.setItem("nova-role", role);
    }
  }
  if (sessionStorage.getItem("nova-auth-user")) localStorage.setItem(identityKey, tabIdentity());
}
