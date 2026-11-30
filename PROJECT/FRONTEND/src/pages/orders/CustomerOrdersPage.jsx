import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "../../context/CartContext.jsx";
import {
  cancelCustomerOrder,
  fetchMyOrders,
  isApiConfigured,
  logoutAccount,
  reorderOrder,
} from "../../services/api.js";
import { formatPrice, readStorage } from "../../utils/format.js";
import { CancelOrderModal } from "./CancelOrderModal.jsx";
import "./orders-uc06.css";

const STATUS_TABS = [
  { key: "ALL", label: "Tất cả" },
  { key: "PENDING", label: "Chờ xác nhận" },
  { key: "PROCESSING", label: "Đang xử lý" },
  { key: "SHIPPING", label: "Đang giao hàng" },
  { key: "DELIVERED", label: "Hoàn tất" },
  { key: "RETURN_PROCESSING", label: "Đang đổi trả" },
  { key: "CANCELLED", label: "Đã hủy" },
];

const PERIOD_OPTIONS = [
  { value: "all", label: "Tất cả thời gian" },
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "6m", label: "6 tháng qua" },
];

export function getStatusMeta(statusCode, statusLabel) {
  const code = String(statusCode || "").toUpperCase();
  switch (code) {
    case "PENDING":
      return { code, label: statusLabel || "Chờ xác nhận", cls: "is-pending" };
    case "PROCESSING":
      return { code, label: statusLabel || "Đang xử lý", cls: "is-processing" };
    case "SHIPPING":
      return { code, label: statusLabel || "Đang giao hàng", cls: "is-shipping" };
    case "DELIVERED":
      return { code, label: statusLabel || "Hoàn tất", cls: "is-delivered" };
    case "RETURN_PROCESSING":
      return { code, label: statusLabel || "Đang xử lý đổi trả", cls: "is-processing" };
    case "CANCELLED":
      return { code, label: statusLabel || "Đã hủy", cls: "is-cancelled" };
    default:
      return { code: "PENDING", label: statusLabel || "Chờ xác nhận", cls: "is-pending" };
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

export function CustomerOrdersPage() {
  const navigate = useNavigate();
  const { addItem } = useCart();
  const apiEnabled = isApiConfigured();
  const savedProfile = useMemo(() => readStorage("nova-profile", null), []);

  const [activeStatus, setActiveStatus] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [period, setPeriod] = useState("all");
  const [page, setPage] = useState(1);

  const [orders, setOrders] = useState([]);
  const [statusCounts, setStatusCounts] = useState({});
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState({ type: "", text: "" });

  const [cancelTarget, setCancelTarget] = useState(null);
  const [busyActionId, setBusyActionId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadOrders = useCallback(async () => {
    if (!apiEnabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await fetchMyOrders({
        status: activeStatus,
        search: searchTerm,
        period,
        page,
        pageSize: 8,
      });
      setOrders(Array.isArray(data?.items) ? data.items : []);
      setStatusCounts(data?.statusCounts || {});
      setTotalPages(Math.max(1, Number(data?.totalPages) || 1));
      setTotalCount(Number(data?.totalCount) || 0);
    } catch (err) {
      setError(err?.message || "Không thể tải danh sách đơn hàng.");
    } finally {
      setLoading(false);
    }
  }, [apiEnabled, activeStatus, searchTerm, period, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleConfirmCancel(order, reason) {
    setBusyActionId(order.id);
    setToast({ type: "", text: "" });
    try {
      await cancelCustomerOrder(order.id, reason);
      setCancelTarget(null);
      setToast({
        type: "success",
        text: `Đã hủy đơn hàng ${order.orderCode} và hoàn trả tồn kho thành công.`,
      });
      await loadOrders();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể hủy đơn hàng." });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleReorder(order) {
    setBusyActionId(order.id);
    setToast({ type: "", text: "" });
    try {
      const result = await reorderOrder(order.id);
      const addedItems = result?.addedItems || [];
      const skippedItems = result?.skippedItems || [];
      addedItems.forEach(({ product, quantity }) => {
        addItem(product, quantity);
      });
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
          text: "Tất cả sản phẩm trong đơn hàng này hiện đã hết hàng hoặc ngừng kinh doanh.",
        });
        return;
      }
      navigate("/cart");
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể mua lại đơn hàng." });
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleSignOut() {
    try {
      await logoutAccount();
    } catch {
      // ignore network error on logout
    }
    sessionStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-auth-user");
    sessionStorage.removeItem("nova-role");
    window.dispatchEvent(new Event("nova-auth-changed"));
    navigate("/login", { replace: true });
  }

  const displayName = savedProfile?.name || "Khách hàng PCSTORE";
  const displayEmail = savedProfile?.email || sessionStorage.getItem("nova-auth-user") || "";
  const avatarInitial = displayName.trim().charAt(0).toUpperCase() || "K";

  return (
    <div className="uc6-page">
      <div className="uc6-container">
        <nav className="uc6-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/account">Tài khoản của tôi</Link>
          <span>/</span>
          <span className="is-current">Lịch sử đơn hàng</span>
        </nav>

        <div className="uc6-account-grid">
          {/* Left Account Sidebar (matches Phase 8 Account Dashboard) */}
          <aside className="uc6-sidebar">
            <div className="uc6-sidebar-user">
              <div className="uc6-sidebar-avatar">
                {savedProfile?.avatar ? (
                  <img src={savedProfile.avatar} alt={displayName} />
                ) : (
                  <span>{avatarInitial}</span>
                )}
              </div>
              <div className="uc6-sidebar-meta">
                <strong>{displayName}</strong>
                <small>{displayEmail}</small>
              </div>
            </div>

            <nav className="uc6-sidebar-nav" aria-label="Menu tài khoản">
              <Link to="/account?tab=profile" className="uc6-sidebar-link">
                <span>👤</span>
                <span>Thông tin cá nhân</span>
              </Link>
              <Link to="/account?tab=password" className="uc6-sidebar-link">
                <span>🔒</span>
                <span>Đổi mật khẩu</span>
              </Link>
              <Link to="/account?tab=addresses" className="uc6-sidebar-link">
                <span>📍</span>
                <span>Sổ địa chỉ nhận hàng</span>
              </Link>
              <Link to="/account/orders" className="uc6-sidebar-link is-active">
                <span>📦</span>
                <span>Lịch sử đơn hàng</span>
              </Link>
              <button type="button" className="uc6-sidebar-link is-logout" onClick={handleSignOut}>
                <span>↪</span>
                <span>Đăng xuất</span>
              </button>
            </nav>
          </aside>

          {/* Main Right Column */}
          <main className="uc6-main">
            <div className="uc6-head-bar">
              <h1>Lịch sử đơn hàng</h1>
              <span className="uc6-total-pill">{totalCount} đơn hàng</span>
            </div>

            {/* Status Tabs */}
            <div className="uc6-tabs-card" role="tablist" aria-label="Trạng thái đơn hàng">
              {STATUS_TABS.map((tab) => {
                const count = statusCounts[tab.key] ?? 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeStatus === tab.key}
                    className={`uc6-tab ${activeStatus === tab.key ? "is-active" : ""}`}
                    onClick={() => {
                      setActiveStatus(tab.key);
                      setPage(1);
                    }}
                  >
                    <span>{tab.label}</span>
                    {count > 0 && <em className="uc6-tab-badge">{count}</em>}
                  </button>
                );
              })}
            </div>

            {/* Search & Time Filter */}
            <div className="uc6-filter-row">
              <div className="uc6-search-box">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="17" height="17" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm theo Mã đơn hàng (#ORD-...) hoặc Tên linh kiện..."
                  aria-label="Tìm theo mã đơn hàng hoặc tên linh kiện"
                />
              </div>

              <select
                className="uc6-period-select"
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo thời gian đặt hàng"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {toast.text && (
              <div className={`uc6-toast ${toast.type === "error" ? "is-error" : "is-success"}`} role="status">
                {toast.text}
              </div>
            )}

            {error && (
              <div className="uc6-toast is-error" role="alert">
                {error}
              </div>
            )}

            {/* Order Cards List */}
            {loading ? (
              <div className="uc6-empty-card">Đang tải danh sách đơn hàng của bạn…</div>
            ) : orders.length === 0 ? (
              <div className="uc6-empty-card">
                <div className="uc6-empty-icon" aria-hidden="true">📦</div>
                <h2>Chưa có đơn hàng nào</h2>
                <p>
                  {searchTerm || activeStatus !== "ALL" || period !== "all"
                    ? "Không tìm thấy đơn hàng nào khớp bộ lọc hiện tại."
                    : "Bạn chưa đặt đơn hàng nào tại PCSTORE. Khám phá ngay các linh kiện và bộ PC Gaming giá tốt!"}
                </p>
                <Link to="/products" className="uc6-btn-primary">
                  Tiếp tục mua sắm
                </Link>
              </div>
            ) : (
              <>
                <div className="uc6-orders-list">
                  {orders.map((order) => {
                    const meta = getStatusMeta(order.statusCode, order.status);
                    const isPending = meta.code === "PENDING";
                    const canReorder = meta.code === "DELIVERED" || meta.code === "CANCELLED";

                    return (
                      <article key={order.id} className="uc6-order-card">
                        <header className="uc6-order-head">
                          <div className="uc6-order-head-left">
                            <Link to={`/account/orders/${order.id}`} className="uc6-order-code">
                              {order.orderCode}
                            </Link>
                            <span className="uc6-order-date">
                              Đặt ngày {formatDateTime(order.createdAt)}
                            </span>
                          </div>
                          <span className={`uc6-status-badge ${meta.cls}`}>{meta.label}</span>
                        </header>

                        <div className="uc6-order-items">
                          {(order.items || []).map((item, idx) => (
                            <div key={`${item.productId}-${idx}`} className="uc6-order-item">
                              <img
                                src={item.image || "/images/catalog-placeholder.svg"}
                                alt={item.productName}
                                className="uc6-item-thumb"
                                loading="lazy"
                              />
                              <div className="uc6-item-info">
                                <Link to={`/products/${encodeURIComponent(item.productId)}`} className="uc6-item-name">
                                  {item.productName}
                                </Link>
                                <div className="uc6-item-sub">
                                  SKU: <span>{item.sku}</span> · SL: <strong>x{item.quantity}</strong>
                                </div>
                              </div>
                              <div className="uc6-item-price">
                                {formatPrice(item.unitPrice)}
                              </div>
                            </div>
                          ))}
                        </div>

                        <footer className="uc6-order-foot">
                          <div className="uc6-order-total">
                            <span>Tổng tiền:</span>
                            <strong>{formatPrice(order.total)}</strong>
                          </div>

                          <div className="uc6-order-actions">
                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  className="uc6-btn-cancel"
                                  disabled={busyActionId === order.id}
                                  onClick={() => setCancelTarget(order)}
                                >
                                  Hủy đơn hàng
                                </button>

                              </>
                            )}

                            {canReorder && (
                              <button
                                type="button"
                                className="uc6-btn-red-outline"
                                disabled={busyActionId === order.id}
                                onClick={() => handleReorder(order)}
                              >
                                {busyActionId === order.id ? "Đang thêm…" : "Mua lại đơn hàng"}
                              </button>
                            )}

                            <Link to={`/account/orders/${order.id}`} className="uc6-detail-link">
                              Xem chi tiết ›
                            </Link>
                          </div>
                        </footer>
                      </article>
                    );
                  })}
                </div>

                {totalPages > 1 && (
                  <div className="uc6-pagination" aria-label="Phân trang đơn hàng">
                    <button
                      type="button"
                      className="uc6-btn-ghost"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      ‹ Trang trước
                    </button>
                    <span>
                      Trang <strong>{page}</strong> / {totalPages}
                    </span>
                    <button
                      type="button"
                      className="uc6-btn-ghost"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Trang sau ›
                    </button>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      <CancelOrderModal
        order={cancelTarget}
        busy={Boolean(busyActionId)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
