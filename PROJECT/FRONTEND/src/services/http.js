export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "");

localStorage.removeItem("nova-access-token");

let refreshInFlight = null;

export function isApiConfigured() {
  return Boolean(apiBaseUrl);
}

export async function tryRefreshAccessToken() {
  if (!apiBaseUrl) return null;
  if (refreshInFlight) return refreshInFlight;

  const renew = async () => {
    try {
      const sessionAtStart = localStorage.getItem("nova-session-identity");
      const res = await fetchWithTimeout(`${apiBaseUrl}/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      }, 90_000);
      if (!res.ok) return null;
      const body = await res.json();
      const newToken = body?.data?.accessToken || body?.data?.token;
      if (body?.success === true && newToken && body.data.user?.email &&
          sessionAtStart === localStorage.getItem("nova-session-identity")) {
        sessionStorage.setItem("nova-auth-user", body.data.user.email);
        sessionStorage.setItem("nova-role", body.data.user.role.toLowerCase());
        sessionStorage.setItem("nova-access-token", newToken);
        return newToken;
      }
      return null;
    } catch {
      return null;
    }
  };
  refreshInFlight = (navigator.locks ? navigator.locks.request("nova-session-refresh", renew) : renew())
    .finally(() => { refreshInFlight = null; });

  return refreshInFlight;
}

function clearStaleSession() {
  sessionStorage.removeItem("nova-access-token");
  sessionStorage.removeItem("nova-role");
  sessionStorage.removeItem("nova-auth-user");
  window.dispatchEvent(new Event("nova-auth-changed"));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort(externalSignal.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(new Error("TIMEOUT")), timeoutMs) : null;
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

export async function request(path, options = {}, _retried = false) {
  if (!apiBaseUrl) return null;

  let response;
  // Render's free API may need 50+ seconds to wake from an idle state. Give
  // authentication flows enough time to complete instead of aborting POSTs
  // after the generic 20-second request limit.
  const requestTimeoutMs = options.timeoutMs ?? (path.startsWith("/v1/auth/") ? 90_000 : 20_000);
  try {
    const accessToken = sessionStorage.getItem("nova-access-token");
    response = await fetchWithTimeout(
      `${apiBaseUrl}${path}`,
      {
        ...options,
        credentials: "include",
        headers: {
          Accept: "application/json",
          ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...options.headers,
        },
      },
      requestTimeoutMs,
    );
  } catch (error) {
    if (error?.name === "AbortError" && options.signal?.aborted) throw error;
    if (error?.name === "AbortError" || error?.message === "TIMEOUT") {
      throw new Error("Máy chủ phản hồi quá lâu (timeout). Vui lòng thử lại.");
    }
    console.error(`Không thể kết nối API: ${path}`, error);
    throw new Error("Không thể kết nối máy chủ. Hãy kiểm tra API backend đang chạy.");
  }

  // Single-flight 401 silent token refresh (skip for auth endpoints themselves)
  const isAuthRoute = /\/auth\/(login|register|refresh|forgot-password|reset-password|google)/i.test(path);
  if (response.status === 401 && !_retried && !isAuthRoute && sessionStorage.getItem("nova-access-token")) {
    const renewed = await tryRefreshAccessToken();
    if (renewed) {
      return request(path, options, true);
    }
    clearStaleSession();
  }

  let body;
  try {
    body = await response.json();
  } catch (error) {
    console.error(`API trả về JSON không hợp lệ: ${path}`, error);
    throw new Error("Máy chủ trả về dữ liệu không hợp lệ.");
  }

  if (!response.ok || body?.success !== true) {
    const err = new Error(body?.message || `Yêu cầu thất bại (${response.status}).`);
    err.status = response.status;
    err.data = body?.data ?? null;
    throw err;
  }
  return body.data;
}
