import { apiBaseUrl, request } from "./http.js";
export { isApiConfigured } from "./http.js";
export * from "@ai/api.js";

export function fetchFeaturedProducts() {
  return request("/products?featured=true&pageSize=500");
}

export function searchProductPreview(search, signal) {
  const params = new URLSearchParams({ search, pageSize: "5" });
  return request(`/products?${params}`, { signal });
}

const PRODUCTS_CACHE = new Map();
const PRODUCTS_CACHE_TTL_MS = 45_000;

export function invalidateProductsCache() {
  PRODUCTS_CACHE.clear();
}

export function fetchProducts({ category, search, pageSize = 500, force = false } = {}) {
  const params = new URLSearchParams({ pageSize: String(pageSize) });
  const categoryAliases = {
    VGA: "Card màn hình",
    PSU: "Nguồn",
    Cooling: "Tản nhiệt CPU",
  };
  if (category) params.set("category", categoryAliases[category] || category);
  if (search) params.set("search", search);
  const cacheKey = params.toString();
  const cached = !force ? PRODUCTS_CACHE.get(cacheKey) : null;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.promise;
  }

  const pageUrl = (page) => {
    const pageParams = new URLSearchParams(params);
    pageParams.set("page", String(page));
    return `/products?${pageParams}`;
  };

  const promise = request(pageUrl(1)).then(async (firstPage) => {
    if (!Array.isArray(firstPage?.items)) {
      throw new Error("Máy chủ không trả về danh sách sản phẩm hợp lệ.");
    }

    const totalPages = Math.max(1, Number(firstPage.totalPages) || 1);
    if (totalPages === 1) return firstPage;

    const remainingPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) => request(pageUrl(index + 2))),
    );
    if (remainingPages.some((page) => !Array.isArray(page?.items))) {
      throw new Error("Máy chủ trả về trang sản phẩm không hợp lệ.");
    }

    return {
      ...firstPage,
      items: [firstPage, ...remainingPages].flatMap((page) => page.items),
    };
  }).catch((err) => {
    PRODUCTS_CACHE.delete(cacheKey);
    throw err;
  });

  PRODUCTS_CACHE.set(cacheKey, { promise, expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS });
  return promise;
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

export function fetchMyAssemblyRequests() {
  return request("/me/assembly-requests");
}

export function fetchStaffAssemblyRequests() {
  return request("/staff/assembly-requests");
}

export function updateStaffAssemblyStatus(id, previousStatus, status) {
  return request(`/staff/assembly-requests/${encodeURIComponent(id)}/status`, {
    method: "PUT",
    body: JSON.stringify({ previousStatus, status }),
  });
}

export function registerAccount(details) {
  return request("/v1/auth/register", { method: "POST", body: JSON.stringify(details) });
}

export function verifyRegistrationOtp({ email, otp }) {
  return request("/v1/auth/verify-otp", {
    method: "POST",
    body: JSON.stringify({ email, otp }),
  });
}

