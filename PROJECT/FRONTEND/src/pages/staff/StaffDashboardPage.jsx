import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { updateStaffOrderStatus } from "../../services/api.js";
import { useStaffWorkspace } from "./StaffLayout.jsx";

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)}₫`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

function isSameLocalDay(value) {
  if (!value) return false;
  const target = new Date(value);
  const today = new Date();
  return (
    target.getFullYear() === today.getFullYear() &&
    target.getMonth() === today.getMonth() &&
    target.getDate() === today.getDate()
  );
}

export function StaffDashboardPage() {
  const navigate = useNavigate();
  const { orders, tickets, loading, updateOrderLocal } = useStaffWorkspace();
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const kpis = useMemo(() => {
    const pending = orders.filter((o) => o.status === "Chờ xác nhận").length;
    const inProgress = orders.filter(
      (o) => o.status === "Đang xử lý" || o.status === "Đang giao",
    ).length;
    const completedToday = orders.filter(
      (o) => o.status === "Hoàn thành" && isSameLocalDay(o.updatedAt || o.createdAt),
    ).length;
    const openSupport = tickets.filter((t) => {
      const st = (t.status || "").toLowerCase();
      return st === "open" || st === "pending";
    }).length;
    return { pending, inProgress, completedToday, openSupport };
  }, [orders, tickets]);

  const newestPendingOrders = useMemo(
    () => orders.filter((o) => o.status === "Chờ xác nhận").slice(0, 5),
    [orders],
  );

  const recentTickets = useMemo(() => {
    const active = tickets.filter((t) => {
      const st = (t.status || "").toLowerCase();
      return st === "open" || st === "pending";
    });
    return (active.length > 0 ? active : tickets).slice(0, 5);
  }, [tickets]);

  async function handleQuickConfirm(order) {
    setBusyOrderId(order.id);
    setNotice("");
    setActionError("");
    try {
      const updated = await updateStaffOrderStatus(order.id, "Đang xử lý");
      updateOrderLocal(updated);
      setNotice(`Đã xác nhận đơn ${order.orderCode} — chuyển sang trạng thái Đang xử lý.`);
    } catch (err) {
      setActionError(err?.message || "Không thể xác nhận đơn hàng.");
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="stf-page">
      {notice && <div className="stf-toast-success">{notice}</div>}
      {actionError && <div className="stf-toast-error">{actionError}</div>}

      <section className="stf-kpi-grid" aria-label="Chỉ số ca làm việc">
        <Link to="/staff/orders?status=pending" className="stf-kpi-card is-urgent">
          <div className="stf-kpi-top">
            <span className="stf-kpi-label">Đơn chờ xác nhận</span>
            <span className="stf-kpi-icon is-red">!</span>
          </div>
          <div className="stf-kpi-value">{loading ? "…" : kpis.pending}</div>
          <div className="stf-kpi-sub">Cần gọi xác nhận &amp; duyệt ngay</div>
        </Link>

        <Link to="/staff/orders?status=processing" className="stf-kpi-card">
          <div className="stf-kpi-top">
            <span className="stf-kpi-label">Đang đóng gói / Đang giao</span>
            <span className="stf-kpi-icon is-blue">⇄</span>
          </div>
          <div className="stf-kpi-value">{loading ? "…" : kpis.inProgress}</div>
          <div className="stf-kpi-sub">Đơn đang trong quy trình giao vận</div>
        </Link>

        <Link to="/staff/orders?status=delivered" className="stf-kpi-card">
          <div className="stf-kpi-top">
            <span className="stf-kpi-label">Hoàn thành hôm nay</span>
            <span className="stf-kpi-icon is-green">✓</span>
          </div>
          <div className="stf-kpi-value">{loading ? "…" : kpis.completedToday}</div>
          <div className="stf-kpi-sub">Đơn đã bàn giao thành công trong ca</div>
        </Link>

        <Link to="/staff/support" className="stf-kpi-card">
          <div className="stf-kpi-top">
            <span className="stf-kpi-label">Hỗ trợ chưa xử lý</span>
            <span className="stf-kpi-icon is-amber">💬</span>
          </div>
          <div className="stf-kpi-value">{loading ? "…" : kpis.openSupport}</div>
          <div className="stf-kpi-sub">Tin nhắn &amp; yêu cầu tư vấn đang chờ</div>
        </Link>
      </section>

      <section className="stf-dash-grid">
        <div className="stf-card stf-dash-orders">
          <div className="stf-card-head">
            <div>
              <h2>Đơn hàng mới nhất chờ xác nhận</h2>
              <p>Top 5 đơn cần nhân viên xác nhận sớm nhất</p>
            </div>
            <Link to="/staff/orders" className="stf-link-btn">
              Xem tất cả →
            </Link>
          </div>

          {loading ? (
            <div className="stf-empty">Đang tải danh sách đơn hàng…</div>
          ) : newestPendingOrders.length === 0 ? (
            <div className="stf-empty">
              Hiện không có đơn hàng nào đang chờ xác nhận.
            </div>
          ) : (
            <div className="stf-table-wrap">
              <table className="stf-table">
                <thead>
                  <tr>
                    <th>Mã đơn</th>
                    <th>Khách hàng</th>
                    <th>Thời gian</th>
                    <th>Tổng tiền</th>
                    <th className="stf-col-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {newestPendingOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <span className="stf-code">{order.orderCode}</span>
                      </td>
                      <td>
                        <div className="stf-cell-main">{order.customerName}</div>
                        <div className="stf-cell-sub">{order.phone}</div>
                      </td>
                      <td className="stf-cell-muted">{formatDateTime(order.createdAt)}</td>
                      <td className="stf-price">{formatVnd(order.total)}</td>
                      <td className="stf-col-right">
                        <div className="stf-row-actions">
                          <button
                            type="button"
                            className="stf-btn-primary stf-btn-sm"
                            disabled={busyOrderId === order.id}
                            onClick={() => handleQuickConfirm(order)}
                          >
                            {busyOrderId === order.id ? "Đang xử lý…" : "Xác nhận"}
                          </button>
                          <button
                            type="button"
                            className="stf-btn-ghost stf-btn-sm"
                            onClick={() => navigate(`/staff/orders?order=${order.id}`)}
                          >
                            Chi tiết
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="stf-card stf-dash-support">
          <div className="stf-card-head">
            <div>
              <h2>Yêu cầu tư vấn &amp; Hỗ trợ</h2>
              <p>Bấm vào để phản hồi khách hàng ngay</p>
            </div>
            <Link to="/staff/support" className="stf-link-btn">
              Mở Helpdesk →
            </Link>
          </div>

          {loading ? (
            <div className="stf-empty">Đang tải yêu cầu hỗ trợ…</div>
          ) : recentTickets.length === 0 ? (
            <div className="stf-empty">Chưa có yêu cầu hỗ trợ nào.</div>
          ) : (
            <ul className="stf-ticket-mini-list">
              {recentTickets.map((ticket) => {
                const lastMsg = ticket.messages?.[ticket.messages.length - 1];
                const isResolved =
                  (ticket.status || "").toLowerCase() === "resolved" ||
                  (ticket.status || "").toLowerCase() === "closed";
                return (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      className="stf-ticket-mini-item"
                      onClick={() => navigate(`/staff/support?ticket=${ticket.id}`)}
                    >
                      <div className="stf-ticket-mini-top">
                        <span className="stf-cell-main">{ticket.customerName}</span>
                        <span className={`stf-pill ${isResolved ? "is-green" : "is-red"}`}>
                          {isResolved ? "Đã xử lý" : "Chưa xử lý"}
                        </span>
                      </div>
                      <div className="stf-ticket-mini-topic">{ticket.issueType}</div>
                      {lastMsg && (
                        <div className="stf-ticket-mini-preview">{lastMsg.message}</div>
                      )}
                      <div className="stf-ticket-mini-time">
                        {formatDateTime(ticket.updatedAt)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
