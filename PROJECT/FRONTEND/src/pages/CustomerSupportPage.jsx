import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  createSupportTicketV1,
  closeMySupportTicket,
  downloadSupportAttachment,
  fetchMyOrders,
  fetchMySupportTickets,
  sendCustomerTicketMessage,
} from "../services/api.js";
import "./customer-support.css";

const ISSUE_TYPES = [
  "Tư vấn kỹ thuật",
  "Hỏi tiến độ đơn hàng",
  "Khiếu nại / Đổi trả",
];

function formatTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

function ticketCode(id) {
  return `#TK-${String(id || "").replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

export function CustomerSupportPage() {
  const [searchParams] = useSearchParams();
  const initialOrderId = searchParams.get("orderId") || "";

  const [tickets, setTickets] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(Boolean(initialOrderId));

  const [issueType, setIssueType] = useState(
    initialOrderId ? "Khiếu nại / Đổi trả" : ISSUE_TYPES[0],
  );
  const [orderId, setOrderId] = useState(initialOrderId);
  const [messageText, setMessageText] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [attachmentError, setAttachmentError] = useState("");

  const [chatReply, setChatReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState({ type: "", text: "" });

  const loadTickets = useCallback(async (isInitial = false) => {
    try {
      const list = await fetchMySupportTickets();
      const safe = Array.isArray(list) ? list : [];
      setTickets(safe);
      setLoadError("");
      setSelectedId((prev) => (prev || showCreateForm ? prev : safe[0]?.id || null));
    } catch (err) {
      if (isInitial) {
        setLoadError(err?.message || "Không thể tải danh sách phiếu hỗ trợ.");
      }
    } finally {
      if (isInitial) setInitialLoading(false);
    }
  }, [showCreateForm]);

  useEffect(() => {
    loadTickets(true);
    fetchMyOrders({ pageSize: 20 })
      .then((res) => setOrders(Array.isArray(res?.items) ? res.items : []))
      .catch(() => {});
  }, []);

  // Real-time polling fallback every 5s for Staff replies
  useEffect(() => {
    const timer = setInterval(() => {
      loadTickets(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [loadTickets]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) || null,
    [tickets, selectedId],
  );

  function handleAttachmentChange(event) {
    const file = event.target.files?.[0];
    setAttachmentError("");
    if (!file) {
      setAttachment(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setAttachmentError("Tệp đính kèm vượt quá giới hạn tối đa 20MB.");
      setAttachment(null);
      return;
    }
    setAttachment(file);
  }

  async function handleCreateTicket(event) {
    event.preventDefault();
    if (busy || !messageText.trim() || attachmentError) return;
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const created = await createSupportTicketV1({
        orderId: orderId || null,
        issueType,
        message: messageText.trim(),
        attachment,
      });
      setTickets((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setShowCreateForm(false);
      setMessageText("");
      setAttachment(null);
      setToast({
        type: "success",
        text: `Đã tạo phiếu hỗ trợ ${ticketCode(created.id)}. Nhân viên PCSTORE sẽ phản hồi ngay!`,
      });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể gửi yêu cầu hỗ trợ." });
    } finally {
      setBusy(false);
    }
  }

  async function closeTicket() {
    if (busy || !activeTicket) return;
    setBusy(true);
    try {
      await closeMySupportTicket(activeTicket.id);
      setTickets(current => current.map(t => t.id === activeTicket.id ? { ...t, status: "Closed" } : t));
    } catch (error) {
      setToast({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendChat(event) {
    event.preventDefault();
    if (busy || !activeTicket || !chatReply.trim()) return;
    setBusy(true);
    try {
      const updated = await sendCustomerTicketMessage(activeTicket.id, chatReply.trim());
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setChatReply("");
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể gửi tin nhắn." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="uc10c-page">
      <div className="uc10c-container">
        <nav className="uc10c-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/account">Tài khoản</Link>
          <span>/</span>
          <span className="is-current">Trung tâm hỗ trợ &amp; CSKH</span>
        </nav>

        <div className="uc10c-header">
          <div>
            <h1>Trung tâm Hỗ trợ &amp; Bảo hành PCSTORE</h1>
            <p>Gửi yêu cầu tư vấn kỹ thuật, kiểm tra đơn hàng hoặc đổi trả RMA trực tiếp với nhân viên</p>
          </div>
          <button
            type="button"
            className="uc10c-btn-primary"
            onClick={() => setShowCreateForm(true)}
          >
            + Tạo yêu cầu hỗ trợ mới
          </button>
        </div>

        {toast.text && (
          <div className={`uc10c-toast ${toast.type === "error" ? "is-error" : "is-success"}`}>
            {toast.text}
          </div>
        )}

        <div className="uc10c-grid">
          <aside className="uc10c-card uc10c-list-col">
            <div className="uc10c-col-head">
              <strong>Yêu cầu của bạn ({tickets.length})</strong>
            </div>
            <div className="uc10c-ticket-list">
              {tickets.length === 0 ? (
                <div className="uc10c-empty">Bạn chưa có phiếu hỗ trợ nào.</div>
              ) : (
                tickets.map((t) => {
                  const isComplaint = /khiếu nại|đổi trả|bảo hành/i.test(t.issueType);
                  const isResolved = /^(resolved|closed)$/i.test(t.status);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`uc10c-ticket-item ${selectedId === t.id && !showCreateForm ? "is-active" : ""}`}
                      onClick={() => {
                        setSelectedId(t.id);
                        setShowCreateForm(false);
                      }}
                    >
                      <div className="uc10c-ticket-top">
                        <span className="uc10c-code">{ticketCode(t.id)}</span>
                        <span className={`uc10c-badge ${isResolved ? "is-green" : "is-amber"}`}>
                          {isResolved ? "Đã giải quyết" : t.status === "Pending" ? "Đang xử lý" : "Chờ tiếp nhận"}
                        </span>
                      </div>
                      <div className={`uc10c-issue ${isComplaint ? "is-red" : ""}`}>{t.issueType}</div>
                      <small className="uc10c-time">{formatTime(t.updatedAt)}</small>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          <section className="uc10c-card uc10c-main-col">
            {showCreateForm ? (
              <form className="uc10c-form" onSubmit={handleCreateTicket}>
                <h2>Gửi yêu cầu hỗ trợ mới</h2>
                <label className="uc10c-field">
                  <span>Loại yêu cầu *</span>
                  <select value={issueType} onChange={(e) => setIssueType(e.target.value)}>
                    {ISSUE_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </label>

                <label className="uc10c-field">
                  <span>Đơn hàng liên quan (không bắt buộc nếu tư vấn mua mới)</span>
                  <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                    <option value="">— Không gắn đơn hàng —</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderCode} ({o.status}) — {new Intl.NumberFormat("vi-VN").format(o.total)}₫
                      </option>
                    ))}
                  </select>
                </label>

                <label className="uc10c-field">
                  <span>Nội dung chi tiết *</span>
                  <textarea
                    rows="5"
                    maxLength={3000}
                    required
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Mô tả nhu cầu tư vấn cấu hình, tình trạng đơn hàng hoặc lỗi linh kiện..."
                  />
                </label>

                <label className="uc10c-field">
                  <span>Đính kèm JPEG, PNG, WebP hoặc MP4 (tối đa 20 MB)</span>
                  <input type="file" accept=".jpg,.jpeg,.png,.webp,.mp4,image/jpeg,image/png,image/webp,video/mp4" onChange={handleAttachmentChange} />
                  {attachment && <small className="uc10c-hint">Đã chọn: {attachment.name}</small>}
                  {attachmentError && <small className="uc10c-err">{attachmentError}</small>}
                </label>

                <div className="uc10c-form-actions">
                  {tickets.length > 0 && (
                    <button type="button" className="uc10c-btn-ghost" onClick={() => setShowCreateForm(false)}>
                      Hủy
                    </button>
                  )}
                  <button type="submit" className="uc10c-btn-primary" disabled={busy || !messageText.trim() || Boolean(attachmentError)}>
                    {busy ? "Đang gửi…" : "Gửi yêu cầu hỗ trợ"}
                  </button>
                </div>
              </form>
            ) : activeTicket ? (
              <div className="uc10c-chat-wrap">
                <div className="uc10c-chat-head">
                  <div>
                    <strong>{ticketCode(activeTicket.id)} — {activeTicket.issueType}</strong>
                    <small>{activeTicket.assignedStaffName ? `Nhân viên phụ trách · ${activeTicket.assignedStaffName}` : "Đang chờ nhân viên tiếp nhận"}</small>
                  </div>
                  {activeTicket.status !== "Closed" && <button type="button" className="uc10c-btn-ghost" disabled={busy} onClick={closeTicket}>Đóng phiếu</button>}
                </div>
                {activeTicket.attachmentName && (
                  <button type="button" className="uc10c-btn-ghost" onClick={() =>
                    downloadSupportAttachment(activeTicket.id, activeTicket.attachmentName)
                      .catch((error) => setToast({ type: "error", text: error.message }))}>
                    Tải tệp {activeTicket.attachmentName}
                  </button>
                )}
                <div className="uc10c-messages">
                  {(activeTicket.messages || []).map((m) => {
                    const isCustomer = (m.senderRole || "").toLowerCase() === "customer";
                    return (
                      <div key={m.id} className={`uc10c-bubble-row ${isCustomer ? "is-me" : "is-staff"}`}>
                        <div className="uc10c-bubble-meta">
                          <strong>{isCustomer ? "Bạn" : `${m.senderName} (CSKH)`}</strong>
                          <span>{formatTime(m.sentAt)}</span>
                        </div>
                        <div className="uc10c-bubble">{m.message}</div>
                      </div>
                    );
                  })}
                </div>
                <form className="uc10c-composer" onSubmit={handleSendChat}>
                  <input
                    type="text"
                    value={chatReply}
                    onChange={(e) => setChatReply(e.target.value)}
                    placeholder={activeTicket.status === "Closed" ? "Gửi tin nhắn để mở lại phiếu…" : "Nhập tin nhắn gửi nhân viên hỗ trợ…"}
                  />
                  <button type="submit" className="uc10c-btn-primary" disabled={busy || !chatReply.trim()}>
                    Gửi
                  </button>
                </form>
              </div>
            ) : (
              <div className="uc10c-empty">Chọn một phiếu bên trái hoặc bấm "+ Tạo yêu cầu hỗ trợ mới".</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
