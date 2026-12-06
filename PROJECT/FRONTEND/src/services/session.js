import { apiBaseUrl, isApiConfigured, tryRefreshAccessToken } from "./http.js";

// Persist only the identity marker. Access tokens stay in tab-scoped storage.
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

function connectSessionChannel() {
  if (typeof BroadcastChannel === "undefined") return null;
  const channel = new BroadcastChannel("nova-active-session");
  channel.addEventListener("message", ({ data }) => {
    const token = sessionStorage.getItem("nova-access-token");
    if (data?.type === "request" && token && data.identity === tabIdentity() &&
        data.identity === localStorage.getItem(identityKey)) {
      channel.postMessage({ type: "response", id: data.id, token });
    }
  });
  return channel;
}

async function restoreFromOpenTab(channel, identity) {
  if (!channel || !identity) return false;
  const id = crypto.randomUUID();
  const token = await new Promise(resolve => {
    function finish(value) {
      clearTimeout(timer);
      channel.removeEventListener("message", receive);
      resolve(value);
    }
    function receive({ data }) {
      if (data?.type === "response" && data.id === id && typeof data.token === "string") finish(data.token);
    }
    const timer = setTimeout(() => finish(null), 800);
    channel.addEventListener("message", receive);
    channel.postMessage({ type: "request", id, identity });
  });
  if (!token) return false;
  try {
    const response = await fetch(`${apiBaseUrl}/v1/users/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const { data: user } = await response.json();
    const role = user.role.toLowerCase();
    if (JSON.stringify([user.email, role]) !== identity || localStorage.getItem(identityKey) !== identity) return false;
    sessionStorage.setItem("nova-auth-user", user.email);
    sessionStorage.setItem("nova-role", role);
    sessionStorage.setItem("nova-access-token", token);
    return true;
  } catch {
    return false;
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

  const channel = isApiConfigured() ? connectSessionChannel() : null;
  if (shared && shared !== tabIdentity()) clearTab();
  if (shared === signedOut) return;
  if (isApiConfigured()) {
    if (!sessionStorage.getItem("nova-access-token") && !(await restoreFromOpenTab(channel, shared))) {
      await tryRefreshAccessToken();
    }
  } else if (shared) {
    const [email, role] = JSON.parse(shared);
    if (email && role) {
      sessionStorage.setItem("nova-auth-user", email);
      sessionStorage.setItem("nova-role", role);
    }
  }
  if (sessionStorage.getItem("nova-auth-user")) localStorage.setItem(identityKey, tabIdentity());
}
