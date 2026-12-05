import { Link, Outlet, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { categories } from "@catalog/products.js";
import { useCart } from "../context/CartContext.jsx";
import { logoutAccount } from "../services/api.js";
import { CatalogSearch } from "./CatalogSearch.jsx";
import { ChatAssistant } from "@ai/ChatAssistant.jsx";
import "./nc-header.css";

import { MEGA_SUBMENUS } from "./categoryMenus.js";

const QUICK_NAV_ITEMS = [
  { label: "Laptop", to: "/category/Laptop", caret: true, icon: "laptop" },
  { label: "PC", to: "/category/PC%20Gaming", caret: true, icon: "pc" },
  { label: "Phụ kiện", to: "/category/Gaming%20Gear", caret: false, icon: "accessories" },
  { label: "Mini PC", to: "/category/Mini%20PC", caret: false, icon: "minipc" },
  { label: "Linh kiện PC", to: "/category/Linh%20kiện%20PC", caret: true, icon: "parts" },
  { label: "Màn hình", to: "/category/M%C3%A0n%20h%C3%ACnh", caret: true, icon: "monitor" },
  { label: "Khuyến mại", to: "/promotions", caret: false, icon: "gift" },
];

function NavIcon({ name }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  switch (name) {
    case "laptop":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <line x1="2" y1="20" x2="22" y2="20" />
        </svg>
      );
    case "pc":
      return (
        <svg {...props}>
          <rect x="6" y="2" width="12" height="20" rx="2" />
          <circle cx="12" cy="17" r="1" fill="currentColor" />
          <line x1="9" y1="6" x2="15" y2="6" />
        </svg>
      );
    case "accessories":
      return (
        <svg {...props}>
          <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
          <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
        </svg>
      );
    case "minipc":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="11" rx="2" />
          <line x1="7" y1="20" x2="17" y2="20" />
        </svg>
      );
    case "parts":
      return (
        <svg {...props}>
          <rect x="5" y="5" width="14" height="14" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
        </svg>
      );
    case "monitor":
      return (
        <svg {...props}>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      );
    case "gift":
    default:
      return (
        <svg {...props}>
          <rect x="3" y="8" width="18" height="4" rx="1" />
          <path d="M12 8v13" />
          <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
          <path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
        </svg>
      );
  }
}

