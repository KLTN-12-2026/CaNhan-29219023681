import { ReturnRequestForm } from "./orders/ReturnRequestForm.jsx";
import { OrderPayment, onlinePayments } from "../components/OrderPayment.jsx";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import {
  cancelCustomerOrder,
  createCustomerTicket,
  fetchOrderDetail,
  fetchShippingTrack,
  reorderOrder,
} from "../services/api.js";
import { formatPrice } from "../utils/format.js";
import { CancelOrderModal } from "./orders/CancelOrderModal.jsx";
import { getStatusMeta } from "./orders/CustomerOrdersPage.jsx";
import "./orders/orders-uc06.css";

const TIMELINE_STEPS = [
  { key: "PENDING", label: "Đặt hàng thành công" },
  { key: "PROCESSING", label: "Đã xác nhận & Đóng gói" },
  { key: "SHIPPING", label: "Đang vận chuyển" },
  { key: "DELIVERED", label: "Giao hàng thành công" },
];

function getStepIndex(statusCode) {
  switch (String(statusCode || "").toUpperCase()) {
    case "DELIVERED":
    case "RETURN_PROCESSING":
      return 3;
    case "SHIPPING":
      return 2;
    case "PROCESSING":
      return 1;
    case "CANCELLED":
      return -1;
    default:
      return 0;
  }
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

export function OrderDetailPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { refreshCart } = useCart();

  const [order, setOrder] = useState(null);
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ type: "", text: "" });
  const [copiedCode, setCopiedCode] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Warranty / Support Ticket modal
  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketIssue, setTicketIssue] = useState("Yêu cầu bảo hành linh kiện");
  const [ticketNote, setTicketNote] = useState("");

  const loadOrder = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setError("");
    try {
      const detail = await fetchOrderDetail(orderId);
      setOrder(detail);
      const trackKey = detail?.trackingCode || detail?.id;
      if (trackKey) {
        fetchShippingTrack(trackKey)
          .then((trackData) => setTracking(trackData))
          .catch(() => setTracking(null));
      }
    } catch (err) {
      setError(err?.message || "Không tìm thấy đơn hàng hoặc bạn không có quyền xem đơn hàng này.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  async function handleConfirmCancel(targetOrder, reason) {
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const updated = await cancelCustomerOrder(targetOrder.id, reason);
      setOrder(updated);
      setCancelOpen(false);
      setToast({
        type: "success",
        text: "Đã hủy đơn hàng thành công và hoàn trả tồn kho sản phẩm.",
      });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể hủy đơn hàng." });
    } finally {
      setBusy(false);
    }
  }

  async function handleReorder() {
    if (!order) return;
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const result = await reorderOrder(order.id);
      const addedItems = result?.addedItems || [];
      const skippedItems = result?.skippedItems || [];
      await refreshCart();
      if (skippedItems.length > 0) {
        const names = skippedItems.map((s) => `${s.productName} (${s.reason})`).join(", ");
        sessionStorage.setItem(
          "nova-cart-toast",
          `Đã thêm ${addedItems.length} linh kiện vào giỏ. Lưu ý sản phẩm hết hàng/ngừng bán: ${names}`,
        );
      } else if (addedItems.length > 0) {
        sessionStorage.setItem(
          "nova-cart-toast",
          `Đã thêm toàn bộ ${addedItems.length} linh kiện từ đơn ${order.orderCode} vào giỏ hàng.`,
        );
      }
      if (addedItems.length === 0) {
        setToast({
          type: "error",
          text: "Tất cả linh kiện trong đơn hàng này hiện đã hết hàng hoặc ngừng kinh doanh.",
        });
        return;
      }
      navigate("/cart");
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể mua lại đơn hàng." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitTicket(event) {
    event.preventDefault();
    if (!order || !ticketNote.trim()) return;
    setBusy(true);
    try {
      await createCustomerTicket({
        orderId: order.id,
        issueType: `${ticketIssue} (${order.orderCode})`,
        resolutionNotes: ticketNote.trim(),
      });
      setTicketOpen(false);
      setTicketNote("");
      setToast({
        type: "success",
        text: `Đã gửi yêu cầu hỗ trợ cho đơn ${order.orderCode}. Nhân viên kỹ thuật sẽ phản hồi sớm nhất.`,
      });
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể gửi yêu cầu hỗ trợ." });
    } finally {
      setBusy(false);
    }
  }

  function handleCopyTracking(code) {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  }

  if (loading) {
    return (
      <div className="uc6-page">
        <div className="uc6-container">
          <div className="uc6-empty-card">Đang tải chi tiết đơn hàng…</div>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="uc6-page">
        <div className="uc6-container">
          <div className="uc6-empty-card">
            <div className="uc6-empty-icon">📦</div>
            <h2>Không tìm thấy đơn hàng</h2>
            <p>{error || "Đơn hàng không tồn tại hoặc không thuộc tài khoản của bạn."}</p>
            <Link to="/account/orders" className="uc6-btn-primary">
              ← Quay lại danh sách đơn hàng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const meta = getStatusMeta(order.statusCode, order.status);
  const currentStep = getStepIndex(meta.code);
  const isCancelled = meta.code === "CANCELLED";
  const isPending = meta.code === "PENDING";
  const isLocked = meta.code === "PROCESSING" || meta.code === "SHIPPING";
  const isDelivered = meta.code === "DELIVERED";
  const hasBeenDelivered = isDelivered || meta.code === "RETURN_PROCESSING";
  const itemsSubtotal = (order.items || []).reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const displaySubtotal = order.subtotal || itemsSubtotal || order.total;

  return (
    <div className="uc6-page">
      <div className="uc6-container">
        <Link to="/account/orders" className="uc6-back-link">
          ‹ Quay lại danh sách đơn hàng
        </Link>

        {/* Top Header Card */}
        <header className="uc6-detail-head">
          <div>
            <div className="uc6-detail-title-row">
              <h1>Chi tiết đơn hàng {order.orderCode}</h1>
              <span className={`uc6-status-badge ${meta.cls}`}>{meta.label}</span>
            </div>
            <p className="uc6-detail-date">
              Ngày đặt hàng: {formatDateTime(order.createdAt)}
            </p>
          </div>
          {order.trackingCode && !isCancelled && (
            <div className="uc6-track-chip">
              <span>Mã vận đơn:</span>
              <strong>{order.trackingCode}</strong>
              <button
                type="button"
                className="uc6-copy-btn"
                onClick={() => handleCopyTracking(order.trackingCode)}
              >
                {copiedCode ? "Đã chép ✓" : "Sao chép"}
              </button>
            </div>
          )}
        </header>

        {toast.text && (
          <div className={`uc6-toast ${toast.type === "error" ? "is-error" : "is-success"}`} role="status">
            {toast.text}
          </div>
        )}

        {/* Timeline Tracking Card */}
        <section className="uc6-card uc6-timeline-card">
          <h2 className="uc6-section-title">Tiến trình vận chuyển</h2>

          {isCancelled ? (
            <div className="uc6-cancel-banner" role="alert">
              <div className="uc6-cancel-banner-icon">✕</div>
              <div>
                <strong>Đơn hàng đã bị hủy lúc {formatDateTime(order.updatedAt)}</strong>
                <p>
                  Lý do hủy:{" "}
                  <span>{order.cancellationReason || "Đơn hàng đã được hủy theo yêu cầu."}</span>
                </p>
              </div>
            </div>
          ) : (
            <>
              <ol className="uc6-stepper">
                {TIMELINE_STEPS.map((step, idx) => {
                  const isDone = idx < currentStep || (hasBeenDelivered && idx === currentStep);
                  const isCurrent = idx === currentStep && !hasBeenDelivered;
                  return (
                    <li
                      key={step.key}
                      className={`uc6-step ${isDone ? "is-done" : ""} ${isCurrent ? "is-current" : ""}`}
                    >
                      <div className="uc6-step-node">
                        <span className="uc6-step-circle">
                          {isDone ? "✓" : idx + 1}
                        </span>
                      </div>
                      <div className="uc6-step-text">
                        <strong>{order.shippingMethod === "showroom" && idx >= 2
                          ? idx === 2 ? "Sẵn sàng nhận tại showroom" : "Đã nhận tại showroom"
                          : step.label}</strong>
                        <small>
                          {idx === 2 && order.trackingCode
                            ? order.trackingCode
                            : idx === 0 ? formatDateTime(order.createdAt)
                              : isCurrent || (isDelivered && idx === currentStep) ? formatDateTime(order.updatedAt)
                              : isDone ? "Đã hoàn thành" : "Chờ cập nhật"}
                        </small>
                      </div>
                    </li>
                  );
                })}
              </ol>

              {tracking?.events?.length > 0 && (
                <div className="uc6-track-history">
                  <h3>Cập nhật từ cửa hàng</h3>
                  <ul className="uc6-track-list">
                    {tracking.events.map((ev, idx) => (
                      <li key={idx} className={idx === 0 ? "is-latest" : ""}>
                        <span className="uc6-track-dot" />
                        <div className="uc6-track-time">{formatDateTime(ev.timestamp)}</div>
                        <div className="uc6-track-body">
                          <strong>{ev.title}</strong>
                          <p>{ev.description}</p>
                          <small>{ev.location}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        {/* 12-Column Grid (8 cols items/totals + 4 cols shipping/payment) */}
        <div className="uc6-detail-grid">
          <section className="uc6-card uc6-detail-left">
            <h2 className="uc6-section-title">Danh sách sản phẩm ({order.items?.length || 0})</h2>

            <div className="uc6-items-table-wrap">
              <table className="uc6-items-table">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Đơn giá</th>
                    <th>SL</th>
                    <th className="is-right">Tạm tính</th>
                  </tr>
                </thead>
                <tbody>
                  {(order.items || []).map((item, idx) => (
                    <tr key={`${item.productId}-${idx}`}>
                      <td>
                        <div className="uc6-td-prod">
                          <img
                            src={item.image || "/images/catalog-placeholder.svg"}
                            alt={item.productName}
                            className="uc6-item-thumb"
                          />
                          <div>
                            <Link to={`/products/${encodeURIComponent(item.productId)}`} className="uc6-item-name">
                              {item.productName}
                            </Link>
                            <div className="uc6-item-sub">
                              SKU: <span>{item.sku}</span> · BH: {item.warranty || "36 tháng"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Đơn giá">{formatPrice(item.unitPrice)}</td>
                      <td data-label="Số lượng">×{item.quantity}</td>
                      <td data-label="Tạm tính" className="is-right uc6-line-total">
                        {formatPrice(item.unitPrice * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="uc6-totals">
              <div className="uc6-total-row">
                <span>Tạm tính tiền hàng</span>
                <strong>{formatPrice(displaySubtotal)}</strong>
              </div>
              <div className="uc6-total-row">
                <span>Phí vận chuyển</span>
                <strong>{order.shippingFee > 0 ? formatPrice(order.shippingFee) : "Miễn phí"}</strong>
              </div>
              {order.discountAmount > 0 && (
                <div className="uc6-total-row is-green">
                  <span>Mã giảm giá {order.promotionCode ? `(${order.promotionCode})` : ""}</span>
                  <strong>-{formatPrice(order.discountAmount)}</strong>
                </div>
              )}
              <div className="uc6-total-divider" />
              <div className="uc6-total-grand">
                <span>Tổng thanh toán cuối cùng (Đã gồm VAT)</span>
                <strong>{formatPrice(order.total)}</strong>
              </div>
            </div>
          </section>

          <aside className="uc6-detail-right">
            <section className="uc6-card">
              <h2 className="uc6-section-title">Thông tin nhận hàng</h2>
              <div className="uc6-info-list">
                <div>
                  <span>Người nhận:</span>
                  <strong>{order.customerName}</strong>
                </div>
                <div>
                  <span>Số điện thoại:</span>
                  <strong>{order.phone}</strong>
                </div>
                {order.email && (
                  <div>
                    <span>Email:</span>
                    <strong>{order.email}</strong>
                  </div>
                )}
                <div>
                  <span>Địa chỉ giao hàng:</span>
                  <strong>{order.address}</strong>
                </div>
                {order.note && (
                  <div>
                    <span>Ghi chú:</span>
                    <strong>{order.note}</strong>
                  </div>
                )}
              </div>
            </section>

            <section className="uc6-card">
              <h2 className="uc6-section-title">Thanh toán &amp; Vận chuyển</h2>
              <div className="uc6-info-list">
                <div>
                  <span>Phương thức thanh toán:</span>
                  <strong>{{ cod: "Thanh toán khi nhận hàng (COD)", bank: "Chuyển khoản ngân hàng", ...onlinePayments }[order.paymentMethod?.toLowerCase()]
                    || order.paymentMethod || "Thanh toán khi nhận hàng (COD)"}</strong>
                </div>
                <div>
                  <span>Trạng thái thanh toán:</span>
                  <span
                    className={`uc6-pay-badge ${
                      order.paymentStatus === "Đã thanh toán" ? "is-paid" : "is-unpaid"
                    }`}
                  >
                    {order.paymentStatus || "Chờ thanh toán"}
                  </span>
                </div>
                <div>
                  {order.statusCode === "PENDING" && order.paymentStatus === "Chờ thanh toán" && <OrderPayment key={order.id} orderId={order.id} method={order.paymentMethod} />}
                  <span>Hình thức nhận hàng:</span>
                  <strong>{{ ghn:"Giao Hàng Nhanh (GHN)", showroom: "Nhận tại showroom", express: "Giao hỏa tốc", standard: "Giao tiêu chuẩn" }[order.shippingMethod] || "Giao hàng"}</strong>
                </div>
              </div>
            </section>
          </aside>
        </div>

        {/* Bottom Contextual Action Bar */}
        <section className="uc6-action-bar">
          {isPending && (
            <>
              <button
                type="button"
                className="uc6-btn-cancel"
                disabled={busy}
                onClick={() => setCancelOpen(true)}
              >
                Hủy đơn hàng
              </button>
            </>
          )}

          {isLocked && (
            <p className="uc6-locked-note">
              Đơn hàng đã được đóng gói/giao vận nên không thể hủy trực tuyến. Vui lòng liên hệ CSKH <strong>1900 6868</strong> nếu cần hỗ trợ.
            </p>
          )}

          {isDelivered && (
            <>
              {Date.now() <= Date.parse(order.updatedAt) + 15 * 86400000 && <ReturnRequestForm key={order.id} order={order} />}
              <button
                type="button"
                className="uc6-btn-ghost"
                disabled={busy}
                onClick={() => setTicketOpen(true)}
              >
                Yêu cầu bảo hành / Hỗ trợ kỹ thuật
              </button>
              <button
                type="button"
                className="uc6-btn-primary"
                disabled={busy}
                onClick={handleReorder}
              >
                {busy ? "Đang thêm vào giỏ…" : "Mua lại đơn hàng (Thêm toàn bộ linh kiện vào giỏ)"}
              </button>
            </>
          )}

          {isCancelled && (
            <button
              type="button"
              className="uc6-btn-primary"
              disabled={busy}
              onClick={handleReorder}
            >
              {busy ? "Đang thêm vào giỏ…" : "Mua lại đơn hàng"}
            </button>
          )}
        </section>
      </div>

      <CancelOrderModal
        order={cancelOpen ? order : null}
        busy={busy}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleConfirmCancel}
      />

      {ticketOpen && (
        <div className="uc6-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="uc6-ticket-title">
          <div className="uc6-modal">
            <div className="uc6-modal-head">
              <div>
                <h2 id="uc6-ticket-title">Yêu cầu bảo hành / Hỗ trợ kỹ thuật</h2>
                <p>Gắn kèm đơn hàng <strong>{order.orderCode}</strong></p>
              </div>
              <button type="button" className="uc6-modal-close" onClick={() => setTicketOpen(false)} aria-label="Đóng">
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitTicket} className="uc6-modal-body">
              <label className="uc6-field-label">
                Loại yêu cầu
                <select
                  className="uc6-period-select"
                  value={ticketIssue}
                  onChange={(e) => setTicketIssue(e.target.value)}
                >
                  <option value="Yêu cầu bảo hành linh kiện">Yêu cầu bảo hành linh kiện</option>
                  <option value="Hỗ trợ kỹ thuật & cài đặt">Hỗ trợ kỹ thuật &amp; cài đặt</option>
                  <option value="Đổi trả / Khiếu nại sản phẩm">Đổi trả / Khiếu nại sản phẩm</option>
                </select>
              </label>
              <label className="uc6-field-label">
                Mô tả chi tiết vấn đề
                <textarea
                  rows="4"
                  required
                  className="uc6-textarea"
                  value={ticketNote}
                  onChange={(e) => setTicketNote(e.target.value)}
                  placeholder="Mô tả tình trạng linh kiện, mã serial hoặc yêu cầu hỗ trợ cụ thể..."
                />
              </label>
              <div className="uc6-modal-foot">
                <button type="button" className="uc6-btn-ghost" onClick={() => setTicketOpen(false)}>
                  Đóng
                </button>
                <button type="submit" className="uc6-btn-primary" disabled={busy || !ticketNote.trim()}>
                  {busy ? "Đang gửi…" : "Gửi yêu cầu hỗ trợ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
