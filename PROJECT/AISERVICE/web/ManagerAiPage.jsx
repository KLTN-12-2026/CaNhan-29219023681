import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addAiFinetuneSample,
  createCompatibilityRule,
  downloadAiLogsCsv,
  fetchAiAdminOverview,
  fetchAiConsultLogs,
  fetchAiFinetuneDatasets,
  fetchAiPrompts,
  fetchCategories,
  fetchCompatibilityRules,
  reindexAiVectors,
  downloadAiFinetuneDataset,
  saveAiPrompt,
  testAiPromptPlayground,
  updateCompatibilityRule,
} from "@store/services/api.js";
import "./manager-ai.css";

const SCENARIO_TABS = [
  { key: "gaming", label: "Kịch bản Gaming" },
  { key: "graphics", label: "Kịch bản Đồ họa / Render" },
  { key: "office", label: "Kịch bản Văn phòng" },
];

const LLM_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-pro",
  "gpt-4o-mini",
  "llama-3.1-70b-instruct",
];

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function ManagerAiPage() {
  const [activeTab, setActiveTab] = useState("knowledge"); // "knowledge" | "prompt"
  const [overview, setOverview] = useState(null);
  const [rules, setRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [prompts, setPrompts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [finetuneItems, setFinetuneItems] = useState([]);

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ type: "", text: "" });

  // Re-index progress
  const [reindexing, setReindexing] = useState(false);
  const [reindexProgress, setReindexProgress] = useState(0);

  // Rule modal
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [ruleForm, setRuleForm] = useState({
    categoryAId: "",
    categoryBId: "",
    ruleType: "socket_match",
    ruleExpression: '{"field": "socket", "op": "equals"}',
    enabled: true,
  });
  const [ruleError, setRuleError] = useState("");

  // Prompt editor
  const [scenario, setScenario] = useState("gaming");
  const [promptForm, setPromptForm] = useState({
    modelName: "gemini-3.5-flash-lite",
    systemPrompt: "",
    temperature: 0.25,
    topP: 0.9,
    maxTokens: 1024,
  });
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [playgroundInput, setPlaygroundInput] = useState("Tư vấn PC Gaming 18 triệu chơi Valorant mượt");
  const [playgroundResult, setPlaygroundResult] = useState(null);
  const [playgroundBusy, setPlaygroundBusy] = useState(false);

  // Logs & Fine-tune
  const [logFilter, setLogFilter] = useState("all"); // "all" | "negative" | "positive"
  const [flagModalLog, setFlagModalLog] = useState(null);
  const [correctedAnswer, setCorrectedAnswer] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ruleList, catList, promptList, logList, ftList] = await Promise.all([
        fetchAiAdminOverview(),
        fetchCompatibilityRules(),
        fetchCategories(),
        fetchAiPrompts(),
        fetchAiConsultLogs(),
        fetchAiFinetuneDatasets(),
      ]);
      setOverview(ov);
      setRules(Array.isArray(ruleList) ? ruleList : []);
      setCategories(Array.isArray(catList) ? catList : []);
      setPrompts(Array.isArray(promptList) ? promptList : []);
      setLogs(Array.isArray(logList) ? logList : []);
      setFinetuneItems(Array.isArray(ftList) ? ftList : []);
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể tải dữ liệu quản trị AI." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Sync prompt form when scenario or prompts list changes
  useEffect(() => {
    const matched = prompts.find((p) => p.scenarioType === scenario);
    if (matched) {
      setPromptForm({
        modelName: matched.modelName,
        systemPrompt: matched.systemPrompt,
        temperature: Number(matched.temperature),
        topP: Number(matched.topP),
        maxTokens: Number(matched.maxTokens),
      });
    }
  }, [scenario, prompts]);

  // Reload logs when filter changes
  useEffect(() => {
    const params =
      logFilter === "negative"
        ? { minRating: 1, maxRating: 2 }
        : logFilter === "positive"
          ? { minRating: 3, maxRating: 5 }
          : {};
    fetchAiConsultLogs(params)
      .then((list) => setLogs(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [logFilter]);

  async function handleReindexVectors() {
    setReindexing(true);
    setReindexProgress(20);
    setToast({ type: "", text: "" });
    const timer = setInterval(() => {
      setReindexProgress((p) => (p < 88 ? p + 12 : p));
    }, 180);
    try {
      const res = await reindexAiVectors();
      setReindexProgress(100);
      setToast({
        type: "success",
        text: `Đã đồng bộ & re-index ${res?.totalVectors ?? 0} vector embeddings (${res?.model || "vector từ khóa"}) trong ${res?.elapsedMs ?? 0}ms.`,
      });
      await loadAll();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể đồng bộ Vector Embeddings." });
    } finally {
      clearInterval(timer);
      setTimeout(() => {
        setReindexing(false);
        setReindexProgress(0);
      }, 600);
    }
  }

  async function handleExportCsv() {
    try {
      await downloadAiLogsCsv();
      setToast({ type: "success", text: "Đã tải xuống nhật ký hội thoại AI (.csv)." });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể xuất file CSV." });
    }
  }

  function openNewRuleModal() {
    setEditingRule(null);
    setRuleForm({
      categoryAId: categories[0]?.id || "",
      categoryBId: categories[1]?.id || categories[0]?.id || "",
      ruleType: "psu_wattage_safety",
      ruleExpression: '{"minHeadroomPercent": 25, "op": "gte"}',
      enabled: true,
    });
    setRuleError("");
    setRuleModalOpen(true);
  }

  function openEditRuleModal(rule) {
    setEditingRule(rule);
    setRuleForm({
      categoryAId: rule.categoryAId,
      categoryBId: rule.categoryBId,
      ruleType: rule.ruleType,
      ruleExpression: rule.ruleExpression,
      enabled: Boolean(rule.enabled),
    });
    setRuleError("");
    setRuleModalOpen(true);
  }

  async function handleToggleRule(rule) {
    try {
      const updated = await updateCompatibilityRule(rule.id, {
        categoryAId: rule.categoryAId,
        categoryBId: rule.categoryBId,
        ruleType: rule.ruleType,
        ruleExpression: rule.ruleExpression,
        enabled: !rule.enabled,
      });
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              activeCompatibilityRules: prev.activeCompatibilityRules + (updated.enabled ? 1 : -1),
            }
          : prev,
      );
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể cập nhật trạng thái quy tắc." });
    }
  }

  async function handleSaveRule(event) {
    event.preventDefault();
    setRuleError("");
    try {
      JSON.parse(ruleForm.ruleExpression);
    } catch {
      setRuleError("Biểu thức JSONB không đúng cú pháp JSON. Vui lòng kiểm tra dấu ngoặc và dấu phẩy.");
      return;
    }

    setBusyAction(true);
    try {
      if (editingRule) {
        const updated = await updateCompatibilityRule(editingRule.id, ruleForm);
        setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setToast({ type: "success", text: `Đã cập nhật quy tắc "${updated.ruleType}".` });
      } else {
        const created = await createCompatibilityRule(ruleForm);
        setRules((prev) => [...prev, created]);
        setToast({ type: "success", text: `Đã thêm quy tắc tương thích "${created.ruleType}".` });
      }
      setRuleModalOpen(false);
      await loadAll();
    } catch (err) {
      setRuleError(err?.message || "Không thể lưu quy tắc tương thích.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSavePrompt(event) {
    event.preventDefault();
    setSavingPrompt(true);
    setToast({ type: "", text: "" });
    try {
      const saved = await saveAiPrompt({ ...promptForm, scenarioType: scenario });
      setPrompts((prev) => {
        const exists = prev.some((p) => p.scenarioType === saved.scenarioType);
        return exists
          ? prev.map((p) => (p.scenarioType === saved.scenarioType ? saved : p))
          : [...prev, saved];
      });
      setToast({
        type: "success",
        text: `Đã lưu & áp dụng System Prompt mới cho kịch bản "${scenario}" (${saved.modelName}).`,
      });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể lưu System Prompt." });
    } finally {
      setSavingPrompt(false);
    }
  }

  async function handleRunPlayground() {
    if (!playgroundInput.trim()) return;
    setPlaygroundBusy(true);
    try {
      const res = await testAiPromptPlayground({ testPrompt: playgroundInput.trim(), scenarioType: scenario });
      setPlaygroundResult(res);
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể chạy Playground." });
    } finally {
      setPlaygroundBusy(false);
    }
  }

  async function handleAddFinetuneSample(event) {
    event.preventDefault();
    if (!flagModalLog || !correctedAnswer.trim()) return;
    setBusyAction(true);
    try {
      const sample = await addAiFinetuneSample({
        logId: flagModalLog.id,
        prompt: flagModalLog.promptText,
        correctedAnswer: correctedAnswer.trim(),
      });
      setFinetuneItems((prev) => [sample, ...prev]);
      setFlagModalLog(null);
      setCorrectedAnswer("");
      setToast({ type: "success", text: "Đã lưu mẫu vào tập dữ liệu huấn luyện." });
      await loadAll();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể thêm mẫu Fine-tune." });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDownloadDataset() {
    setBusyAction(true);
    try {
      await downloadAiFinetuneDataset();
      setToast({ type: "success", text: "Đã tải tập dữ liệu huấn luyện (.jsonl)." });
    } catch (error) {
      setToast({ type: "error", text: error.message });
    } finally {
      setBusyAction(false);
    }
  }

  const queuedFinetuneCount = useMemo(
    () => finetuneItems.filter((i) => i.status === "QUEUED").length,
    [finetuneItems],
  );

  return (
    <div className="uc12-page">
      {/* Top Action Header */}
      <div className="uc12-top-header">
        <div>
          <h2>Quản trị Cơ Sở Tri thức &amp; AI Tư vấn</h2>
          <p>Đồng bộ Vector Embeddings (pgvector), cấu hình Compatibility Rules, System Prompt &amp; Fine-tune</p>
        </div>
        <div className="uc12-top-actions">
          <button type="button" className="stf-btn-outline" onClick={handleExportCsv}>
            ⬇ Xuất nhật ký hội thoại (CSV)
          </button>
          <button
            type="button"
            className="stf-btn-primary"
            disabled={reindexing}
            onClick={handleReindexVectors}
          >
            {reindexing ? "Đang Re-index…" : "↻ Đồng bộ & Re-index Vector (pgvector)"}
          </button>
        </div>
      </div>

      {toast.text && (
        <div className={toast.type === "error" ? "stf-toast-error" : "stf-toast-success"}>
          {toast.text}
        </div>
      )}

      {/* 3 KPI Summary Cards */}
      <section className="uc12-kpi-grid" aria-label="KPI dữ liệu AI">
        <div className="uc12-kpi-card">
          <span>Tổng số Vector Embeddings</span>
          <strong>{loading ? "…" : overview?.totalVectors ?? 0}</strong>
          <small>
            Model: {overview?.embeddingModel || "—"} · Đồng bộ:{" "}
            {formatDateTime(overview?.lastSyncedAt)}
          </small>
        </div>
        <div className="uc12-kpi-card is-accent">
          <span>Tỷ lệ phản hồi tích cực</span>
          <strong>{loading ? "…" : overview?.accuracyPercent == null ? "Chưa có" : `${overview.accuracyPercent}%`}</strong>
          <small>
            Từ {overview?.totalConsultLogs ?? 0} phiên tư vấn ({overview?.positiveLogs ?? 0} tích cực /{" "}
            {overview?.negativeLogs ?? 0} cần cải thiện)
          </small>
        </div>
        <div className="uc12-kpi-card">
          <span>Quy tắc tương thích linh kiện</span>
          <strong>
            {loading
              ? "…"
              : `${overview?.activeCompatibilityRules ?? 0}/${overview?.totalCompatibilityRules ?? 0}`}
          </strong>
          <small>Số Compatibility Rules đang bật trên 4-Layer Engine</small>
        </div>
      </section>

      {/* Main 2-Tab Navigation */}
      <div className="uc12-main-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "knowledge"}
          className={activeTab === "knowledge" ? "is-active" : ""}
          onClick={() => setActiveTab("knowledge")}
        >
          1. Cơ sở tri thức &amp; Quy tắc tương thích
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "prompt"}
          className={activeTab === "prompt" ? "is-active" : ""}
          onClick={() => setActiveTab("prompt")}
        >
          2. Cấu hình System Prompt &amp; Giám sát Nhật ký AI
        </button>
      </div>

      {/* ================= TAB 1: KNOWLEDGE BASE & COMPATIBILITY RULES ================= */}
      {activeTab === "knowledge" ? (
        <div className="uc12-tab1-grid">
          {/* Left: Vector Embeddings Sync */}
          <section className="stf-card uc12-panel">
            <div className="uc12-panel-head">
              <div>
                <h3>Đồng bộ &amp; Re-index Vector Embeddings (pgvector)</h3>
                <p>Chuyển đổi danh mục sản phẩm &amp; thông số kỹ thuật sang vector 1024-dim</p>
              </div>
              {overview?.lastSyncedAt && <span className="stf-pill is-green">Đã đồng bộ</span>}
            </div>

            <div className="uc12-vector-stats">
              <div>
                <span>Mô hình Embedding</span>
                <strong>{overview?.embeddingModel || "—"}</strong>
              </div>
              <div>
                <span>Sản phẩm đang bán</span>
                <strong>{overview?.activeProductsCount ?? 0} SKU</strong>
              </div>
              <div>
                <span>Số lượng Chunks</span>
                <strong>{overview?.totalVectors ?? 0} vectors</strong>
              </div>
            </div>

            {reindexing && (
              <div className="uc12-progress-wrap">
                <div className="uc12-progress-bar">
                  <div style={{ width: `${reindexProgress}%` }} />
                </div>
                <small>Đang trích xuất thông số JSONB &amp; sinh vector HNSW ({reindexProgress}%)…</small>
              </div>
            )}

            <div className="uc12-panel-actions">
              <button
                type="button"
                className="stf-btn-primary"
                disabled={reindexing}
                onClick={handleReindexVectors}
              >
                {reindexing ? "Đang chạy Re-index…" : "Re-index toàn bộ dữ liệu kho"}
              </button>
              <button
                type="button"
                className="stf-btn-outline"
                disabled={busyAction || !finetuneItems.length}
                onClick={handleDownloadDataset}
              >
                Tải tập dữ liệu huấn luyện ({finetuneItems.length} mẫu)
              </button>
            </div>
          </section>

          {/* Right: Compatibility Rules */}
          <section className="stf-card uc12-panel">
            <div className="uc12-panel-head">
              <div>
                <h3>Quy tắc Tương thích Linh kiện (Compatibility Rules)</h3>
                <p>Biểu thức JSONB áp dụng trực tiếp cho PC Builder &amp; AI Chatbot</p>
              </div>
              <button type="button" className="stf-btn-primary stf-btn-sm" onClick={openNewRuleModal}>
                + Thêm quy tắc mới
              </button>
            </div>

            {rules.length === 0 ? (
              <div className="stf-empty">Chưa có quy tắc tương thích nào.</div>
            ) : (
              <ul className="uc12-rules-list">
                {rules.map((rule) => (
                  <li key={rule.id} className="uc12-rule-item">
                    <div className="uc12-rule-main">
                      <div className="uc12-rule-title">
                        <strong>{rule.ruleType}</strong>
                        <span className="stf-cat-chip">
                          {rule.categoryAName} ↔ {rule.categoryBName}
                        </span>
                      </div>
                      <code className="uc12-json-code">{rule.ruleExpression}</code>
                    </div>
                    <div className="uc12-rule-controls">
                      <label className="uc12-switch" title="Bật / Tắt quy tắc">
                        <input
                          type="checkbox"
                          checked={Boolean(rule.enabled)}
                          onChange={() => handleToggleRule(rule)}
                        />
                        <span>{rule.enabled ? "Bật" : "Tắt"}</span>
                      </label>
                      <button
                        type="button"
                        className="stf-btn-ghost stf-btn-sm"
                        onClick={() => openEditRuleModal(rule)}
                      >
                        ✎ Sửa
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        /* ================= TAB 2: SYSTEM PROMPT & AI LOGS / FINE-TUNE (7 + 5) ================= */
        <div className="uc12-tab2-grid">
          {/* Left 7 cols: System Prompt Config & Playground */}
          <section className="stf-card uc12-panel">
            <div className="uc12-panel-head">
              <div>
                <h3>Quản lý System Prompt &amp; Kịch bản tư vấn</h3>
                <p>Tinh chỉnh hành vi, tham số LLM và thử nghiệm trực tiếp</p>
              </div>
            </div>

            <div className="uc12-scenario-tabs">
              {SCENARIO_TABS.map((sc) => (
                <button
                  key={sc.key}
                  type="button"
                  className={scenario === sc.key ? "is-active" : ""}
                  onClick={() => setScenario(sc.key)}
                >
                  {sc.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSavePrompt} className="uc12-prompt-form">
              <label className="stf-form-field">
                <span>Mô hình LLM (model_name)</span>
                <select
                  value={promptForm.modelName}
                  onChange={(e) => setPromptForm({ ...promptForm, modelName: e.target.value })}
                >
                  {LLM_MODELS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>

              <label className="stf-form-field">
                <span>System Persona &amp; Core Guidelines (system_prompt)</span>
                <textarea
                  rows="6"
                  required
                  value={promptForm.systemPrompt}
                  onChange={(e) => setPromptForm({ ...promptForm, systemPrompt: e.target.value })}
                />
              </label>

              <div className="uc12-sliders-grid">
                <label className="uc12-slider-box">
                  <div>
                    <span>Temperature</span>
                    <strong>{promptForm.temperature}</strong>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={promptForm.temperature}
                    onChange={(e) => setPromptForm({ ...promptForm, temperature: Number(e.target.value) })}
                  />
                </label>

                <label className="uc12-slider-box">
                  <div>
                    <span>Top-P</span>
                    <strong>{promptForm.topP}</strong>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={promptForm.topP}
                    onChange={(e) => setPromptForm({ ...promptForm, topP: Number(e.target.value) })}
                  />
                </label>

                <label className="uc12-slider-box">
                  <div>
                    <span>Max Output Tokens</span>
                    <strong>{promptForm.maxTokens}</strong>
                  </div>
                  <input
                    type="range"
                    min="256"
                    max="4096"
                    step="128"
                    value={promptForm.maxTokens}
                    onChange={(e) => setPromptForm({ ...promptForm, maxTokens: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="uc12-playground-box">
                <label className="stf-form-field">
                  <span>Thử nghiệm Prompt (Playground)</span>
                  <div className="uc12-playground-row">
                    <input
                      value={playgroundInput}
                      onChange={(e) => setPlaygroundInput(e.target.value)}
                      placeholder="Nhập câu hỏi test cấu hình..."
                    />
                    <button
                      type="button"
                      className="stf-btn-outline"
                      disabled={playgroundBusy}
                      onClick={handleRunPlayground}
                    >
                      {playgroundBusy ? "Đang test…" : "Chạy thử"}
                    </button>
                  </div>
                </label>
                {playgroundResult && (
                  <div className="uc12-playground-out">
                    <strong>{playgroundResult.buildTitle || "Kết quả AI"}</strong>
                    <p>{playgroundResult.reply}</p>
                    <small>{playgroundResult.compatibilitySummary}</small>
                  </div>
                )}
              </div>

              <div className="uc12-prompt-foot">
                <button type="submit" className="stf-btn-primary" disabled={savingPrompt}>
                  {savingPrompt ? "Đang lưu…" : "Lưu & Áp dụng bản Prompt mới"}
                </button>
              </div>
            </form>
          </section>

          {/* Right 5 cols: AI Consult Logs & Fine-tune Dataset */}
          <div className="uc12-right-stack">
            <section className="stf-card uc12-panel">
              <div className="uc12-panel-head">
                <h3>Giám sát Nhật ký hội thoại AI</h3>
              </div>
              <div className="uc12-log-filters">
                <button type="button" className={logFilter === "all" ? "is-active" : ""} onClick={() => setLogFilter("all")}>
                  Tất cả
                </button>
                <button type="button" className={logFilter === "negative" ? "is-active" : ""} onClick={() => setLogFilter("negative")}>
                  Tiêu cực (1–2 sao)
                </button>
                <button type="button" className={logFilter === "positive" ? "is-active" : ""} onClick={() => setLogFilter("positive")}>
                  Tích cực
                </button>
              </div>

              <div className="uc12-logs-list">
                {logs.length === 0 ? (
                  <div className="stf-empty">Không có nhật ký hội thoại phù hợp bộ lọc.</div>
                ) : (
                  logs.map((log) => {
                    const isNeg = log.userRating !== null && (log.userRating <= 2 && log.userRating !== 1 || log.userRating === -1);
                    const isPos = log.userRating !== null && !isNeg;
                    return (
                      <article key={log.id} className="uc12-log-card">
                        <div className="uc12-log-top">
                          <span className="stf-cell-sub">{formatDateTime(log.createdAt)}</span>
                          {log.userRating !== null ? (
                            <span className={`stf-pill ${isNeg ? "is-red" : "is-green"}`}>
                              {isNeg ? `Tiêu cực (${log.userRating})` : `Tích cực (${log.userRating})`}
                            </span>
                          ) : (
                            <span className="stf-pill is-gray">Chưa đánh giá</span>
                          )}
                        </div>
                        <p className="uc12-log-prompt"><strong>Khách:</strong> {log.promptText}</p>
                        <p className="uc12-log-reply"><strong>AI:</strong> {log.aiResponseText}</p>
                        <button
                          type="button"
                          className="uc12-flag-btn"
                          onClick={() => {
                            setFlagModalLog(log);
                            setCorrectedAnswer(log.aiResponseText);
                          }}
                        >
                          ⚑ Gắn cờ làm mẫu Fine-tune
                        </button>
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            <section className="stf-card uc12-panel">
              <div className="uc12-panel-head">
                <div>
                  <h3>Tinh chỉnh dữ liệu tri thức (Fine-tune)</h3>
                  <p>
                    Đã gắn cờ <strong>{finetuneItems.length}</strong> mẫu ({queuedFinetuneCount} đang chờ huấn luyện)
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="stf-btn-primary"
                style={{ width: "100%" }}
                disabled={busyAction || !finetuneItems.length}
                onClick={handleDownloadDataset}
              >
                {busyAction ? "Đang xuất…" : "Tải tập dữ liệu (.jsonl)"}
              </button>
            </section>
          </div>
        </div>
      )}

      {/* Modal: Add/Edit Compatibility Rule */}
      {ruleModalOpen && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "560px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>{editingRule ? "Chỉnh sửa quy tắc tương thích" : "Thêm quy tắc tương thích mới"}</h2>
                <p>Định nghĩa biểu thức JSONB giữa 2 danh mục linh kiện</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setRuleModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleSaveRule} className="stf-modal-body">
              {ruleError && <div className="stf-toast-error">{ruleError}</div>}
              <div className="stf-order-info-grid">
                <label className="stf-form-field">
                  <span>Danh mục A (category_a)</span>
                  <select value={ruleForm.categoryAId} onChange={(e) => setRuleForm({ ...ruleForm, categoryAId: e.target.value })}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="stf-form-field">
                  <span>Danh mục B (category_b)</span>
                  <select value={ruleForm.categoryBId} onChange={(e) => setRuleForm({ ...ruleForm, categoryBId: e.target.value })}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              </div>
              <label className="stf-form-field">
                <span>Loại quy tắc (rule_type) *</span>
                <input required value={ruleForm.ruleType} onChange={(e) => setRuleForm({ ...ruleForm, ruleType: e.target.value })} placeholder="VD: socket, ram_type, psu_wattage_safety..." />
              </label>
              <label className="stf-form-field">
                <span>Biểu thức kiểm tra (JSONB rule_expression) *</span>
                <textarea rows="4" required value={ruleForm.ruleExpression} onChange={(e) => setRuleForm({ ...ruleForm, ruleExpression: e.target.value })} />
              </label>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setRuleModalOpen(false)}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={busyAction}>
                  {busyAction ? "Đang lưu…" : "Lưu quy tắc"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Flag Log for Fine-tune */}
      {flagModalLog && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "560px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Gắn cờ làm mẫu Fine-tune</h2>
                <p>Nhập câu trả lời chuẩn để cải thiện chất lượng tư vấn AI</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setFlagModalLog(null)}>✕</button>
            </div>
            <form onSubmit={handleAddFinetuneSample} className="stf-modal-body">
              <div className="uc10-info-card">
                <strong>Câu hỏi khách hàng:</strong>
                <p>{flagModalLog.promptText}</p>
              </div>
              <label className="stf-form-field">
                <span>Câu trả lời đã sửa chuẩn (corrected_answer) *</span>
                <textarea
                  rows="5"
                  required
                  value={correctedAnswer}
                  onChange={(e) => setCorrectedAnswer(e.target.value)}
                  placeholder="Nhập phản hồi chuẩn xác để đưa vào tập ai_finetune_datasets..."
                />
              </label>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setFlagModalLog(null)}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={busyAction || !correctedAnswer.trim()}>
                  {busyAction ? "Đang lưu…" : "Lưu vào tập Fine-tune"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
