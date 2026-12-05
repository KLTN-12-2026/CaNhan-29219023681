import { useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { logoutAccount } from "../../services/api.js";
import "../staff/staff.css";

function getAdminUser() {
  try {
    const raw = localStorage.getItem("nova-profile");
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      fullName: parsed?.name || "Quản trị viên hệ thống",
    };
  } catch {
    return { fullName: "Quản trị viên hệ thống" };
  }
}

export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useMemo(() => getAdminUser(), []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pageTitle = location.pathname.startsWith("/admin/system")
    ? "Giám sát Log & Bảo trì hệ thống"
    : location.pathname.startsWith("/admin/permissions")
      ? "Phân quyền hệ thống"
      : location.pathname.startsWith("/manager/ai")
        ? "Quản trị Cơ Sở Tri thức & AI Tư vấn"
        : location.pathname.startsWith("/manager/reports")
          ? "Báo cáo Hoạt động Kinh doanh & Phân tích AI"
          : location.pathname.startsWith("/manager/products")
            ? "Quản lý Sản phẩm & Tồn kho"
            : "Quản lý Người dùng & Phân quyền";

  async function handleLogout() {
    try {
      await logoutAccount();
    } catch {
      // ignore
    }
    sessionStorage.removeItem("nova-access-token");
    sessionStorage.removeItem("nova-auth-user");
    sessionStorage.removeItem("nova-role");
    window.dispatchEvent(new Event("nova-auth-changed"));
    navigate("/login", { replace: true });
  }

  return (
    <div className="stf-shell">
      {mobileMenuOpen && (
        <button
          type="button"
          className="stf-backdrop"
          aria-label="Đóng menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`stf-sidebar ${mobileMenuOpen ? "is-open" : ""}`} aria-label="Điều hướng Quản trị viên">
        <div className="stf-sidebar-head">
          <div className="stf-brand-row">
            <span className="stf-brand-logo">PCS</span>
            <div>
              <div className="stf-brand-name">PCSTORE.VN</div>
              <span className="stf-workspace-tag">ADMIN CONSOLE</span>
            </div>
          </div>
          <button type="button" className="stf-mobile-close" onClick={() => setMobileMenuOpen(false)}>✕</button>
        </div>

        <nav className="stf-nav">
          <NavLink
            to="/admin/users"
            end
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">👥</span>
            <span className="stf-nav-label">Quản lý người dùng</span>
          </NavLink>

          <NavLink
            to="/admin/permissions"
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">🔐</span>
            <span className="stf-nav-label">Phân quyền</span>
          </NavLink>

          <NavLink
            to="/admin/system"
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">🛡</span>
            <span className="stf-nav-label">Giám sát Log &amp; Bảo trì hệ thống</span>
          </NavLink>

          <NavLink
            to="/manager/products"
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">🖥️</span>
            <span className="stf-nav-label">Quản lý Sản phẩm</span>
          </NavLink>

          <NavLink
            to="/manager/ai"
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">🤖</span>
            <span className="stf-nav-label">Quản trị AI &amp; Tri thức</span>
          </NavLink>

          <NavLink
            to="/manager/reports"
            className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="stf-nav-icon">📈</span>
            <span className="stf-nav-label">Báo cáo Kinh doanh</span>
          </NavLink>
        </nav>

        <div className="stf-sidebar-foot">
          <Link to="/" className="stf-foot-link" onClick={() => setMobileMenuOpen(false)}>
            <span>↗ Về trang cửa hàng</span>
          </Link>
          <button type="button" className="stf-logout-btn" onClick={handleLogout}>
            <span>↪ Đăng xuất</span>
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
              aria-label="Mở menu"
            >
              ☰
            </button>
            <h1 className="stf-page-title">{pageTitle}</h1>
          </div>
          <div className="stf-topbar-right">
            <div className="stf-user-pill">
              <span className="stf-user-avatar">{user.fullName.charAt(0).toUpperCase()}</span>
              <div className="stf-user-meta">
                <span className="stf-user-name">{user.fullName}</span>
                <span className="stf-role-badge" style={{ background: "#fef2f2", color: "#d70018", borderColor: "#fecaca" }}>
                  ADMIN
                </span>
              </div>
            </div>
          </div>
        </header>

        <main className="stf-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
