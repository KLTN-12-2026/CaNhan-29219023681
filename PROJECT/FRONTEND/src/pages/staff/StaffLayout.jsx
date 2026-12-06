import { ManagerNavigation } from "../manager/ManagerNavigation.jsx";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { fetchStaffOrders, fetchStaffTickets, logoutAccount } from "../../services/api.js";
import "./staff.css";

const StaffWorkspaceContext = createContext(null);

export function useStaffWorkspace() {
  const ctx = useContext(StaffWorkspaceContext);
  if (!ctx) {
    throw new Error("useStaffWorkspace must be used inside StaffLayout");
  }
  return ctx;
}

function getCurrentStaffUser() {
  try {
    const profileRaw = localStorage.getItem("nova-profile");
    const profile = profileRaw ? JSON.parse(profileRaw) : null;
    const rawUser = sessionStorage.getItem("nova-auth-user") || "";
    const parsedUser = rawUser.trim().startsWith("{") ? JSON.parse(rawUser) : null;
    const email = parsedUser?.email || profile?.email || (rawUser.includes("@") ? rawUser : "");
    const role = (sessionStorage.getItem("nova-role") || sessionStorage.getItem("nova-auth-role") || parsedUser?.role || "staff").toLowerCase();
    return {
      fullName: profile?.fullName || parsedUser?.fullName || email.split("@")[0] || "Nhân viên PCSTORE",
      email,
      role,
      roleLabel:
        role === "admin" ? "Quản trị viên" : role === "manager" ? "Quản lý" : "Nhân viên",
    };
  } catch {
    return { fullName: "Nhân viên PCSTORE", email: "", role: "staff", roleLabel: "Nhân viên" };
  }
}

const PAGE_TITLES = {
  "/staff/dashboard": "Tổng quan ca làm việc",
  "/staff/orders": "Xử lý đơn hàng",
  "/staff/support": "Hỗ trợ & Tư vấn khách hàng",
  "/staff/assembly": "Yêu cầu lắp ráp",
  "/staff/inventory": "Tra cứu sản phẩm & Tồn kho",
};

