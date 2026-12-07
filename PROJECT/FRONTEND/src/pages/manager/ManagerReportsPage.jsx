import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  downloadBusinessReport,
  fetchAiAnalyticsReport,
  fetchBusinessDashboardReport,
} from "../../services/api.js";
import "./manager-reports.css";

const PERIODS = [
  { key: "DAY", label: "Hôm nay" },
  { key: "WEEK", label: "Tuần này" },
  { key: "MONTH", label: "Tháng này" },
  { key: "YEAR", label: "Năm nay" },
  { key: "CUSTOM", label: "Tùy chọn ngày" },
];

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)}₫`;
}

function formatGrowth(val) {
  const num = Number(val) || 0;
  return `${num > 0 ? "+" : ""}${num.toFixed(1)}%`;
}

export function ManagerReportsPage() {
  const [activeTab, setActiveTab] = useState("business"); // "business" | "ai"
  const [period, setPeriod] = useState("MONTH");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [dashboard, setDashboard] = useState(null);
  const [aiReport, setAiReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState("");
  const [toast, setToast] = useState({ type: "", text: "" });
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const hasReportPeriod = period !== "CUSTOM" || Boolean(fromDate && toDate);

  useEffect(() => {
    let current = true;
    if (!hasReportPeriod) {
      setLoading(false);
      setDashboard(null);
      setAiReport(null);
      return;
    }

    setLoading(true);
    setToast({ type: "", text: "" });
    const params = { period, from: fromDate, to: toDate };
    Promise.all([fetchBusinessDashboardReport(params), fetchAiAnalyticsReport(params)])
      .then(([dash, ai]) => {
        if (!current) return;
        setDashboard(dash);
        setAiReport(ai);
      })
      .catch((err) => {
        if (!current) return;
        setDashboard(null);
        setAiReport(null);
        setToast({ type: "error", text: err?.message || "Không thể tải dữ liệu báo cáo kinh doanh." });
      })
      .finally(() => { if (current) setLoading(false); });

    return () => { current = false; };
  }, [period, fromDate, toDate, hasReportPeriod]);

  function applyCustomDates(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = data.get("from");
    const to = data.get("to");
    if (from > to) {
      setToast({ type: "error", text: "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." });
      return;
    }
    setToast({ type: "", text: "" });
    setFromDate(from);
    setToDate(to);
  }

  async function handleExport(format) {
    setExporting(format);
    setToast({ type: "", text: "" });
    try {
      await downloadBusinessReport({ format, period, from: fromDate, to: toDate });
      setToast({
        type: "success",
        text: `Đã xuất báo cáo ${format === "PDF" ? "PDF (.pdf)" : "Excel (.xlsx)"} thành công.`,
      });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể xuất file báo cáo." });
    } finally {
      setExporting("");
    }
  }

  const series = dashboard?.revenueSeries || [];
  const maxBarRevenue = useMemo(
    () => Math.max(1, ...series.map((pt) => Number(pt.revenue) || 0)),
    [series],
  );
  const hoveredPoint = hoveredIdx !== null ? series[hoveredIdx] : null;

  const maxAov = Math.max(
    1,
    Number(aiReport?.aiAverageOrderValue) || 0,
    Number(aiReport?.regularAverageOrderValue) || 0,
  );

  return (
    <div className="uc13-page">
      {/* Header + 2 Main Tabs */}
      <div className="uc13-header">
        <div>
          <h2>Báo cáo Hoạt động Kinh doanh</h2>
          <p>Dữ liệu tài chính chuẩn từ đơn hàng đã hoàn tất (DELIVERED) &amp; phân tích chuyển đổi AI</p>
        </div>
        <div className="uc13-main-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "business"}
            className={activeTab === "business" ? "is-active" : ""}
            onClick={() => setActiveTab("business")}
          >
            Tổng quan Kinh doanh
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ai"}
            className={activeTab === "ai" ? "is-active" : ""}
            onClick={() => setActiveTab("ai")}
          >
            Phân tích hiệu quả tư vấn AI &amp; PC Builder
          </button>
        </div>
      </div>

      {/* Period Filter Pills & Export Buttons */}
      <div className="uc13-toolbar">
        <div className="uc13-period-group">
          {PERIODS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`uc13-period-pill ${period === item.key ? "is-active" : ""}`}
              onClick={() => setPeriod(item.key)}
            >
              {item.label}
            </button>
          ))}
          {period === "CUSTOM" && (
            <form className="uc13-custom-dates" onSubmit={applyCustomDates}>
              <input type="date" name="from" required defaultValue={fromDate} aria-label="Từ ngày" />
              <span>→</span>
              <input type="date" name="to" required defaultValue={toDate} aria-label="Đến ngày" />
              <button className="uc13-period-pill" type="submit">Áp dụng</button>
            </form>
          )}
        </div>

        <div className="uc13-export-group">
          <button
            type="button"
            className="uc13-btn-pdf"
            disabled={Boolean(exporting) || !hasReportPeriod || loading}
            onClick={() => handleExport("PDF")}
          >
            {exporting === "PDF" ? "Đang xuất…" : "📄 Xuất file PDF"}
          </button>
          <button
            type="button"
            className="uc13-btn-excel"
            disabled={Boolean(exporting) || !hasReportPeriod || loading}
            onClick={() => handleExport("EXCEL")}
          >
            {exporting === "EXCEL" ? "Đang xuất…" : "📊 Xuất file Excel báo cáo"}
          </button>
        </div>
      </div>

      {toast.text && (
        <div className={toast.type === "error" ? "stf-toast-error" : "stf-toast-success"}>
          {toast.text}
        </div>
      )}

      {/* ================= TAB 1: BUSINESS OVERVIEW ================= */}
      {activeTab === "business" ? (
        <>
          {/* 4 KPI Cards */}
          <section className="uc13-kpi-grid" aria-label="Chỉ số kinh doanh">
            <div className="uc13-kpi-card is-primary">
              <span className="uc13-kpi-label">Tổng doanh thu</span>
              <strong className="uc13-kpi-val is-red">
                {loading ? "…" : formatVnd(dashboard?.totalRevenue)}
              </strong>
              <span
                className={`uc13-growth ${
                  (dashboard?.revenueGrowthPercent ?? 0) >= 0 ? "is-up" : "is-down"
                }`}
              >
                {formatGrowth(dashboard?.revenueGrowthPercent)} so với kỳ trước
              </span>
            </div>

            <div className="uc13-kpi-card">
              <span className="uc13-kpi-label">Tổng đơn hàng (DELIVERED)</span>
              <strong className="uc13-kpi-val">
                {loading ? "…" : `${dashboard?.totalOrders ?? 0} đơn`}
              </strong>
              <span
                className={`uc13-growth ${
                  (dashboard?.ordersGrowthPercent ?? 0) >= 0 ? "is-up" : "is-down"
                }`}
              >
                {formatGrowth(dashboard?.ordersGrowthPercent)} so với kỳ trước
              </span>
            </div>

            <div className="uc13-kpi-card">
              <span className="uc13-kpi-label">Giá trị trung bình đơn (AOV)</span>
              <strong className="uc13-kpi-val">
                {loading ? "…" : formatVnd(dashboard?.averageOrderValue)}
              </strong>
              <span className="uc13-kpi-sub">Doanh thu / Tổng đơn hoàn tất</span>
            </div>

            <div className="uc13-kpi-card">
              <div className="uc13-kpi-top-row">
                <span className="uc13-kpi-label">Cảnh báo tồn kho thấp</span>
                {(dashboard?.lowStockCount ?? 0) > 0 && (
                  <span className="stf-pill is-red">Cần nhập gấp</span>
                )}
              </div>
              <strong className="uc13-kpi-val">
                {loading ? "…" : `${dashboard?.lowStockCount ?? 0} SKU`}
              </strong>
              <span className="uc13-kpi-sub">Linh kiện có tồn kho ≤ 5 sản phẩm</span>
            </div>
          </section>

          {/* Middle 12-Col Row (8 Chart + 4 Low Stock) */}
          <section className="uc13-mid-grid">
            <div className="stf-card uc13-panel">
              <div className="uc13-panel-head">
                <div>
                  <h3>Biểu đồ Doanh thu theo thời gian</h3>
                  <p>Rê chuột lên từng cột để xem chính xác doanh thu VND và số đơn hàng</p>
                </div>
                {hoveredPoint && (
                  <div className="uc13-tooltip-pill">
                    <strong>{hoveredPoint.label}:</strong> {formatVnd(hoveredPoint.revenue)} ({hoveredPoint.orders} đơn)
                  </div>
                )}
              </div>

              {loading ? (
                <div className="stf-empty">Đang tải biểu đồ doanh thu…</div>
              ) : !dashboard?.hasData ? (
                <div className="uc13-no-data">
                  <strong>Không có dữ liệu trong khoảng thời gian đã chọn</strong>
                  <span>Toàn bộ chỉ số đã được đưa về 0. Hãy chọn kỳ báo cáo khác (VD: Tháng này / Năm nay).</span>
                </div>
              ) : (
                <div className="uc13-chart-box">
                  <div className="uc13-bars-wrap">
                    {series.map((pt, idx) => {
                      const heightPct = Math.max(4, Math.round((pt.revenue / maxBarRevenue) * 100));
                      return (
                        <div
                          key={`${pt.label}-${idx}`}
                          className={`uc13-bar-col ${hoveredIdx === idx ? "is-hovered" : ""}`}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        >
                          <div className="uc13-bar-track">
                            <div
                              className="uc13-bar-fill"
                              style={{ height: `${pt.revenue > 0 ? heightPct : 2}%` }}
                            />
                          </div>
                          <span className="uc13-bar-label">{pt.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="stf-card uc13-panel">
              <div className="uc13-panel-head">
                <div>
                  <h3>Cảnh báo Tồn kho (≤ 5)</h3>
                  <p>Linh kiện cần bổ sung sớm</p>
                </div>
              </div>

              {(dashboard?.lowStockProducts || []).length === 0 ? (
                <div className="stf-empty">Tồn kho ổn định — không có linh kiện nào ≤ 5.</div>
              ) : (
                <ul className="uc13-lowstock-list">
                  {dashboard.lowStockProducts.slice(0, 6).map((item) => (
                    <li key={item.id}>
                      <div className="uc13-low-info">
                        <strong>{item.name}</strong>
                        <small>SKU: {item.sku}</small>
                      </div>
                      <div className="uc13-low-right">
                        <span className={`stf-pill ${item.stockQuantity <= 2 ? "is-red" : "is-amber"}`}>
                          Còn {item.stockQuantity} cái
                        </span>
                        <Link to={`/manager/products/${encodeURIComponent(item.id)}/edit`} className="stf-link-btn">
                          Cập nhật kho
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <Link to="/manager/products?lowStock=1" className="uc13-view-all-link">
                Xem toàn bộ danh sách tồn kho thấp ›
              </Link>
            </div>
          </section>

          {/* Bottom: Top 10 Best-Selling Products */}
          <section className="stf-card uc13-panel">
            <div className="uc13-panel-head">
              <div>
                <h3>Top 10 Linh kiện &amp; Cấu hình PC Bán chạy nhất</h3>
                <p>Xếp hạng theo số lượng đã giao thành công và tỷ trọng đóng góp doanh thu</p>
              </div>
            </div>

            {(dashboard?.topProducts || []).length === 0 ? (
              <div className="stf-empty">Không có dữ liệu sản phẩm bán chạy trong khoảng thời gian đã chọn.</div>
            ) : (
              <div className="stf-table-wrap">
                <table className="stf-table">
                  <thead>
                    <tr>
                      <th>Xếp hạng</th>
                      <th>Mã SKU</th>
                      <th>Tên sản phẩm</th>
                      <th>Danh mục</th>
                      <th>Đã bán</th>
                      <th>Doanh thu</th>
                      <th>Tỷ trọng đóng góp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.topProducts.map((prod) => (
                      <tr key={prod.id}>
                        <td>
                          <span className={`uc13-rank-badge ${prod.rank <= 3 ? "is-top3" : ""}`}>
                            Top {prod.rank}
                          </span>
                        </td>
                        <td><span className="stf-sku">{prod.sku}</span></td>
                        <td className="stf-cell-main">{prod.name}</td>
                        <td><span className="stf-cat-chip">{prod.category}</span></td>
                        <td><strong>{prod.totalSold}</strong></td>
                        <td className="stf-price">{formatVnd(prod.revenue)}</td>
                        <td>
                          <div className="uc13-share-cell">
                            <div className="uc13-share-bar">
                              <div style={{ width: `${Math.min(100, prod.sharePercent)}%` }} />
                            </div>
                            <span>{prod.sharePercent.toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        /* ================= TAB 2: AI & PC BUILDER ANALYTICS ================= */
        <>
          <section className="uc13-kpi-grid" aria-label="KPI chuyển đổi AI">
            <div className="uc13-kpi-card">
              <span className="uc13-kpi-label">Tổng phiên tư vấn AI</span>
              <strong className="uc13-kpi-val">{loading ? "…" : aiReport?.totalAiSessions ?? 0}</strong>
              <span className="uc13-kpi-sub">
                + {aiReport?.pcBuildSessions ?? 0} phiên dựng cấu hình PC Builder
              </span>
            </div>

            <div className="uc13-kpi-card">
              <span className="uc13-kpi-label">Đơn hàng chuyển đổi từ AI/Build PC</span>
              <strong className="uc13-kpi-val">{loading ? "…" : `${aiReport?.aiOrders ?? 0} đơn`}</strong>
              <span className="uc13-kpi-sub">Ghi nhận qua converted_order_id</span>
            </div>

            <div className="uc13-kpi-card is-primary">
              <span className="uc13-kpi-label">Tỷ lệ chuyển đổi (Conversion Rate)</span>
              <strong className="uc13-kpi-val is-red">
                {loading ? "…" : `${aiReport?.conversionRatePercent ?? 0}%`}
              </strong>
              <span className="uc13-kpi-sub">(ai_orders / total_ai_sessions) × 100</span>
            </div>

            <div className="uc13-kpi-card">
              <span className="uc13-kpi-label">Doanh thu tạo ra từ AI</span>
              <strong className="uc13-kpi-val is-red">
                {loading ? "…" : formatVnd(aiReport?.aiRevenue)}
              </strong>
              <span className="uc13-kpi-sub">Tổng giá trị đơn chuyển đổi từ AI</span>
            </div>
          </section>

          <section className="uc13-ai-charts-grid">
            {/* Conversion Funnel */}
            <div className="stf-card uc13-panel">
              <div className="uc13-panel-head">
                <div>
                  <h3>Phễu chuyển đổi AI Chatbot &amp; PC Builder</h3>
                  <p>Hành trình từ lúc tương tác tư vấn đến hoàn tất đơn hàng</p>
                </div>
              </div>
              <div className="uc13-funnel-list">
                {(aiReport?.funnel || []).map((stage, idx) => (
                  <div key={idx} className="uc13-funnel-row">
                    <div className="uc13-funnel-meta">
                      <strong>{stage.label}</strong>
                      <span>
                        <strong>{stage.count}</strong> ({stage.percent}%)
                      </span>
                    </div>
                    <div className="uc13-funnel-track">
                      <div
                        className={`uc13-funnel-fill step-${idx + 1}`}
                        style={{ width: `${Math.max(stage.count > 0 ? 6 : 0, stage.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* AOV Comparison */}
            <div className="stf-card uc13-panel">
              <div className="uc13-panel-head">
                <div>
                  <h3>So sánh Giá trị đơn hàng trung bình (AOV)</h3>
                  <p>Đơn có tư vấn AI / PC Builder so với đơn mua lẻ thông thường</p>
                </div>
              </div>
              <div className="uc13-aov-compare">
                <div className="uc13-aov-item">
                  <div className="uc13-funnel-meta">
                    <strong>Đơn từ AI Chatbot / PC Builder</strong>
                    <strong className="stf-price">{formatVnd(aiReport?.aiAverageOrderValue)}</strong>
                  </div>
                  <div className="uc13-funnel-track">
                    <div
                      className="uc13-funnel-fill step-1"
                      style={{
                        width: `${Math.round(((aiReport?.aiAverageOrderValue || 0) / maxAov) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="uc13-aov-item">
                  <div className="uc13-funnel-meta">
                    <strong>Đơn mua lẻ thông thường</strong>
                    <strong>{formatVnd(aiReport?.regularAverageOrderValue)}</strong>
                  </div>
                  <div className="uc13-funnel-track">
                    <div
                      className="uc13-funnel-fill is-gray"
                      style={{
                        width: `${Math.round(((aiReport?.regularAverageOrderValue || 0) / maxAov) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
