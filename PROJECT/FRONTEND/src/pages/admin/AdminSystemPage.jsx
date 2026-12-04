import { useCallback, useEffect, useState } from "react";
import {
  downloadSystemBackup,
  fetchSystemAlertConfig,
  fetchSystemBackups,
  fetchSystemMetricsAndLogs,
  runSystemMaintenanceClean,
  saveSystemAlertConfig,
  shippingQuote,
  triggerSystemBackup,
} from "../../services/api.js";
import "./admin-system.css";

const providers = [
  { key: "ghn", name: "Giao Hàng Nhanh", setup: "Lấy token trong Developer Portal và Shop ID của địa điểm gửi hàng ở cùng môi trường.", url: "https://developer.ghn.vn/vi/docs/token/get-token" },
  { key: "vietqr", name: "Chuyển khoản VietQR" },
];

function ProviderStatus() {
  const [attempt, retry] = useState(0);
  const [config, setConfig] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setConfig(null);
    setError("");
    shippingQuote("showroom", controller.signal).then(result => {
      if (!controller.signal.aborted) setConfig(result);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [attempt]);

  return <section className="stf-card uc15-panel">
    <h3>Thanh toán và giao hàng tại bước đặt đơn</h3>
    {error ? <p role="alert">{error}</p> : !config && <p role="status">Đang đọc cấu hình…</p>}
    {providers.map(({ key, name, setup, url }) => <div key={key}>
      <h4>{name}{config && (config[key] ? " · Đã bật tại checkout" : " · Chưa bật tại checkout")}</h4>
      {setup && <p>{setup} <a href={url} target="_blank" rel="noreferrer">Hướng dẫn của {name}</a></p>}
    </div>)}
    <button className="stf-btn-ghost" type="button" disabled={!config && !error} onClick={() => retry(n => n + 1)}>Kiểm tra lại cấu hình</button>
  </section>;
}

function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function logBadgeClass(level) {
  const lv = String(level || "").toUpperCase();
  if (lv === "ERROR" || lv === "CRITICAL") return "is-red";
  if (lv === "WARN") return "is-amber";
  return "is-blue";
}

function buildPolyline(points, key, width = 560, height = 130) {
  if (!points.length) return "";
  const stepX = points.length > 1 ? width / (points.length - 1) : width;
  return points
    .map((pt, idx) => {
      const val = Math.min(100, Math.max(0, Number(pt[key]) || 0));
      const x = Math.round(idx * stepX);
      const y = Math.round(height - (val / 100) * (height - 14) - 7);
      return `${x},${y}`;
    })
    .join(" ");
}

export function AdminSystemPage() {
  const [activeTab, setActiveTab] = useState("metrics"); // "metrics" | "alerts" | "maintenance"
  const [autoRefreshSec, setAutoRefreshSec] = useState(10); // 0 | 10 | 30

  // Tab 1: Metrics & Logs
  const [metrics, setMetrics] = useState(null);
  const [history, setHistory] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logLevel, setLogLevel] = useState("ALL");
  const [logIp, setLogIp] = useState("");
  const [logSearch, setLogSearch] = useState("");
  const [logFrom, setLogFrom] = useState("");
  const [logTo, setLogTo] = useState("");
  const [selectedLog, setSelectedLog] = useState(null);

  // Tab 2: Alerts
  const [thresholds, setThresholds] = useState({
    cpuPercent: 85,
    ramPercent: 90,
    dbPoolPercent: 80,
    errors5xxPerMin: 10,
  });
  const [channels, setChannels] = useState({
    emailEnabled: true,
    email: "admin@pcstore.vn",
    telegramEnabled: false,
    telegramWebhook: "",
    discordEnabled: false,
    discordWebhook: "",
  });

  // Tab 3: Backups & Maintenance
  const [backups, setBackups] = useState([]);
  const [cleanResult, setCleanResult] = useState(null);

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState({ type: "", text: "" });

  const loadMetricsAndLogs = useCallback(async () => {
    try {
      const res = await fetchSystemMetricsAndLogs({
        level: logLevel,
        ip: logIp,
        search: logSearch,
        from: logFrom,
        to: logTo,
      });
      if (res?.metrics) {
        setMetrics(res.metrics);
        setHistory((prev) => [
          ...prev.slice(-11),
          {
            label: new Date(res.metrics.sampledAt).toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            cpu: res.metrics.cpuPercent,
            ram: res.metrics.ramPercent,
            db: res.metrics.dbPoolPercent,
          },
        ]);
      }
      setLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể tải chỉ số hệ thống." });
    }
  }, [logLevel, logIp, logSearch, logFrom, logTo]);

  const loadAlertAndBackups = useCallback(async () => {
    try {
      const [cfg, bks] = await Promise.all([fetchSystemAlertConfig(), fetchSystemBackups()]);
      if (cfg?.thresholds) {
        try {
          setThresholds((prev) => ({ ...prev, ...JSON.parse(cfg.thresholds) }));
        } catch {
          // keep defaults
        }
      }
      if (cfg?.notifyChannels) {
        try {
          setChannels((prev) => ({ ...prev, ...JSON.parse(cfg.notifyChannels) }));
        } catch {
          // keep defaults
        }
      }
      setBackups(Array.isArray(bks) ? bks : []);
    } catch {
      // ignore initial optional failure
    }
  }, []);

  useEffect(() => {
    loadMetricsAndLogs();
    loadAlertAndBackups();
  }, [loadMetricsAndLogs, loadAlertAndBackups]);

  useEffect(() => {
    if (!autoRefreshSec) return undefined;
    const timer = setInterval(() => {
      loadMetricsAndLogs();
    }, autoRefreshSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefreshSec, loadMetricsAndLogs]);

  async function handleSaveAlerts(event) {
    event.preventDefault();
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      await saveSystemAlertConfig({ thresholds, notifyChannels: channels });
      setToast({ type: "success", text: "Cập nhật cấu hình cảnh báo thành công." });
      await loadMetricsAndLogs();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể lưu cấu hình cảnh báo." });
    } finally {
      setBusy(false);
    }
  }

  async function handleManualBackup() {
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const created = await triggerSystemBackup("FULL_DB");
      setBackups((prev) => [created, ...prev]);
      setToast({
        type: "success",
        text: `Sao lưu dữ liệu PostgreSQL thành công (${created.fileName} — ${formatBytes(created.fileSize)}).`,
      });
      await loadMetricsAndLogs();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể khởi tạo sao lưu." });
    } finally {
      setBusy(false);
    }
  }

  async function handleMaintenanceClean(target) {
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const res = await runSystemMaintenanceClean(target);
      setCleanResult(res);
      setToast({
        type: "success",
        text: `Dọn dẹp ${target} thành công! Giải phóng ~${res?.freedRamKb ?? 0} KB RAM & ${res?.freedDiskKb ?? 0} KB đĩa.`,
      });
      await loadMetricsAndLogs();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể thực thi dọn dẹp hệ thống." });
    } finally {
      setBusy(false);
    }
  }

  const cpuBreach = (metrics?.cpuPercent ?? 0) > thresholds.cpuPercent;
  const ramBreach = (metrics?.ramPercent ?? 0) > thresholds.ramPercent;
  const dbBreach = (metrics?.dbPoolPercent ?? 0) > thresholds.dbPoolPercent;

  return (
    <div className="uc15-page">
      <div className="uc15-header">
        <div>
          <h2>Giám sát Log &amp; Bảo trì Hệ thống</h2>
          <p>Hiệu năng máy chủ thời gian thực, pg_stat_activity, cảnh báo sự cố &amp; sao lưu PostgreSQL</p>
        </div>
        <div className="uc15-refresh-controls">
          <span>Tự động làm mới:</span>
          {[0, 10, 30].map((sec) => (
            <button
              key={sec}
              type="button"
              className={autoRefreshSec === sec ? "is-active" : ""}
              onClick={() => setAutoRefreshSec(sec)}
            >
              {sec === 0 ? "Tắt" : `${sec}s`}
            </button>
          ))}
          <button type="button" className="stf-btn-outline stf-btn-sm" onClick={loadMetricsAndLogs}>
            ↻ Làm mới ngay
          </button>
        </div>
      </div>

      {toast.text && (
        <div className={toast.type === "error" ? "stf-toast-error" : "stf-toast-success"}>
          {toast.text}
        </div>
      )}


      <div className="uc15-tabs" role="tablist">
        <button type="button" className={activeTab === "metrics" ? "is-active" : ""} onClick={() => setActiveTab("metrics")}>
          1. Hiệu năng Máy chủ &amp; Nhật ký Hệ thống
        </button>
        <button type="button" className={activeTab === "alerts" ? "is-active" : ""} onClick={() => setActiveTab("alerts")}>
          2. Cấu hình Cảnh báo Tự động
        </button>
        <button type="button" className={activeTab === "maintenance" ? "is-active" : ""} onClick={() => setActiveTab("maintenance")}>
          3. Bảo trì, Sao lưu &amp; Khôi phục (PostgreSQL)
        </button>
        <button type="button" className={activeTab === "providers" ? "is-active" : ""} onClick={() => setActiveTab("providers")}>Thanh toán &amp; giao hàng</button>
      </div>

      {activeTab === "providers" && <ProviderStatus />}

      {/* ================= TAB 1: METRICS & LOGS ================= */}
      {activeTab === "metrics" && (
        <>
          <section className="uc15-kpi-grid">
            <div className={`uc15-kpi-card ${cpuBreach ? "is-breach" : ""}`}>
              <span>% Sử dụng CPU</span>
              <strong>{metrics ? `${metrics.cpuPercent}%` : "…"}</strong>
              <small>Ngưỡng cảnh báo: &gt; {thresholds.cpuPercent}%</small>
            </div>
            <div className={`uc15-kpi-card ${ramBreach ? "is-breach" : ""}`}>
              <span>% RAM đang dùng</span>
              <strong>{metrics ? `${metrics.ramPercent}%` : "…"}</strong>
              <small>Process: {metrics?.processMemoryMb ?? 0} MB (ngưỡng &gt; {thresholds.ramPercent}%)</small>
            </div>
            <div className={`uc15-kpi-card ${dbBreach ? "is-breach" : ""}`}>
              <span>PostgreSQL Connections</span>
              <strong>
                {metrics ? `${metrics.activeDbConnections} / ${metrics.maxDbConnections}` : "…"}
              </strong>
              <small>pg_stat_activity ({metrics?.dbPoolPercent ?? 0}% pool)</small>
            </div>
            <div className="uc15-kpi-card">
              <span>Dung lượng DB / pgvector</span>
              <strong>{metrics ? formatBytes(metrics.databaseSizeBytes) : "…"}</strong>
              <small>Bảng product_embeddings: {metrics ? formatBytes(metrics.embeddingsSizeBytes) : "…"}</small>
            </div>
          </section>

          {/* Real-time Multi-line SVG Chart */}
          <section className="stf-card uc15-panel">
            <div className="uc15-panel-head">
              <div>
                <h3>Biểu đồ Biến động Hiệu năng Thời gian thực</h3>
                <p>Theo dõi CPU %, RAM % và DB Connection Pool % (đổi đỏ khi vượt ngưỡng)</p>
              </div>
              <div className="uc15-legend">
                <span><i style={{ background: cpuBreach ? "#d70018" : "#2563eb" }} /> CPU %</span>
                <span><i style={{ background: ramBreach ? "#d70018" : "#16a34a" }} /> RAM %</span>
                <span><i style={{ background: dbBreach ? "#d70018" : "#d97706" }} /> DB Pool %</span>
              </div>
            </div>

            <div className="uc15-svg-wrap">
              <svg viewBox="0 0 560 130" className="uc15-line-svg" preserveAspectRatio="none">
                <line x1="0" y1="32" x2="560" y2="32" stroke="#e5e7eb" strokeDasharray="4 4" />
                <line x1="0" y1="65" x2="560" y2="65" stroke="#e5e7eb" strokeDasharray="4 4" />
                <line x1="0" y1="98" x2="560" y2="98" stroke="#e5e7eb" strokeDasharray="4 4" />
                {history.length > 1 && (
                  <>
                    <polyline fill="none" stroke={cpuBreach ? "#d70018" : "#2563eb"} strokeWidth="2.5" points={buildPolyline(history, "cpu")} />
                    <polyline fill="none" stroke={ramBreach ? "#d70018" : "#16a34a"} strokeWidth="2.5" points={buildPolyline(history, "ram")} />
                    <polyline fill="none" stroke={dbBreach ? "#d70018" : "#d97706"} strokeWidth="2.5" points={buildPolyline(history, "db")} />
                  </>
                )}
              </svg>
              <div className="uc15-time-axis">
                {history.map((pt, i) => (
                  <span key={i}>{pt.label}</span>
                ))}
              </div>
            </div>
          </section>

          {/* System Audit & Error Logs Table */}
          <section className="stf-card">
            <div className="stf-filter-bar">
              <div className="uc15-level-pills">
                {["ALL", "INFO", "WARN", "ERROR", "CRITICAL"].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    className={logLevel === lv ? "is-active" : ""}
                    onClick={() => setLogLevel(lv)}
                  >
                    {lv === "ALL" ? "Tất cả" : lv}
                  </button>
                ))}
              </div>

              <div className="stf-filter-controls">
                <input
                  className="stf-search-input"
                  value={logIp}
                  onChange={(e) => setLogIp(e.target.value)}
                  placeholder="Lọc địa chỉ IP..."
                  style={{ width: "145px" }}
                />
                <input
                  className="stf-search-input"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Tìm hành động / lỗi..."
                />
                <input type="date" className="stf-date-input" value={logFrom} onChange={(e) => setLogFrom(e.target.value)} aria-label="Từ ngày" />
                <input type="date" className="stf-date-input" value={logTo} onChange={(e) => setLogTo(e.target.value)} aria-label="Đến ngày" />
              </div>
            </div>

            {logs.length === 0 ? (
              <div className="stf-empty">Không có bản ghi nhật ký nào khớp bộ lọc.</div>
            ) : (
              <div className="stf-table-wrap">
                <table className="stf-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Cấp độ</th>
                      <th>Địa chỉ IP</th>
                      <th>Tài khoản</th>
                      <th>Hành động / Chi tiết</th>
                      <th className="stf-col-right">JSON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="stf-cell-muted" style={{ whiteSpace: "nowrap" }}>
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td>
                          <span className={`stf-pill ${logBadgeClass(log.logLevel)}`}>{log.logLevel}</span>
                        </td>
                        <td><span className="stf-sku">{log.ipAddress || "127.0.0.1"}</span></td>
                        <td className="stf-cell-muted">{log.userEmail || "System"}</td>
                        <td>{log.action}</td>
                        <td className="stf-col-right">
                          <button type="button" className="stf-btn-ghost stf-btn-sm" onClick={() => setSelectedLog(log)}>
                            Chi tiết
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ================= TAB 2: ALERT CONFIGURATIONS ================= */}
      {activeTab === "alerts" && (
        <form onSubmit={handleSaveAlerts} className="stf-card uc15-panel">
          <div className="uc15-panel-head">
            <div>
              <h3>Cấu hình Cảnh báo Sự cố Tự động (system_alert_configs)</h3>
              <p>Thiết lập ngưỡng tài nguyên và kênh nhận thông báo khi hệ thống quá tải</p>
            </div>
          </div>

          <div className="uc15-alert-grid">
            <div className="uc15-alert-col">
              <h4>1. Ngưỡng kích hoạt cảnh báo</h4>
              <label className="stf-form-field">
                <span>CPU vượt ngưỡng (%)</span>
                <input
                  type="number"
                  min="10"
                  max="100"
                  value={thresholds.cpuPercent}
                  onChange={(e) => setThresholds({ ...thresholds, cpuPercent: Number(e.target.value) })}
                />
              </label>
              <label className="stf-form-field">
                <span>RAM vượt ngưỡng (%)</span>
                <input
                  type="number"
                  min="10"
                  max="100"
                  value={thresholds.ramPercent}
                  onChange={(e) => setThresholds({ ...thresholds, ramPercent: Number(e.target.value) })}
                />
              </label>
              <label className="stf-form-field">
                <span>DB Connection Pool vượt ngưỡng (%)</span>
                <input
                  type="number"
                  min="10"
                  max="100"
                  value={thresholds.dbPoolPercent}
                  onChange={(e) => setThresholds({ ...thresholds, dbPoolPercent: Number(e.target.value) })}
                />
              </label>
              <label className="stf-form-field">
                <span>Số lỗi 5xx / phút lớn hơn</span>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={thresholds.errors5xxPerMin}
                  onChange={(e) => setThresholds({ ...thresholds, errors5xxPerMin: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="uc15-alert-col">
              <h4>2. Kênh nhận thông báo cảnh báo</h4>
              <label className="uc15-channel-row">
                <input
                  type="checkbox"
                  checked={Boolean(channels.emailEnabled)}
                  onChange={(e) => setChannels({ ...channels, emailEnabled: e.target.checked })}
                />
                <span>Email quản trị</span>
              </label>
              <input
                className="stf-search-input"
                type="email"
                value={channels.email}
                onChange={(e) => setChannels({ ...channels, email: e.target.value })}
                placeholder="admin@pcstore.vn"
              />

              <label className="uc15-channel-row">
                <input
                  type="checkbox"
                  checked={Boolean(channels.telegramEnabled)}
                  onChange={(e) => setChannels({ ...channels, telegramEnabled: e.target.checked })}
                />
                <span>Telegram Webhook / Bot URL</span>
              </label>
              <input
                className="stf-search-input"
                value={channels.telegramWebhook}
                onChange={(e) => setChannels({ ...channels, telegramWebhook: e.target.value })}
                placeholder="https://api.telegram.org/bot.../sendMessage"
              />

              <label className="uc15-channel-row">
                <input
                  type="checkbox"
                  checked={Boolean(channels.discordEnabled)}
                  onChange={(e) => setChannels({ ...channels, discordEnabled: e.target.checked })}
                />
                <span>Discord Webhook URL</span>
              </label>
              <input
                className="stf-search-input"
                value={channels.discordWebhook}
                onChange={(e) => setChannels({ ...channels, discordWebhook: e.target.value })}
                placeholder="https://discord.com/api/webhooks/..."
              />
            </div>
          </div>

          <div className="uc15-form-foot">
            <small>Gửi cảnh báo tự động cần dịch vụ thông báo được kết nối.</small>
            <button type="submit" className="stf-btn-primary" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu cấu hình cảnh báo"}
            </button>
          </div>
        </form>
      )}

      {/* ================= TAB 3: BACKUP/RESTORE & MAINTENANCE ================= */}
      {activeTab === "maintenance" && (
        <div className="uc15-maint-stack">
          {/* A. PostgreSQL Backup & Restore */}
          <section className="stf-card uc15-panel">
            <div className="uc15-panel-head">
              <div>
                <h3>A. Sao lưu &amp; Khôi phục Dữ liệu PostgreSQL (Backup &amp; Restore)</h3>
                <p>Bản ZIP gồm database.dump và ảnh sản phẩm đã tải lên. Khi khôi phục, dùng pg_restore cho database.dump rồi chép uploads/products vào thư mục ảnh của máy chủ. Bản .dump cũ chỉ chứa cơ sở dữ liệu.</p>
              </div>
              <div className="uc15-backup-actions">
                <button type="button" className="stf-btn-primary" disabled={busy} onClick={handleManualBackup}>
                  {busy ? "Đang sao lưu…" : "⬇ Khởi tạo Sao lưu ngay (Manual Backup)"}
                </button>
              </div>
            </div>

            {backups.length === 0 ? (
              <div className="stf-empty">Chưa có bản sao lưu nào. Bấm "Khởi tạo Sao lưu ngay" để tạo bản đầu tiên.</div>
            ) : (
              <div className="stf-table-wrap">
                <table className="stf-table">
                  <thead>
                    <tr>
                      <th>Tên file sao lưu</th>
                      <th>Kích thước</th>
                      <th>Thời gian tạo</th>
                      <th>Trạng thái</th>
                      <th className="stf-col-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backups.map((b) => (
                      <tr key={b.id}>
                        <td><span className="stf-code">{b.fileName}</span></td>
                        <td>{formatBytes(b.fileSize)}</td>
                        <td className="stf-cell-muted">{formatDateTime(b.createdAt)}</td>
                        <td><span className="stf-pill is-green">{b.status}</span></td>
                        <td className="stf-col-right">
                          <div className="stf-row-actions">
                            <button
                              type="button"
                              className="stf-btn-outline stf-btn-sm"
                              onClick={() => downloadSystemBackup(b.id, b.fileName).catch((error) => setToast({ type: "error", text: error.message }))}
                            >
                              Tải xuống
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* B. Clear Cache & Log Rotation */}
          <section className="stf-card uc15-panel">
            <div className="uc15-panel-head">
              <div>
                <h3>B. Dọn dẹp Bộ nhớ đệm &amp; Xoay vòng Nhật ký (Clear Cache &amp; Log Rotation)</h3>
                <p>Giải phóng RAM đệm và nén/xóa tệp log cũ hơn 30 ngày (giữ nguyên tính bất biến của Audit Log)</p>
              </div>
            </div>

            {cleanResult && (
              <div className="stf-toast-success" style={{ marginBottom: "14px" }}>
                Lần dọn dẹp gần nhất ({cleanResult.target}): đã giải phóng{" "}
                <strong>{cleanResult.freedRamKb} KB RAM</strong> và{" "}
                <strong>{cleanResult.freedDiskKb} KB dung lượng đĩa</strong>.
              </div>
            )}

            <div className="uc15-clean-grid">
              <div className="uc15-clean-card">
                <h4>Dọn dẹp bộ nhớ đệm (Clear Cache)</h4>
                <p>Giải phóng bộ nhớ đệm truy vấn &amp; thu gom rác RAM tức thì.</p>
                <button type="button" className="stf-btn-outline" disabled={busy} onClick={() => handleMaintenanceClean("CACHE")}>
                  Clear Cache ngay
                </button>
              </div>
              <div className="uc15-clean-card">
                <h4>Xoay vòng &amp; Dọn Log cũ (&gt; 30 ngày)</h4>
                <p>Dọn dẹp các tệp log vận hành quá hạn trên ổ đĩa để tối ưu lưu trữ.</p>
                <button type="button" className="stf-btn-outline" disabled={busy} onClick={() => handleMaintenanceClean("LOGS")}>
                  Xoay vòng Log cũ
                </button>
              </div>
              <div className="uc15-clean-card is-primary">
                <h4>Dọn dẹp toàn bộ (Cache &amp; Logs)</h4>
                <p>Chạy đồng thời Clear Cache và Log Rotation trong một thao tác.</p>
                <button type="button" className="stf-btn-primary" disabled={busy} onClick={() => handleMaintenanceClean("CACHE_AND_LOGS")}>
                  Dọn dẹp toàn bộ
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Modal: Log JSON Details */}
      {selectedLog && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "560px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Chi tiết Nhật ký Hệ thống</h2>
                <p>{formatDateTime(selectedLog.createdAt)}</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setSelectedLog(null)}>✕</button>
            </div>
            <div className="stf-modal-body">
              <pre className="uc15-json-pre">{JSON.stringify(selectedLog, null, 2)}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
