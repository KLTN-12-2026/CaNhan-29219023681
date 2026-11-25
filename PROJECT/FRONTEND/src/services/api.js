const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "");

const rememberedToken = localStorage.getItem("nova-access-token");
if (rememberedToken && !sessionStorage.getItem("nova-access-token")) {
  sessionStorage.setItem("nova-access-token", rememberedToken);
}

export function isApiConfigured() {
  return Boolean(apiBaseUrl);
}

async function request(path, options = {}) {
  if (!apiBaseUrl) return null;

  let response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(sessionStorage.getItem("nova-access-token")
          ? { Authorization: `Bearer ${sessionStorage.getItem("nova-access-token")}` }
          : {}),
        ...options.headers,
      },
    });
  } catch (error) {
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
    throw new Error(body?.message || `Yêu cầu thất bại (${response.status}).`);
  }
  return body.data;
}

export function fetchProducts({ category, search, pageSize = 50 } = {}) {
  const params = new URLSearchParams({ page: "1", pageSize: String(pageSize) });
  if (category) params.set("category", category);
  if (search) params.set("search", search);
  return request(`/products?${params}`);
}

export function fetchCategories() {
  return request("/categories");
}

export function fetchProduct(productId) {
  return request(`/products/${encodeURIComponent(productId)}`);
}

export function createOrder(order) {
  return request("/orders", { method: "POST", body: JSON.stringify(order) });
}

export function requestBuildSuggestion({ budget, purpose }) {
  return request("/ai/build", {
    method: "POST",
    body: JSON.stringify({ budget, purpose }),
  });
}

export function fetchPromotions() {
  return request("/promotions");
}

export function validatePromotion({ code, subtotal }) {
  return request("/promotions/validate", {
    method: "POST",
    body: JSON.stringify({ code, subtotal }),
  });
}

export function createAssemblyRequest(requestDetails) {
  return request("/assembly-requests", {
    method: "POST",
    body: JSON.stringify(requestDetails),
  });
}

export function registerAccount(details) {
  return request("/auth/register", { method: "POST", body: JSON.stringify(details) });
}

export function loginAccount(details) {
  return request("/auth/login", { method: "POST", body: JSON.stringify(details) });
}

export function fetchAccountProfile() {
  return request("/auth/profile");
}

export function updateAccountProfile(profile) {
  return request("/auth/profile", { method: "PUT", body: JSON.stringify(profile) });
}

export function changeAccountPassword(passwords) {
  return request("/auth/change-password", { method: "POST", body: JSON.stringify(passwords) });
}

export function fetchCustomerOrders() {
  return request("/me/orders");
}

export function cancelCustomerOrder(orderId, reason) {
  return request(`/me/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function fetchAdminOrders() {
  return request("/admin/orders");
}

export function updateAdminOrderStatus(orderId, status) {
  return request(`/admin/orders/${encodeURIComponent(orderId)}/status`, {
    method: "PUT",
    body: JSON.stringify({ status }),
  });
}

export function fetchAdminProducts() {
  return request("/admin/products");
}

export function saveAdminProduct(product, isNew) {
  const path = isNew
    ? "/admin/products"
    : `/admin/products/${encodeURIComponent(product.id)}`;
  const { id, ...details } = product;
  return request(path, {
    method: isNew ? "POST" : "PUT",
    body: JSON.stringify(isNew ? { id, ...details } : details),
  });
}

export function updateAdminProductStock(productId, inStock) {
  return request(`/admin/products/${encodeURIComponent(productId)}/stock`, {
    method: "PUT",
    body: JSON.stringify({ inStock }),
  });
}

export function deactivateAdminProduct(productId) {
  return request(`/admin/products/${encodeURIComponent(productId)}`, { method: "DELETE" });
}

export function sendChatMessage({ message, conversationId }) {
  return request("/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message, conversationId }),
  });
}