export function StoreLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [activeMega, setActiveMega] = useState(categories[0]?.slug || "PC Gaming");
  const [scrolled, setScrolled] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [authTick, setAuthTick] = useState(0);
  const { itemCount } = useCart();
  const navigate = useNavigate();

  useEffect(() => {
    const onAuthChange = () => setAuthTick((t) => t + 1);
    window.addEventListener("nova-auth-changed", onAuthChange);
    return () => window.removeEventListener("nova-auth-changed", onAuthChange);
  }, []);

  const hasSession = Boolean(
    sessionStorage.getItem("nova-access-token") || sessionStorage.getItem("nova-auth-user"),
  );
  const sessionRole = hasSession
    ? (sessionStorage.getItem("nova-role") || "customer").toLowerCase()
    : "guest";
  const savedProfile = (() => {
    try {
      return JSON.parse(localStorage.getItem("nova-profile") || "null");
    } catch {
      return null;
    }
  })();
  const displayName = hasSession ? savedProfile?.name || "Tài khoản" : "Đăng nhập";
  const roleBadgeMap = {
    staff: { label: "Staff", path: "/staff/dashboard" },
    manager: { label: "Manager", path: "/manager/reports" },
    admin: { label: "Admin", path: "/admin/users" },
  };
  const workspaceInfo = roleBadgeMap[sessionRole] || null;
  void authTick;

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 12);
      setShowTopBtn(window.scrollY > 360);
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleLogout() {
    setAccountOpen(false);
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

  return (
    <>
      {/* Tier 1: Top Dark-Gold Promo Banner */}
      <Link to="/promotions" className="nc-promo-bar">
        <div className="p1-container nc-promo-inner">
          <span className="nc-promo-text">PCSTORE ƯU ĐÃI BUILD PC</span>
          <span className="nc-promo-cta">XEM NGAY</span>
        </div>
      </Link>

      {/* Sticky 2-Tier Dark-to-Crimson Header */}
      <header className={`nc-header-wrap ${scrolled ? "is-scrolled" : ""}`}>
        {/* Tier 2: Main Black-to-Crimson Gradient Bar */}
        <div className="nc-header-main-bar">
          <div className="p1-container nc-header-main">
            {/* Left: Mobile Trigger + Circular NC Logo + Showroom Pin */}
            <div className="nc-header-left">
              <button
                className="nc-mobile-trigger"
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-label="Mở danh mục sản phẩm"
              >
                ☰
              </button>

              <Link className="nc-brand" to="/" aria-label="PCSTORE trang chủ">
                <span className="nc-brand-emblem" aria-hidden="true">
                  <svg viewBox="0 0 40 40" width="36" height="36" fill="none">
                    <circle cx="20" cy="20" r="18" fill="#D70018" />
                    <circle cx="20" cy="20" r="14.5" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
                    <text
                      x="20"
                      y="24"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="900"
                      letterSpacing="-0.3"
                      fontFamily="system-ui, -apple-system, sans-serif"
                    >
                      PCS
                    </text>
                  </svg>
                </span>
                <span className="nc-brand-wordmark">
                  PCSTORE<span>.VN</span>
                </span>
              </Link>

              <Link
                to="/showroom"
                className="nc-pin-btn"
                title="Hệ thống Showroom PCSTORE"
                aria-label="Hệ thống Showroom"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                </svg>
              </Link>
            </div>

            {/* Center: Crisp White Search Bar */}
            <CatalogSearch />

            {/* Right: Vertical Icon + Label Actions */}
            <div className="nc-header-actions">
              {workspaceInfo ? (
                <Link className="nc-action-item" to={workspaceInfo.path} aria-label="Quản lý">
                  <span className="nc-action-icon">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </svg>
                    <span className="nc-role-pill">{workspaceInfo.label}</span>
                  </span>
                  <span className="nc-action-label">Quản lý</span>
                </Link>
              ) : (
                <>
                  <Link className="nc-action-item" to="/pc-builder">
                    <span className="nc-action-icon">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="6" y="2" width="12" height="20" rx="2" />
                        <line x1="9" y1="6" x2="15" y2="6" />
                        <line x1="9" y1="10" x2="15" y2="10" />
                        <circle cx="12" cy="17" r="1.2" fill="currentColor" />
                      </svg>
                    </span>
                    <span className="nc-action-label">Xây Dựng Cấu Hình</span>
                  </Link>
                  <Link className="nc-action-item" to="/ai-builder">
                    <span className="nc-action-icon">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="5" y="3" width="14" height="18" rx="2" />
                        <path d="M9 12h6M12 9v6" />
                      </svg>
                    </span>
                    <span className="nc-action-label">PC AI</span>
                  </Link>
                </>
              )}

              <Link className="nc-action-item nc-hide-md" to="/support">
                <span className="nc-action-icon">
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </span>
                <span className="nc-action-label">Khách Hàng Liên Hệ</span>
              </Link>

              <Link className="nc-action-item nc-hide-md" to="/pc-assembly">
                <span className="nc-action-icon">
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
                    <path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z" />
                  </svg>
                </span>
                <span className="nc-action-label">Dịch Vụ Lắp Ráp</span>
              </Link>

              {hasSession ? (
                <div
                  className={`nc-account-wrap ${accountOpen ? "is-open" : ""}`}
                  onMouseLeave={() => setAccountOpen(false)}
                >
                  <button
                    type="button"
                    className="nc-action-item nc-action-btn"
                    onClick={() => setAccountOpen((prev) => !prev)}
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    aria-label="Menu tài khoản"
                  >
                    <span className="nc-action-icon">
                      {savedProfile?.avatar ? (
                        <img
                          src={savedProfile.avatar}
                          alt={displayName}
                          className="nc-avatar-mini"
                        />
                      ) : (
                        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      )}
                    </span>
                    <span className="nc-action-label">{displayName} ▾</span>
                  </button>

                  <div className="nc-account-dropdown" role="menu">
                    <div className="nc-account-drop-head">
                      <strong>{displayName}</strong>
                      <span>{workspaceInfo ? workspaceInfo.label : "Khách hàng"}</span>
                    </div>
                    <Link to="/account" onClick={() => setAccountOpen(false)} role="menuitem">
                      <span>👤</span> Hồ sơ tài khoản
                    </Link>
                    {sessionRole === "customer" && (
                      <Link to="/orders" onClick={() => setAccountOpen(false)} role="menuitem">
                        <span>📦</span> Đơn hàng của tôi
                      </Link>
                    )}
                    {workspaceInfo && (
                      <Link to={workspaceInfo.path} onClick={() => setAccountOpen(false)} role="menuitem" className="is-accent">
                        <span>⚙</span> Vào Dashboard ({workspaceInfo.label})
                      </Link>
                    )}
                    <Link to="/support" onClick={() => setAccountOpen(false)} role="menuitem">
                      <span>💬</span> Hỗ trợ CSKH
                    </Link>
                    <button type="button" className="nc-account-logout" onClick={handleLogout} role="menuitem">
                      <span>↪</span> Đăng xuất
                    </button>
                  </div>
                </div>
              ) : (
                <Link className="nc-action-item" to="/login" aria-label="Đăng nhập">
                  <span className="nc-action-icon">
                    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                  <span className="nc-action-label">Đăng nhập</span>
                </Link>
              )}

              {(!hasSession || sessionRole === "customer") && (
                <Link className="nc-action-item" to="/cart" aria-label="Giỏ hàng">
                  <span className="nc-action-icon">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="9" cy="21" r="1" fill="currentColor" />
                      <circle cx="20" cy="21" r="1" fill="currentColor" />
                      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                    </svg>
                    <i className="nc-action-badge">{sessionRole === "customer" ? itemCount : 0}</i>
                  </span>
                  <span className="nc-action-label">Giỏ Hàng</span>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Tier 3: Solid Crimson Category Navigation Strip */}
        <div className="nc-nav-bar">
          <div className="p1-container nc-nav-inner">
            <div
              className={`nc-mega-wrap ${menuOpen ? "is-open" : ""}`}
              onMouseLeave={() => setMenuOpen(false)}
            >
              <button
                type="button"
                className="nc-cat-pill"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
                <span>DANH MỤC SẢN PHẨM</span>
              </button>

              <div className="p1-mega-dropdown" role="menu">
                <div className="p1-mega-left">
                  {categories.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/category/${encodeURIComponent(cat.slug)}`}
                      className={`p1-mega-item ${activeMega === cat.slug ? "is-active" : ""}`}
                      onMouseEnter={() => setActiveMega(cat.slug)}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className="p1-mega-item-icon">{cat.icon}</span>
                      <span className="p1-mega-item-label">{cat.name}</span>
                      <span className="p1-mega-arrow">›</span>
                    </Link>
                  ))}
                  <Link
                    to="/pc-builder"
                    className="p1-mega-item p1-mega-highlight"
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="p1-mega-item-icon">⚙</span>
                    <span className="p1-mega-item-label">Xây dựng cấu hình PC</span>
                    <span className="p1-mega-arrow">›</span>
                  </Link>
                </div>

                <div className="p1-mega-right">
                  <div className="p1-mega-right-head">
                    <strong>{activeMega}</strong>
                    <Link
                      to={`/category/${encodeURIComponent(activeMega)}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      Xem tất cả →
                    </Link>
                  </div>
                  <div className="p1-mega-sublist">
                    {(MEGA_SUBMENUS[activeMega] || []).map((sub) => (
                      <Link
                        key={sub.label}
                        to={sub.to}
                        onClick={() => setMenuOpen(false)}
                      >
                        • {sub.label}
                      </Link>
                    ))}
                  </div>
                  <div className="p1-mega-promo-strip">
                    <span>🔥 Miễn phí lắp đặt &amp; cài Windows bản quyền khi Build PC</span>
                    <Link to="/ai-builder" onClick={() => setMenuOpen(false)}>
                      Thử AI Tư vấn →
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            <nav className="nc-nav-links" aria-label="Danh mục nổi bật">
              {QUICK_NAV_ITEMS.map((item) => (
                <Link key={item.label} to={item.to} className="nc-nav-link">
                  <NavIcon name={item.icon} />
                  <span>{item.label}</span>
                  {item.caret && <span className="nc-nav-caret">▾</span>}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Mobile Drawer */}
        {menuOpen && (
          <div className="p1-mobile-drawer">
            <div className="p1-mobile-drawer-head">
              <strong>Danh mục sản phẩm</strong>
              <button type="button" onClick={() => setMenuOpen(false)}>✕</button>
            </div>
            <div className="p1-mobile-drawer-links">
              {categories.map((category) => (
                <Link
                  key={category.slug}
                  to={`/category/${encodeURIComponent(category.slug)}`}
                  onClick={() => setMenuOpen(false)}
                >
                  <span>{category.icon} {category.name}</span>
                  <i>›</i>
                </Link>
              ))}
              <Link to="/pc-builder" className="is-accent" onClick={() => setMenuOpen(false)}>
                <span>🖥 Xây dựng cấu hình PC</span>
                <i>›</i>
              </Link>
              <Link to="/ai-builder" onClick={() => setMenuOpen(false)}>
                <span>✦ Tư vấn cấu hình AI</span>
                <i>›</i>
              </Link>
              <Link to="/support" onClick={() => setMenuOpen(false)}>
                <span>💬 Hỗ trợ CSKH</span>
                <i>›</i>
              </Link>
              <Link to="/promotions" onClick={() => setMenuOpen(false)}>
                <span>🔥 Khuyến mãi Hot</span>
                <i>›</i>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="p1-main-content">
        <Outlet />
      </main>

      {/* Footer (4 Columns) */}
      <footer className="p1-footer">
        <div className="p1-container p1-footer-grid">
          <div className="p1-footer-col">
            <h4>THÔNG TIN CỬA HÀNG &amp; SHOWROOM</h4>
            <p className="p1-footer-brand-desc">
              <strong>PCSTORE.VN</strong> — Chuyên cung cấp PC Gaming, PC Đồ họa Workstation, Linh kiện chính hãng và tư vấn cấu hình chuyên sâu.
            </p>
            <ul className="p1-footer-list">
              <li><strong>Showroom Hà Nội:</strong> 377–379 Trương Định, Hoàng Mai</li>
              <li><strong>Showroom TP.HCM:</strong> 249 Lý Thường Kiệt, Quận 11</li>
              <li><strong>Giờ mở cửa:</strong> 08:30 – 21:00 (Tất cả các ngày trong tuần)</li>
            </ul>
          </div>

          <div className="p1-footer-col">
            <h4>CHÍNH SÁCH KHÁCH HÀNG</h4>
            <ul className="p1-footer-links">
              <li><Link to="/about">Giới thiệu hệ thống PCSTORE</Link></li>
              <li><Link to="/terms">Chính sách bảo hành &amp; đổi trả 15 ngày</Link></li>
              <li><Link to="/privacy">Chính sách bảo mật thông tin</Link></li>
              <li><Link to="/pc-assembly">Dịch vụ lắp ráp, vệ sinh &amp; nâng cấp PC</Link></li>
              <li><Link to="/promotions">Chương trình khuyến mãi &amp; ưu đãi</Link></li>
            </ul>
          </div>

          <div className="p1-footer-col">
            <h4>HỖ TRỢ MUA HÀNG &amp; THANH TOÁN</h4>
            <ul className="p1-footer-links">
              <li><Link to="/pc-builder">Công cụ Xây dựng cấu hình (Build PC)</Link></li>
              <li><Link to="/ai-builder">Trợ lý AI tư vấn cấu hình tự động</Link></li>
              <li><Link to="/orders">Tra cứu đơn hàng &amp; bảo hành</Link></li>
              <li><Link to="/support">Trung tâm Hỗ trợ &amp; Chat CSKH</Link></li>
              <li><Link to="/compare">So sánh thông số linh kiện</Link></li>
              {sessionRole === "admin" && (
                <li><Link to="/admin/users">Cổng quản trị hệ thống (Admin)</Link></li>
              )}
            </ul>
            <div className="p1-pay-badges">
              <span>COD</span>
              <span>Thanh toán tại showroom</span>
            </div>
          </div>

          <div className="p1-footer-col">
            <h4>TỔNG ĐÀI &amp; KẾT NỐI</h4>
            <div className="p1-footer-hotlines">
              <a href="tel:19006868">
                <small>Tư vấn mua hàng (Miễn phí)</small>
                <strong>1900 6868</strong>
              </a>
              <a href="tel:0983333388">
                <small>Hỗ trợ kỹ thuật &amp; Bảo hành</small>
                <strong>098.33333.88</strong>
              </a>
            </div>
            <div className="p1-social-row" aria-label="Mạng xã hội">
              <a className="is-fb" href="https://facebook.com" target="_blank" rel="noreferrer" title="Facebook" aria-label="Facebook">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                  <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.5V21h3z" />
                </svg>
              </a>
              <a className="is-yt" href="https://youtube.com" target="_blank" rel="noreferrer" title="YouTube" aria-label="YouTube">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                  <path d="M23 7.5a3 3 0 0 0-2.1-2.1C19 4.9 12 4.9 12 4.9s-7 0-8.9.5A3 3 0 0 0 1 7.5 31 31 0 0 0 .5 12c0 1.5.2 3 .5 4.5a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1c.3-1.5.5-3 .5-4.5s-.2-3-.5-4.5zM9.8 15.2V8.8L15.6 12l-5.8 3.2z" />
                </svg>
              </a>
              <a className="is-ig" href="https://instagram.com" target="_blank" rel="noreferrer" title="Instagram" aria-label="Instagram">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
              </a>
              <a className="is-tt" href="https://tiktok.com" target="_blank" rel="noreferrer" title="TikTok" aria-label="TikTok">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path fill="#25F4EE" d="M15.8 5.2A4.8 4.8 0 0 1 14.6 2.4h-3.1v12.4a2.6 2.6 0 1 1-1.8-2.5V9.1a5.8 5.8 0 1 0 5 5.7V8.7a7.8 7.8 0 0 0 4.5 1.4V7a4.7 4.7 0 0 1-3.4-1.8z" />
                  <path fill="#FE2C55" d="M17.4 6.4A4.8 4.8 0 0 1 16.2 3.6h-3.1V16a2.6 2.6 0 1 1-1.8-2.5v-3.2a5.8 5.8 0 1 0 5 5.7V9.9a7.8 7.8 0 0 0 4.5 1.4V8.2a4.7 4.7 0 0 1-3.4-1.8z" />
                  <path fill="#FFFFFF" d="M16.6 5.8A4.8 4.8 0 0 1 15.4 3h-3.1v12.4a2.6 2.6 0 1 1-1.8-2.5V9.7a5.8 5.8 0 1 0 5 5.7V9.3a7.8 7.8 0 0 0 4.5 1.4V7.6a4.7 4.7 0 0 1-3.4-1.8z" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        <div className="p1-footer-bottom">
          <div className="p1-container p1-footer-bottom-inner">
            <span>© 2026 PCSTORE.VN. Bảo lưu mọi quyền.</span>
            <span>Cam kết 100% linh kiện chính hãng · Xuất hóa đơn VAT đầy đủ</span>
          </div>
        </div>
      </footer>

      {/* Floating Actions Stack (Back-to-top + Support CSKH + AI Chatbot — zero overlap) */}
      {showTopBtn && (
        <button
          type="button"
          className="p1-back-to-top nc-back-to-top"
          onClick={scrollToTop}
          aria-label="Lên đầu trang"
          title="Lên đầu trang"
        >
          ↑
        </button>
      )}

      <Link
        to="/support"
        className="nc-float-support"
        aria-label="Hỗ trợ CSKH / Gửi Ticket"
        title="Hỗ trợ CSKH / Gửi Ticket"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
          <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
        </svg>
      </Link>

      {/* Existing ChatAssistant preserved untouched */}
      <ChatAssistant />
    </>
  );
}
