import { dispatchGhn, confirmBankReceipt } from "../../services/api.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  createStaffOrder,
  fetchOrderAuditLogs,
  fetchProducts,
  triageOrderWithGemini,
  updateStaffOrderStatus,
} from "../../services/api.js";
import { useStaffWorkspace } from "./StaffLayout.jsx";

const STATUS_TABS = [
  { key: "all", label: "Tất cả", match: null },
  { key: "pending", label: "Chờ xác nhận", match: "Chờ xác nhận" },
  { key: "processing", label: "Đã xác nhận / Đang đóng gói", match: "Đang xử lý" },
  { key: "shipping", label: "Đang giao hàng", match: "Đang giao" },
  { key: "delivered", label: "Hoàn thành", match: "Hoàn thành" },
  { key: "cancelled", label: "Đã hủy", match: "Đã hủy" },
];

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)}₫`;
}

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

function getStatusBadgeClass(status) {
  switch (status) {
    case "Chờ xác nhận":
      return "is-amber";
    case "Đang xử lý":
      return "is-blue";
    case "Đang giao":
      return "is-purple";
    case "Hoàn thành":
      return "is-green";
    case "Đã hủy":
      return "is-gray";
    default:
      return "is-gray";
  }
}

export function StaffOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { orders, loading, updateOrderLocal, refreshData } = useStaffWorkspace();

  const [statusTab, setStatusTab] = useState(searchParams.get("status") || "all");
  const [search, setSearch] = useState(searchParams.get("q") || "");
  const [dateFilter, setDateFilter] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(searchParams.get("order") || null);

  const [busy, setBusy] = useState(false);
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  // UC09: Gemini AI Triage & Audit Trail state
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageData, setTriageData] = useState(null);
  const [triageError, setTriageError] = useState("");
  const [copiedReply, setCopiedReply] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);

  // UC09: Create / Receive Order modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [createForm, setCreateForm] = useState({
    customerName: "",
    phone: "",
    email: "",
    address: "",
    note: "",
    paymentMethod: "cod",
    productId: "",
    quantity: 1,
  });
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    const q = searchParams.get("q");
    if (q !== null) setSearch(q);
    const st = searchParams.get("status");
    if (st && STATUS_TABS.some((tab) => tab.key === st)) {
      setStatusTab(st);
    }
    const orderParam = searchParams.get("order");
    if (orderParam) setSelectedOrderId(orderParam);
  }, [searchParams]);

  const countsByTab = useMemo(() => {
    const map = { all: orders.length };
    for (const tab of STATUS_TABS) {
      if (tab.match) {
        map[tab.key] = orders.filter((o) => o.status === tab.match).length;
      }
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const activeTab = STATUS_TABS.find((t) => t.key === statusTab);
    const needle = search.trim().toLowerCase();

    return orders.filter((order) => {
      if (activeTab?.match && order.status !== activeTab.match) {
        return false;
      }
      if (dateFilter) {
        const d = new Date(order.createdAt);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        if (`${yyyy}-${mm}-${dd}` !== dateFilter) {
          return false;
        }
      }
      if (needle) {
        const hay = `${order.orderCode} ${order.id} ${order.customerName} ${order.phone} ${order.email || ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [orders, statusTab, search, dateFilter]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  function openOrderModal(orderId) {
    setSelectedOrderId(orderId);
    setShowCancelForm(false);
    setCancelReason("");
    setFeedback({ type: "", text: "" });
    setTriageData(null);
    setTriageError("");
    setAuditLogs([]);
    fetchOrderAuditLogs(orderId)
      .then((logs) => setAuditLogs(Array.isArray(logs) ? logs : []))
      .catch(() => setAuditLogs([]));
  }

  async function handleRunAiTriage(orderId) {
    setTriageLoading(true);
    setTriageError("");
    try {
      const result = await triageOrderWithGemini(orderId);
      setTriageData(result);
    } catch (err) {
      setTriageError(err?.message || "Không thể gọi Gemini AI phân tích đơn hàng.");
    } finally {
      setTriageLoading(false);
    }
  }

  async function openCreateOrderModal() {
    setCreateError("");
    setCreateOpen(true);
    if (catalogProducts.length === 0) {
      try {
        const res = await fetchProducts({ pageSize: 100 });
        const list = (res?.items || []).filter((p) => p.inStock > 0);
        setCatalogProducts(list);
        if (list[0]) {
          setCreateForm((prev) => ({ ...prev, productId: prev.productId || list[0].id }));
        }
      } catch {
        setCreateError("Không thể tải danh sách sản phẩm từ kho.");
      }
    }
  }

  const counterRequest = useRef(null);
  async function handleCreateOrderSubmit(event) {
    event.preventDefault();
    setCreateError("");
    if (!createForm.productId) {
      setCreateError("Vui lòng chọn ít nhất 1 sản phẩm.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        customerName: createForm.customerName.trim(),
        phone: createForm.phone.trim(),
        email: createForm.email.trim() || null,
        address: createForm.address.trim(),
        note: createForm.note.trim() || null,
        paymentMethod: createForm.paymentMethod,
        items: [{ productId: createForm.productId, quantity: Number(createForm.quantity) || 1 }],
      };
      const signature = JSON.stringify(payload);
      if (counterRequest.current?.signature !== signature) counterRequest.current = { signature, id: crypto.randomUUID() };
      const created = await createStaffOrder({ ...payload, requestId: counterRequest.current.id });
      counterRequest.current = null;
      setCreateOpen(false);
      setCreateForm((prev) => ({ ...prev, customerName: "", phone: "", email: "", address: "", note: "", quantity: 1 }));
      await refreshData({ silent: true });
      if (created?.id) openOrderModal(created.id);
    } catch (err) {
      setCreateError(err?.message || "Không thể tiếp nhận đơn hàng mới.");
    } finally {
      setBusy(false);
    }
  }

  function closeOrderModal() {
    setSelectedOrderId(null);
    setTrackingCode("");
    setShowCancelForm(false);
    setCancelReason("");
    if (searchParams.get("order")) {
      const next = new URLSearchParams(searchParams);
      next.delete("order");
      setSearchParams(next, { replace: true });
    }
  }

  async function handleTransition(order, nextStatus, reason = null) {
    if (nextStatus === "Đã hủy" && !reason?.trim()) {
      setFeedback({ type: "error", text: "Vui lòng nhập lý do hủy đơn hàng." });
      return;
    }
    setBusy(true);
    setFeedback({ type: "", text: "" });
    try {
      if (order.shippingMethod === "ghn" && nextStatus === "Đang giao") {
        const waybill = await dispatchGhn(order.id);
        await refreshData({silent:true});
        setFeedback({type:"success",text:`Đã tạo vận đơn GHN ${waybill.trackingCode}.`});
        return;
      }
      const updated = await updateStaffOrderStatus(order.id, nextStatus, reason, nextStatus === "Đang giao" ? trackingCode.trim() || null : null);
      setTrackingCode("");
      updateOrderLocal(updated);
      setShowCancelForm(false);
      setCancelReason("");
      setFeedback({
        type: "success",
        text: `Đơn ${order.orderCode} đã cập nhật sang trạng thái "${updated.status}".`,
      });
      fetchOrderAuditLogs(order.id)
        .then((logs) => setAuditLogs(Array.isArray(logs) ? logs : []))
        .catch(() => {});
    } catch (err) {
      setFeedback({
        type: "error",
        text: err?.message || "Không thể cập nhật trạng thái đơn hàng.",
      });
    } finally {
      setBusy(false);
    }
  }

  function handlePrintSlip() {
    window.print();
  }

  function handleExportOrdersExcel() {
    const header = ["MaDon", "KhachHang", "SDT", "NgayDat", "TrangThai", "ThanhToan", "TongTien"];
    const rows = filteredOrders.map((o) => [
      o.id || "",
      o.customerName || o.customer?.name || "",
      o.phone || o.customer?.phone || "",
      o.createdAt || o.date || "",
      o.status || "",
      o.paymentMethod || "",
      Number(o.total || 0),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pcstore-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="stf-page">
      <div className="stf-card">
        <div className="stf-tabs" role="tablist" aria-label="Lọc trạng thái đơn hàng">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusTab === tab.key}
              className={`stf-tab ${statusTab === tab.key ? "is-active" : ""}`}
              onClick={() => setStatusTab(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="stf-tab-count">{countsByTab[tab.key] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className="stf-filter-bar">
          <div className="stf-input-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo mã đơn (#DH...), tên khách hàng, số điện thoại..."
            />
          </div>
          <div className="stf-filter-controls">
            <input
              type="date"
              className="stf-date-input"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Lọc theo ngày đặt"
            />
            <button
              type="button"
              className="stf-btn-ghost"
              onClick={handleExportOrdersExcel}
            >
              📊 Xuất Excel
            </button>
            <button
              type="button"
              className="stf-btn-primary"
              onClick={openCreateOrderModal}
            >
              + Tiếp nhận đơn mới
            </button>
            {(search || dateFilter || statusTab !== "all") && (
              <button
                type="button"
                className="stf-btn-ghost"
                onClick={() => {
                  setSearch("");
                  setDateFilter("");
                  setStatusTab("all");
                  setSearchParams({}, { replace: true });
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="stf-empty">Đang tải danh sách đơn hàng…</div>
        ) : filteredOrders.length === 0 ? (
          <div className="stf-empty">Không tìm thấy đơn hàng nào khớp bộ lọc hiện tại.</div>
        ) : (
          <div className="stf-table-wrap">
            <table className="stf-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Thời gian đặt</th>
                  <th>Tổng tiền</th>
                  <th>Thanh toán</th>
                  <th>Trạng thái</th>
                  <th className="stf-col-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <span className="stf-code">{order.orderCode}</span>
                      <div className="stf-cell-sub">{order.items?.length || 0} sản phẩm</div>
                    </td>
                    <td>
                      <div className="stf-cell-main">{order.customerName}</div>
                      <div className="stf-cell-sub">{order.phone}</div>
                    </td>
                    <td className="stf-cell-muted">{formatDateTime(order.createdAt)}</td>
                    <td className="stf-price">{formatVnd(order.total)}</td>
                    <td className="stf-cell-muted">{order.paymentMethod || "COD"}</td>
                    <td>
                      <span className={`stf-pill ${getStatusBadgeClass(order.status)}`}>
                        {order.status}
                      </span>
                    </td>
                    <td className="stf-col-right">
                      <button
                        type="button"
                        className="stf-btn-outline stf-btn-sm"
                        onClick={() => openOrderModal(order.id)}
                      >
                        Xử lý / Chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedOrder && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="stf-order-modal-title">
          <div className="stf-modal">
            <div className="stf-modal-head no-print">
              <div>
                <h2 id="stf-order-modal-title">
                  Chi tiết đơn hàng <span className="stf-code">{selectedOrder.orderCode}</span>
                </h2>
                <p>Đặt lúc {formatDateTime(selectedOrder.createdAt)}</p>
              </div>
              <div className="stf-modal-head-right">
                <span className={`stf-pill ${getStatusBadgeClass(selectedOrder.status)}`}>
                  {selectedOrder.status}
                </span>
                <button
                  type="button"
                  className="stf-modal-close"
                  onClick={closeOrderModal}
                  aria-label="Đóng"
                >
                  ✕
                </button>
              </div>
            </div>

            {feedback.text && (
              <div
                className={`no-print ${
                  feedback.type === "error" ? "stf-toast-error" : "stf-toast-success"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="stf-modal-body stf-print-slip">
              <div className="stf-print-header">
                <div>
                  <strong>PCSTORE.VN — PHIẾU GIAO HÀNG &amp; HÓA ĐƠN BÁN LẺ</strong>
                  <div>Mã đơn: {selectedOrder.orderCode} • Ngày đặt: {formatDateTime(selectedOrder.createdAt)}</div>
                </div>
                <div>Trạng thái: {selectedOrder.status}</div>
              </div>

              <div className="stf-order-info-grid">
                <div className="stf-info-box">
                  <h3>Thông tin người nhận</h3>
                  <p><strong>Họ tên:</strong> {selectedOrder.customerName}</p>
                  <p><strong>Điện thoại:</strong> {selectedOrder.phone}</p>
                  {selectedOrder.email && <p><strong>Email:</strong> {selectedOrder.email}</p>}
                  <p><strong>Địa chỉ:</strong> {selectedOrder.address}</p>
                  {selectedOrder.parcelDescription && <p><strong>Kiện khai với GHN:</strong> {selectedOrder.parcelDescription}</p>}
                  {selectedOrder.trackingCode && <p><strong>Mã vận đơn:</strong> {selectedOrder.trackingCode}</p>}
                  {selectedOrder.shippingMethod && <p><strong>Hình thức nhận hàng:</strong> {{ ghn:"Giao Hàng Nhanh (GHN)", showroom: "Nhận tại showroom", express: "Giao hỏa tốc", standard: "Giao tiêu chuẩn" }[selectedOrder.shippingMethod]}</p>}
                </div>
                <div className="stf-info-box">
                  <h3>Thanh toán &amp; Ghi chú</h3>
                  <p><strong>Phương thức:</strong> {selectedOrder.paymentMethod || "COD"}</p>
                  {selectedOrder.status === "Đã hủy" && selectedOrder.paymentStatus === "success" && <p role="status">Đã nhận tiền sau khi hủy. Cần đối soát hoàn tiền.</p>}
                  {selectedOrder.paymentMethod === "vietqr" && <div>
                    <p>Nội dung chuyển khoản: <strong>{selectedOrder.transferMemo}</strong></p>
                    {selectedOrder.paymentStatus === "success" ? <strong>Đã đối soát tiền vào</strong> : selectedOrder.status === "Chờ xác nhận" && <form key={selectedOrder.id} onSubmit={async event => {
                      event.preventDefault();
                      const fields = new FormData(event.currentTarget);
                      setBusy(true);
                      try {
                        await confirmBankReceipt(selectedOrder.id,fields.get("reference"),Number(fields.get("received")),selectedOrder.paymentMethod);
                        await refreshData({silent:true});
                        setFeedback({type:"success", text:"Đã xác nhận tiền vào theo sao kê."});
                      } catch (error) {setFeedback({type:"error",text:error.message});}
                      finally {setBusy(false);}
                    }}>
                      <label>Mã giao dịch trên sao kê <input name="reference" required maxLength={80}/></label>
                      <label>Số tiền thực nhận (₫) <input type="number" name="received" min="1" step="1" required/></label>
                      <button type="submit" disabled={busy}>Xác nhận đã nhận tiền theo sao kê</button>
                    </form>}
                  </div>}
                  {selectedOrder.promotionCode && (
                    <p><strong>Mã giảm giá:</strong> {selectedOrder.promotionCode} (-{formatVnd(selectedOrder.discountAmount)})</p>
                  )}
                  <p><strong>Ghi chú khách:</strong> {selectedOrder.note || "Không có ghi chú"}</p>
                  {selectedOrder.cancellationReason && (
                    <p className="stf-cancel-note">
                      <strong>Lý do hủy:</strong> {selectedOrder.cancellationReason}
                    </p>
                  )}
                </div>
              </div>

              <div className="stf-order-items">
                <h3>Danh sách sản phẩm / Linh kiện ({selectedOrder.items?.length || 0})</h3>
                <div className="stf-table-wrap">
                  <table className="stf-table">
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Sản phẩm</th>
                        <th>Đơn giá</th>
                        <th>SL</th>
                        <th className="no-print">Tồn kho hiện tại</th>
                        <th className="stf-col-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedOrder.items || []).map((item, idx) => (
                        <tr key={`${item.productId}-${idx}`}>
                          <td><span className="stf-sku">{item.sku}</span></td>
                          <td className="stf-cell-main">{item.productName}</td>
                          <td>{formatVnd(item.unitPrice)}</td>
                          <td>×{item.quantity}</td>
                          <td className="no-print">
                            <span
                              className={`stf-pill ${
                                item.inStock <= 0
                                  ? "is-gray"
                                  : item.inStock < 5
                                    ? "is-red"
                                    : "is-green"
                              }`}
                            >
                              {item.inStock <= 0 ? "Hết kho (0)" : `Còn ${item.inStock}`}
                            </span>
                          </td>
                          <td className="stf-col-right stf-price">
                            {formatVnd(item.unitPrice * item.quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="stf-order-total-row">
                  <span>Tổng thanh toán:</span>
                  <strong>{formatVnd(selectedOrder.total)}</strong>
                </div>
              </div>

              {/* UC09: Gemini AI Order Triage & Assistant */}
              <div className="stf-ai-box no-print">
                <div className="stf-ai-box-head">
                  <div>
                    <h3>✦ Trợ lý Gemini AI phân tích &amp; xử lý đơn</h3>
                    <small>Tóm tắt ghi chú, đánh giá rủi ro &amp; soạn tin nhắn phản hồi khách</small>
                  </div>
                  <button
                    type="button"
                    className="stf-btn-primary stf-btn-sm"
                    disabled={triageLoading}
                    onClick={() => handleRunAiTriage(selectedOrder.id)}
                  >
                    {triageLoading ? "Đang phân tích…" : "Phân tích đơn bằng AI"}
                  </button>
                </div>

                {triageError && <div className="stf-toast-error">{triageError}</div>}

                {triageData && (
                  <div className="stf-ai-triage-body">
                    {triageData.fallbackNotice && (
                      <div className="stf-ai-fallback-note">{triageData.fallbackNotice}</div>
                    )}
                    <div className="stf-ai-triage-row">
                      <span
                        className={`stf-pill ${
                          triageData.riskLevel === "HIGH"
                            ? "is-red"
                            : triageData.riskLevel === "MEDIUM"
                              ? "is-amber"
                              : "is-green"
                        }`}
                      >
                        Rủi ro: {triageData.riskLevel}
                      </span>
                      <span className="stf-cell-sub">{triageData.provider}</span>
                    </div>
                    <p><strong>Lý do đánh giá:</strong> {triageData.riskReason}</p>
                    <p><strong>Tóm tắt ghi chú:</strong> {triageData.customerNoteSummary}</p>
                    <p><strong>Hành động gợi ý:</strong> {triageData.recommendedNextStep}</p>
                    <div className="stf-ai-reply-box">
                      <div className="stf-ai-reply-head">
                        <strong>Mẫu tin nhắn gửi khách hàng</strong>
                        <button
                          type="button"
                          className="stf-btn-outline stf-btn-sm"
                          onClick={() => {
                            navigator.clipboard?.writeText(triageData.suggestedCustomerMessage).catch(() => {});
                            setCopiedReply(true);
                            setTimeout(() => setCopiedReply(false), 1800);
                          }}
                        >
                          {copiedReply ? "Đã chép ✓" : "Sao chép"}
                        </button>
                      </div>
                      <p>{triageData.suggestedCustomerMessage}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* UC09: Order Audit Trail */}
              {auditLogs.length > 0 && (
                <div className="stf-audit-box no-print">
                  <h3>Lịch sử xử lý (Audit Trail)</h3>
                  <ul>
                    {auditLogs.map((log) => (
                      <li key={log.id}>
                        <span className="stf-cell-sub">{formatDateTime(log.createdAt)}</span>
                        <span>{log.action}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {showCancelForm && (
                <div className="stf-cancel-box no-print">
                  <label htmlFor="stf-cancel-reason">Lý do hủy đơn hàng (bắt buộc):</label>
                  <textarea
                    id="stf-cancel-reason"
                    rows="2"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="VD: Khách đổi ý, không liên hệ được sau 3 lần gọi, sai địa chỉ..."
                  />
                  <div className="stf-cancel-actions">
                    <button
                      type="button"
                      className="stf-btn-danger"
                      disabled={busy}
                      onClick={() => handleTransition(selectedOrder, "Đã hủy", cancelReason)}
                    >
                      {busy ? "Đang hủy…" : "Xác nhận hủy đơn & hoàn kho"}
                    </button>
                    <button
                      type="button"
                      className="stf-btn-ghost"
                      disabled={busy}
                      onClick={() => setShowCancelForm(false)}
                    >
                      Quay lại
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="stf-modal-foot no-print">
              <button type="button" className="stf-btn-outline" onClick={handlePrintSlip}>
                In phiếu giao hàng / Hóa đơn
              </button>

              <div className="stf-workflow-actions">
                {selectedOrder.status === "Chờ xác nhận" && (
                  <>
                    <button
                      type="button"
                      className="stf-btn-danger-outline"
                      disabled={busy}
                      onClick={() => setShowCancelForm((v) => !v)}
                    >
                      Hủy đơn
                    </button>
                    <button
                      type="button"
                      className="stf-btn-primary"
                      disabled={busy}
                      onClick={() => handleTransition(selectedOrder, "Đang xử lý")}
                    >
                      {busy ? "Đang cập nhật…" : "Xác nhận đơn"}
                    </button>
                  </>
                )}

                {selectedOrder.status === "Đang xử lý" && (
                  <>
                    {!["ghn","showroom"].includes(selectedOrder.shippingMethod) && (
                      <label className="stf-form-field">
                        <span>Mã vận đơn (tùy chọn)</span>
                        <input maxLength={100} value={trackingCode} onChange={(event) => setTrackingCode(event.target.value)} />
                      </label>
                    )}
                    <button
                      type="button"
                      className="stf-btn-danger-outline"
                      disabled={busy}
                      onClick={() => setShowCancelForm((v) => !v)}
                    >
                      Hủy đơn
                    </button>
                    <button
                      type="button"
                      className="stf-btn-primary"
                      disabled={busy}
                      onClick={() => handleTransition(selectedOrder, "Đang giao")}
                    >
                      {busy ? "Đang cập nhật…" : selectedOrder.shippingMethod === "showroom" ? "Sẵn sàng nhận tại showroom" : selectedOrder.shippingMethod === "ghn" ? "Tạo vận đơn GHN" : "Chuyển giao vận chuyển"}
                    </button>
                  </>
                )}

                {selectedOrder.status === "Đang giao" && (
                  <button
                    type="button"
                    className="stf-btn-success"
                    disabled={busy}
                    onClick={() => handleTransition(selectedOrder, "Hoàn thành")}
                  >
                    {busy ? "Đang cập nhật…" : selectedOrder.shippingMethod === "showroom" ? "Xác nhận khách đã nhận" : "Xác nhận đã giao thành công"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {createOpen && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="stf-create-order-title">
          <div className="stf-modal" style={{ maxWidth: "600px" }}>
            <div className="stf-modal-head">
              <div>
                <h2 id="stf-create-order-title">Tiếp nhận đơn hàng mới (UC09)</h2>
                <p>Hệ thống tự động kiểm tra tồn kho, tính tổng tiền &amp; ghi nhận Audit Trail</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setCreateOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleCreateOrderSubmit} className="stf-modal-body">
              {createError && <div className="stf-toast-error">{createError}</div>}
              <div className="stf-order-info-grid">
                <label className="stf-form-field">
                  <span>Họ tên khách hàng *</span>
                  <input required value={createForm.customerName} onChange={(e) => setCreateForm({ ...createForm, customerName: e.target.value })} placeholder="Nguyễn Văn A" />
                </label>
                <label className="stf-form-field">
                  <span>Số điện thoại (10 số VN) *</span>
                  <input required value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="0987654321" />
                </label>
              </div>
              <label className="stf-form-field">
                <span>Địa chỉ giao hàng *</span>
                <input required value={createForm.address} onChange={(e) => setCreateForm({ ...createForm, address: e.target.value })} placeholder="Số nhà, đường, quận/huyện, tỉnh/thành..." />
              </label>
              <div className="stf-order-info-grid">
                <label className="stf-form-field">
                  <span>Sản phẩm / Linh kiện *</span>
                  <select value={createForm.productId} onChange={(e) => setCreateForm({ ...createForm, productId: e.target.value })}>
                    {catalogProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatVnd(p.price)} (Tồn: {p.inStock})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="stf-form-field">
                  <span>Số lượng &amp; Thanh toán</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input type="number" min="1" max="20" style={{ width: "76px" }} value={createForm.quantity} onChange={(e) => setCreateForm({ ...createForm, quantity: e.target.value })} />
                    <select style={{ flex: 1 }} value={createForm.paymentMethod} onChange={(e) => setCreateForm({ ...createForm, paymentMethod: e.target.value })}>
                      <option value="cod">COD</option>
                      <option value="bank">Chuyển khoản QR</option>
                    </select>
                  </div>
                </label>
              </div>
              <label className="stf-form-field">
                <span>Ghi chú / Yêu cầu đặc biệt của khách</span>
                <textarea rows="2" value={createForm.note} onChange={(e) => setCreateForm({ ...createForm, note: e.target.value })} placeholder="VD: Lắp sẵn vào case, cài Windows, giao gấp trong ngày..." />
              </label>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent", borderTop: "1px solid #e5e7eb" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setCreateOpen(false)}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={busy}>
                  {busy ? "Đang tạo đơn…" : "Tạo & Giữ tồn kho"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
