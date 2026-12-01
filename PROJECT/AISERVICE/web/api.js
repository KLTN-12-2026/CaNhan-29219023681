import { apiBaseUrl, request } from "@store/services/http.js";

export function requestBuildSuggestion({ budget, purpose, selectedSlots, requirements = "", includeMonitor = false, locked, economy = false }) {
  return request("/ai/build", {
    method: "POST",
    body: JSON.stringify({ budget, purpose, includeMonitor, selectedSlots, requirements, locked, economy }),
  });
}

export function consultAiPc({ promptText, recentMessages = [], previousProductIds = [] }) {
  return request("/v1/ai/consult", {
    method: "POST",
    body: JSON.stringify({ promptText, recentMessages, previousProductIds }),
  });
}

export function rateAiConsultLog(logId, rating) {
  return request(`/v1/ai/logs/${encodeURIComponent(logId)}/rate`, {
    method: "PATCH",
    body: JSON.stringify({ rating }),
  });
}

export function checkBuild4Layer({ parts, targetResolution = "1440p" }) {
  return request("/pc-builder/check-4-layer", {
    method: "POST",
    body: JSON.stringify({ parts, targetResolution }),
  });
}

export function reviewBuildWithGemini({ parts, useCase = "Gaming", targetResolution = "1440p" }) {
  return request("/pc-builder/ai-review", {
    method: "POST",
    body: JSON.stringify({ parts, useCase, targetResolution }),
  });
}

export function suggestBuildWithGemini({ budgetVnd, useCase = "Gaming", targetResolution = "1440p" }) {
  return request("/pc-builder/ai-suggest", {
    method: "POST",
    body: JSON.stringify({ budgetVnd, useCase, targetResolution }),
  });
}

export function triageOrderWithGemini(orderId) {
  return request(`/orders/${encodeURIComponent(orderId)}/ai-triage`, {
    method: "POST",
  });
}

export function fetchAiAdminOverview() {
  return request("/v1/admin/ai/overview");
}

export function reindexAiVectors() {
  return request("/v1/admin/ai/re-index", { method: "POST" });
}

export function fetchCompatibilityRules() {
  return request("/v1/admin/compatibility-rules");
}

export function createCompatibilityRule(payload) {
  return request("/v1/admin/compatibility-rules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCompatibilityRule(ruleId, payload) {
  return request(`/v1/admin/compatibility-rules/${encodeURIComponent(ruleId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function fetchAiPrompts() {
  return request("/v1/admin/ai/prompts");
}

export function saveAiPrompt(payload) {
  return request("/v1/admin/ai/prompts", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function testAiPromptPlayground({ testPrompt, scenarioType }) {
  return request("/v1/admin/ai/prompts/playground", {
    method: "POST",
    body: JSON.stringify({ testPrompt, scenarioType }),
  });
}

export function fetchAiConsultLogs({ minRating = null, maxRating = null } = {}) {
  const params = new URLSearchParams();
  if (minRating !== null) params.set("min_rating", String(minRating));
  if (maxRating !== null) params.set("max_rating", String(maxRating));
  const qs = params.toString();
  return request(`/v1/admin/ai/logs${qs ? `?${qs}` : ""}`);
}

export async function downloadAiLogsCsv() {
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}/v1/admin/ai/logs/export`, {
    method: "GET",
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Không thể xuất file CSV (${response.status}).`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `PCSTORE-AI-Logs-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function fetchAiFinetuneDatasets() {
  return request("/v1/admin/ai/finetune");
}

export function addAiFinetuneSample(payload) {
  return request("/v1/admin/ai/finetune/add-sample", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function downloadAiFinetuneDataset() {
  const accessToken = sessionStorage.getItem("nova-access-token");
  const response = await fetch(`${apiBaseUrl}/v1/admin/ai/finetune/export`, {
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!response.ok) throw new Error(`Không thể xuất tập dữ liệu (${response.status}).`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "nova-ai-dataset.jsonl";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function fetchAiAnalyticsReport({ period = "MONTH", from = "", to = "" } = {}) {
  const params = new URLSearchParams({ period });
  if (period === "CUSTOM" && from && to) {
    params.set("from", from);
    params.set("to", to);
  }
  return request(`/v1/admin/reports/ai-analytics?${params}`);
}