export function resendRegistrationOtp({ email }) {
  return request("/v1/auth/resend-otp", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function requestPasswordReset(email) {
  return request("/v1/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
}

export function resetPassword({ email, otp, newPassword }) {
  return request("/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, otp, newPassword }),
  });
}

export function registerWithGoogle({ code, redirectUri }) {
  return request("/v1/auth/google-register", {
    method: "POST",
    body: JSON.stringify({ code, redirectUri }),
  });
}

export function loginWithGoogle({ code, redirectUri }) {
  return request("/v1/auth/google", {
    method: "POST",
    body: JSON.stringify({ code, redirectUri }),
  });
}

export function loginAccount(details) {
  return request("/v1/auth/login", { method: "POST", body: JSON.stringify(details) });
}

export function refreshSessionToken() {
  return request("/v1/auth/refresh", { method: "POST" });
}

export function logoutAccount() {
  return request("/v1/auth/logout", { method: "POST" });
}

export function fetchAccountProfile() {
  return request("/v1/users/profile");
}

export function updateAccountProfile(profile) {
  return request("/v1/users/profile", { method: "PUT", body: JSON.stringify(profile) });
}

export function changeAccountPassword(passwords) {
  return request("/v1/users/change-password", { method: "POST", body: JSON.stringify(passwords) });
}

export function fetchUserAddresses() {
  return request("/v1/users/addresses");
}

export function createUserAddress(address) {
  return request("/v1/users/addresses", { method: "POST", body: JSON.stringify(address) });
}

export function updateUserAddress(addressId, address) {
  return request(`/v1/users/addresses/${encodeURIComponent(addressId)}`, {
    method: "PUT",
    body: JSON.stringify(address),
  });
}

export function setDefaultUserAddress(addressId) {
  return request(`/v1/users/addresses/${encodeURIComponent(addressId)}/default`, {
    method: "PUT",
  });
}

export function deleteUserAddress(addressId) {
  return request(`/v1/users/addresses/${encodeURIComponent(addressId)}`, {
    method: "DELETE",
  });
}

export function fetchCustomerOrders() {
  return request("/me/orders");
}

export function cancelCustomerOrder(orderId, reason) {
  return request(`/v1/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function fetchMyOrders({ status = "ALL", search = "", period = "all", page = 1, pageSize = 8 } = {}) {
  const params = new URLSearchParams();
  if (status && status !== "ALL") params.set("status", status);
  if (search?.trim()) params.set("search", search.trim());
  if (period && period !== "all") params.set("period", period);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  return request(`/v1/orders/my-orders?${params}`);
}

export function fetchOrderDetail(orderId) {
  return request(`/v1/orders/${encodeURIComponent(orderId)}`);
}

export function reorderOrder(orderId) {
  return request(`/v1/cart/reorder/${encodeURIComponent(orderId)}`, {
    method: "POST",
  });
}

export function fetchShippingTrack(trackingCode) {
  return request(`/v1/shipping/track/${encodeURIComponent(trackingCode)}`);
}

export function createCustomerTicket({ orderId = null, issueType, resolutionNotes }) {
  return request("/me/tickets", {
    method: "POST",
    body: JSON.stringify({ orderId, issueType, resolutionNotes }),
  });
}

export function addCartItemsBulk(productIds) {
  return request("/v1/cart/items-bulk", {
    method: "POST",
    body: JSON.stringify({ productIds }),
  });
}

export async function downloadBuildFile(format, { parts, buildCode, shareUrl, targetResolution = "1440p" }) {
  if (!apiBaseUrl) throw new Error("API chưa được cấu hình.");
  const endpoint = format === "excel" ? "/pc-builder/export/excel" : "/pc-builder/export/pdf";
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}${endpoint}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ parts, buildCode, shareUrl, targetResolution }),
  });
  if (!response.ok) {
    throw new Error(`Không thể xuất file ${format.toUpperCase()} (${response.status}).`);
  }
  const blob = await response.blob();
  const ext = format === "excel" ? "xlsx" : "pdf";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `PCSTORE-Build-${buildCode || "Config"}.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function fetchStaffOrders() {
  return request("/staff/orders");
}

export function updateStaffOrderStatus(orderId, status, reason = null, trackingCode = null) {
  return request(`/staff/orders/${encodeURIComponent(orderId)}/status`, {
    method: "PUT",
    body: JSON.stringify({ status, reason, trackingCode }),
  });
}

export function createStaffOrder(order) {
  return request("/staff/orders", {
    method: "POST",
    body: JSON.stringify(order),
  });
}

export function fetchOrderAuditLogs(orderId) {
  return request(`/orders/${encodeURIComponent(orderId)}/audit-logs`);
}

// UC10: Customer & Staff Support + Product Specs JSONB + RMA
export function closeMySupportTicket(id) {
  return request(`/v1/support/tickets/${encodeURIComponent(id)}/close`, { method: "PUT" });
}

export function updateSupportPresence(online) {
  return request(`/v1/staff/support/presence?online=${online}`, { method: "PUT" });
}

export function createSupportTicketV1({ orderId = null, issueType, message, attachment = null }) {
  if (attachment) {
    const body = new FormData();
    if (orderId) body.set("orderId", orderId);
    body.set("issueType", issueType);
    body.set("message", message);
    body.set("file", attachment);
    return request("/v1/support/tickets/with-attachment", { method: "POST", body });
  }
  return request("/v1/support/tickets", {
    method: "POST",
    body: JSON.stringify({ orderId, issueType, message }),
  });
}

export async function downloadSupportAttachment(ticketId, fileName) {
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}/v1/support/tickets/${encodeURIComponent(ticketId)}/attachment`, {
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!response.ok) throw new Error(`Không thể tải tệp đính kèm (${response.status}).`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function fetchMySupportTickets() {
  return request("/v1/support/tickets");
}

export function sendCustomerTicketMessage(ticketId, message) {
  return request(`/v1/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function fetchStaffTicketDetails(ticketId) {
  return request(`/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/details`);
}

export function replyStaffTicketV1(ticketId, message) {
  return request(`/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/reply`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function saveStaffTicketNotes(ticketId, resolutionNotes) {
  return request(`/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/notes`, {
    method: "PUT",
    body: JSON.stringify({ resolutionNotes }),
  });
}

export function closeStaffTicketV1(ticketId, resolutionNotes) {
  return request(`/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/close`, {
    method: "PUT",
    body: JSON.stringify({ resolutionNotes }),
  });
}

export function fetchAdminProductSpecs({ category = "all", socket = "", ramType = "", search = "" } = {}) {
  const params = new URLSearchParams();
  if (category && category !== "all") params.set("category", category);
  if (socket?.trim()) params.set("socket", socket.trim());
  if (ramType?.trim()) params.set("ramType", ramType.trim());
  if (search?.trim()) params.set("search", search.trim());
  return request(`/v1/admin/products/specifications?${params}`);
}

export function createStaffRma(payload) {
  return request("/v1/admin/support/rma/create", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// UC12: AI Knowledge Base, Compatibility Rules, Prompt Configs, Logs & Fine-tune (Manager/Admin)

// UC13: Business Dashboard & AI Analytics Reports (Manager/Admin)
export function fetchBusinessDashboardReport({ period = "MONTH", from = "", to = "" } = {}) {
  const params = new URLSearchParams({ period });
  if (period === "CUSTOM" && from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  return request(`/v1/admin/reports/dashboard?${params}`);
}

export async function downloadBusinessReport({ format = "EXCEL", period = "MONTH", from = "", to = "" }) {
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}/v1/admin/reports/export`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({ format, period, from: from || null, to: to || null }),
  });
  if (!response.ok) {
    throw new Error(`Không thể xuất báo cáo ${format} (${response.status}).`);
  }
  const blob = await response.blob();
  const ext = format.toUpperCase() === "PDF" ? "pdf" : "xlsx";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Bao_Cao_Kinh_Doanh_PCSTORE.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// UC14: Admin Users, RBAC, Lockout & Audit Logs (Admin ONLY)
export function fetchAdminUsers({ page = 1, limit = 10, search = "", role = "ALL", status = "ALL" } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search?.trim()) params.set("search", search.trim());
  if (role && role !== "ALL") params.set("role", role);
  if (status && status !== "ALL") params.set("status", status);
  return request(`/v1/admin/users?${params}`);
}

export function createAdminUser(payload) {
  return request("/v1/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminUserRole(userId, role) {
  return request(`/v1/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export function updateAdminUserStatus(userId, isActive, reason) {
  return request(`/v1/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive, reason }),
  });
}

export function resetAdminUserPassword(userId) {
  return request(`/v1/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: "POST",
  });
}

export function fetchAdminUserAuditLogs(userId) {
  return request(`/v1/admin/users/${encodeURIComponent(userId)}/audit-logs`);
}

// UC15: System Metrics, Audit Logs, Alert Configs, Backups & Maintenance (Admin ONLY)
export function fetchSystemMetricsAndLogs({ level = "ALL", ip = "", search = "", from = "", to = "" } = {}) {
  const params = new URLSearchParams();
  if (level && level !== "ALL") params.set("level", level);
  if (ip?.trim()) params.set("ip", ip.trim());
  if (search?.trim()) params.set("search", search.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return request(`/v1/admin/system/metrics-and-logs?${params}`);
}

export function fetchSystemAlertConfig() {
  return request("/v1/admin/system/alerts/config");
}

export function saveSystemAlertConfig({ thresholds, notifyChannels }) {
  return request("/v1/admin/system/alerts/config", {
    method: "POST",
    body: JSON.stringify({ thresholds, notifyChannels }),
  });
}

export function fetchSystemBackups() {
  return request("/v1/admin/system/backups");
}

export function triggerSystemBackup(type = "FULL_DB") {
  return request("/v1/admin/system/backup", {
    method: "POST",
    body: JSON.stringify({ type }),
  });
}

export async function downloadSystemBackup(backupId, fileName) {
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}/v1/admin/system/backups/${encodeURIComponent(backupId)}/download`, {
    method: "GET",
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Không thể tải bản sao lưu (${response.status}).`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "pcstore_backup.dump";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function runSystemMaintenanceClean(target = "CACHE_AND_LOGS") {
  return request("/v1/admin/system/maintenance/clean", {
    method: "POST",
    body: JSON.stringify({ target }),
  });
}

export function fetchStaffTickets() {
  return request("/staff/tickets");
}

export function replyStaffTicket(ticketId, message) {
  return request(`/staff/tickets/${encodeURIComponent(ticketId)}/reply`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function resolveStaffTicket(ticketId, resolutionNotes = null) {
  return request(`/staff/tickets/${encodeURIComponent(ticketId)}/resolve`, {
    method: "PUT",
    body: JSON.stringify({ resolutionNotes }),
  });
}

// --- UC11: Manager Product Management ---
export function fetchStoreCategories() {
  return request("/categories");
}

export function fetchManagerProducts() {
  return request("/admin/products");
}

export function createManagerProduct(payload) {
  return request("/admin/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateManagerProduct(id, payload) {
  return request(`/admin/products/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function updateManagerProductStock(id, inStock) {
  return request(`/admin/products/${encodeURIComponent(id)}/stock`, {
    method: "PUT",
    body: JSON.stringify({ inStock: Number(inStock) }),
  });
}

export function deleteManagerProduct(id, hard = false) {
  const qs = hard ? "?hard=true" : "";
  return request(`/admin/products/${encodeURIComponent(id)}${qs}`, {
    method: "DELETE",
  });
}

export function shippingQuote(address, signal) {
  return request("/checkout/quote", {method: "POST", signal, timeoutMs: 90_000, body: JSON.stringify({ address })});
}

export function startOrderPayment(orderId) {
  return request(`/orders/${encodeURIComponent(orderId)}/payment`, {method: "POST", timeoutMs: 90_000});
}

export function confirmBankReceipt(id, reference, amount, method = "vietqr") {
  return request(`/staff/orders/${encodeURIComponent(id)}/${encodeURIComponent(method)}/confirm`, {
    method: "POST", body: JSON.stringify({reference, amount}),
  });
}

export function fetchGhnAreas(province, signal) {
  return request(`/ghn/areas?province=${encodeURIComponent(province)}`, {signal});
}

export function quoteGhn(payload, signal) {
  return request("/ghn/quote", {method:"POST", body:JSON.stringify(payload), signal});
}

export function dispatchGhn(orderId) {
  return request(`/staff/orders/${encodeURIComponent(orderId)}/ghn`, {method:"POST"});
}
