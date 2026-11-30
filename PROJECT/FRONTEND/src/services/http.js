export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "");

localStorage.removeItem("nova-access-token");

export function isApiConfigured() {
  return Boolean(apiBaseUrl);
}

export async function request(path, options = {}) {
  if (!apiBaseUrl) return null;

  let response;
  try {
    const accessToken = sessionStorage.getItem("nova-access-token");
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    console.error(`Không thể kết nối API: ${path}`, error);
    throw new Error("Không thể kết nối máy chủ. Hãy kiểm tra API backend đang chạy.");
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