export function StaffLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const staffUser = useMemo(() => getCurrentStaffUser(), []);

  const [orders, setOrders] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quickQuery, setQuickQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const refreshData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [ordersData, ticketsData] = await Promise.all([
        fetchStaffOrders(),
        fetchStaffTickets(),
      ]);
      setOrders(Array.isArray(ordersData) ? ordersData : []);
      setTickets(Array.isArray(ticketsData) ? ticketsData : []);
    } catch (err) {
      setError(err?.message || "Không thể tải dữ liệu làm việc. Hãy kiểm tra API backend.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const updateOrderLocal = useCallback((updatedOrder) => {
    if (!updatedOrder?.id) return;
    setOrders((prev) => prev.map((item) => (item.id === updatedOrder.id ? updatedOrder : item)));
  }, []);

  const updateTicketLocal = useCallback((updatedTicket) => {
    if (!updatedTicket?.id) return;
    setTickets((prev) =>
      prev
        .map((item) => (item.id === updatedTicket.id ? updatedTicket : item))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)),
    );
  }, []);

  const pendingOrdersCount = useMemo(
    () => orders.filter((order) => order.status === "Chờ xác nhận").length,
    [orders],
  );

  const openTicketsCount = useMemo(
    () =>
      tickets.filter((ticket) => {
        const st = (ticket.status || "").toLowerCase();
        return st === "open" || st === "pending";
      }).length,
    [tickets],
  );

  const pageTitle = PAGE_TITLES[location.pathname] || "Staff Workspace";

  function handleQuickSearch(event) {
    event.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      navigate("/staff/orders");
      return;
    }
    navigate(`/staff/orders?q=${encodeURIComponent(trimmed)}`);
  }

  async function handleLogout() {
    try {
      await logoutAccount();
    } catch (error) {
      console.error("Không thể đóng phiên trên máy chủ.", error);
    }
    sessionStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-auth-user");
    sessionStorage.removeItem("nova-auth-role");
    sessionStorage.removeItem("nova-role");
    window.dispatchEvent(new Event("nova-auth-changed"));
    navigate("/login", { replace: true });
  }

  const contextValue = useMemo(
    () => ({
      staffUser,
      orders,
      tickets,
      loading,
      error,
      refreshData,
      updateOrderLocal,
      updateTicketLocal,
      pendingOrdersCount,
      openTicketsCount,
    }),
    [
      staffUser,
      orders,
      tickets,
      loading,
      error,
      refreshData,
      updateOrderLocal,
      updateTicketLocal,
      pendingOrdersCount,
      openTicketsCount,
    ],
  );

  return (
    <StaffWorkspaceContext.Provider value={contextValue}>
      <div className="stf-shell">
        {mobileMenuOpen && (
          <button
            type="button"
            className="stf-backdrop"
            aria-label="Đóng menu"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside className={`stf-sidebar ${mobileMenuOpen ? "is-open" : ""}`} aria-label={staffUser.role === "manager" ? "Điều hướng Quản lý" : "Điều hướng nhân viên"}>
          <div className="stf-sidebar-head">
            <div className="stf-brand-row">
              <span className="stf-brand-logo">PCS</span>
              <div>
                <div className="stf-brand-name">PCSTORE.VN</div>
                <span className="stf-workspace-tag">{staffUser.role === "manager" ? "MANAGER WORKSPACE" : "STAFF WORKSPACE"}</span>
              </div>
            </div>
            <button
              type="button"
              className="stf-mobile-close"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Đóng thanh bên"
            >
              ✕
            </button>
          </div>

          {staffUser.role === "manager" ? <ManagerNavigation onNavigate={() => setMobileMenuOpen(false)} /> : (
          <nav className="stf-nav">
            <NavLink
              to="/staff/dashboard"
              className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            >
              <span className="stf-nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
              </span>
              <span className="stf-nav-label">Tổng quan ca làm việc</span>
            </NavLink>

            <NavLink
              to="/staff/orders"
              className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            >
              <span className="stf-nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M9 12h6M9 16h4" />
                </svg>
              </span>
              <span className="stf-nav-label">Xử lý đơn hàng</span>
              {pendingOrdersCount > 0 && (
                <span className="stf-nav-badge">{pendingOrdersCount}</span>
              )}
            </NavLink>

            <NavLink
              to="/staff/support"
              className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            >
              <span className="stf-nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span className="stf-nav-label">Hỗ trợ &amp; Tư vấn</span>
              {openTicketsCount > 0 && (
                <span className="stf-nav-badge">{openTicketsCount}</span>
              )}
            </NavLink>

            <NavLink
              to="/staff/assembly"
              className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            >
              <span className="stf-nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="14" rx="2" />
                  <path d="M8 21h8m-4-4v4" />
                </svg>
              </span>
              <span className="stf-nav-label">Yêu cầu lắp ráp</span>
            </NavLink>

            <NavLink
              to="/staff/inventory"
              className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            >
              <span className="stf-nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12" />
                </svg>
              </span>
              <span className="stf-nav-label">Tra cứu sản phẩm &amp; Tồn kho</span>
            </NavLink>
          </nav>
          )}

          <div className="stf-sidebar-foot">
            <Link to="/" className="stf-foot-link" onClick={() => setMobileMenuOpen(false)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
              <span>Về trang cửa hàng</span>
            </Link>
            <button type="button" className="stf-logout-btn" onClick={handleLogout}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Đăng xuất</span>
            </button>
          </div>
        </aside>

        <div className="stf-main-wrap">
          <header className="stf-topbar">
            <div className="stf-topbar-left">
              <button
                type="button"
                className="stf-hamburger"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Mở menu điều hướng"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>
              <h1 className="stf-page-title">{pageTitle}</h1>
              <form className="stf-quick-search" onSubmit={handleQuickSearch}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Tìm nhanh mã đơn #DH... hoặc SĐT khách"
                  aria-label="Tìm nhanh mã đơn hàng hoặc số điện thoại"
                />
              </form>
            </div>

            <div className="stf-topbar-right">
              <button
                type="button"
                className="stf-refresh-btn"
                onClick={() => refreshData()}
                title="Làm mới dữ liệu"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
                <span className="stf-refresh-text">Làm mới</span>
              </button>
              <div className="stf-user-pill">
                <span className="stf-user-avatar">
                  {(staffUser.fullName || "N").trim().charAt(0).toUpperCase()}
                </span>
                <div className="stf-user-meta">
                  <span className="stf-user-name">{staffUser.fullName}</span>
                  <span className="stf-role-badge">{staffUser.roleLabel}</span>
                </div>
              </div>
            </div>
          </header>

          <main className="stf-content">
            {error && (
              <div className="stf-alert-error" role="alert">
                <span>{error}</span>
                <button type="button" onClick={() => refreshData()}>
                  Thử lại
                </button>
              </div>
            )}
            <Outlet />
          </main>
        </div>
      </div>
    </StaffWorkspaceContext.Provider>
  );
}
