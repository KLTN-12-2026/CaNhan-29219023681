import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { categories } from "../data/products.js";
import { useCart } from "../context/CartContext.jsx";
import { ChatAssistant } from "./ChatAssistant.jsx";

export function StoreLayout() {
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === "/";

  function search(event) {
    event.preventDefault();
    navigate(`/products?q=${encodeURIComponent(query.trim())}`);
  }

  return (
    <>
      <div className="topline">
        <div className="container topline-inner">
          <nav className="utility-links">
            <Link to="/products">Hệ thống cửa hàng</Link>
            <Link to="/products">Đánh giá</Link>
            <Link to="/orders">Tra cứu đơn hàng</Link>
          </nav>
        </div>
      </div>
      <header className="site-header">
        <div className="container header-main">
          <button className="mobile-menu" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Mở danh mục">☰</button>
          <Link className="brand" to="/" aria-label="NOVA PC trang chủ">
            <span className="brand-mark">N</span>
            <span className="brand-name">NOVA<span>PC</span><small>BUILD YOUR NEXT LEVEL</small></span>
          </Link>
          <form className="search-box" onSubmit={search}>
            <span>⌕</span>
            <input aria-label="Tìm kiếm sản phẩm" placeholder="Tìm linh kiện, PC, laptop..." value={query} onChange={(event) => setQuery(event.target.value)} />
            {query && <button type="button" className="clear-search" onClick={() => setQuery("")} aria-label="Xóa tìm kiếm">×</button>}
            <button type="submit" className="search-submit">Tìm</button>
          </form>
          <div className="header-actions">
            <Link className="header-discount" to="/promotions">Khuyến mãi</Link>
            <Link className="header-action" to="/account"><span className="action-icon">♙</span><span><small>Xin chào</small><strong>Tài khoản</strong></span></Link>
            <Link className="header-cart" to="/cart">Giỏ hàng <i>{itemCount}</i></Link>
          </div>
        </div>
        {menuOpen && (
          <div className="mobile-drawer">
            {categories.map((category) => (
              <Link key={category.slug} to={`/category/${encodeURIComponent(category.slug)}`} onClick={() => setMenuOpen(false)}>{category.icon} {category.name}</Link>
            ))}
            <Link to="/pc-builder" onClick={() => setMenuOpen(false)}>PC Builder</Link>
            <Link to="/ai-builder" onClick={() => setMenuOpen(false)}>PC AI</Link>
            <Link to="/pc-assembly" onClick={() => setMenuOpen(false)}>Lắp ráp PC</Link>
          </div>
        )}
        {!isHome && <nav className={`main-nav ${menuOpen ? "menu-open" : ""}`}>
          <div className="container nav-inner">
            <div className="nav-category-wrap">
              <button className="category-nav" type="button" onClick={() => setMenuOpen(!menuOpen)}>☰ DANH MỤC SẢN PHẨM</button>
              <div className="category-dropdown">
                {categories.map((category) => <Link key={category.slug} to={`/category/${encodeURIComponent(category.slug)}`} onClick={() => setMenuOpen(false)}>{category.icon} {category.name}<span>›</span></Link>)}
              </div>
            </div>
            <NavLink to="/category/PC%20Gaming">PC Gaming</NavLink>
            <NavLink to="/category/Laptop">Laptop</NavLink>
            <NavLink to="/category/Linh%20ki%E1%BB%87n%20PC">Linh kiện PC</NavLink>
            <NavLink to="/category/M%C3%A0n%20h%C3%ACnh">Màn hình</NavLink>
            <NavLink to="/category/Gaming%20Gear">Gaming Gear</NavLink>
            <NavLink to="/promotions" className="nav-promotions">Khuyến mãi</NavLink>
            <NavLink to="/pc-builder" className="nav-builder">⚙ PC BUILDER</NavLink>
            <NavLink to="/ai-builder" className="nav-ai">✦ PC AI</NavLink>
            <NavLink to="/pc-assembly" className="nav-assembly">Lắp ráp PC</NavLink>
          </div>
        </nav>}
      </header>
      <main><Outlet /></main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div><Link className="brand footer-brand" to="/"><span className="brand-mark">N</span><span className="brand-name">NOVA<span>PC</span><small>BUILD YOUR NEXT LEVEL</small></span></Link><p>Đồng hành cùng bạn trên mọi hành trình công nghệ.</p></div>
          <div><strong>Hỗ trợ khách hàng</strong><Link to="/products">Tìm sản phẩm</Link><Link to="/promotions">Khuyến mãi & mã giảm giá</Link><Link to="/assembly-requests">Yêu cầu lắp ráp của tôi</Link><Link to="/orders">Tra cứu đơn hàng</Link><Link to="/account">Tài khoản của tôi</Link></div>
          <div><strong>Mua sắm</strong><Link to="/category/PC%20Gaming">PC Gaming</Link><Link to="/category/Linh%20ki%E1%BB%87n%20PC">Linh kiện máy tính</Link><Link to="/pc-builder">Tự build PC</Link><Link to="/pc-assembly">Dịch vụ lắp ráp PC</Link></div>
          <div><strong>Tư vấn mua hàng</strong><a href="tel:19006868" className="footer-hotline">1900 6868</a><small>Hỗ trợ kỹ thuật 24/7</small><Link to="/admin">Quản trị cửa hàng · cần quyền Admin</Link></div>
        </div>
        <div className="container footer-bottom footer-bottom-bar">
          <div className="footer-social" aria-label="Mạng xã hội">
            <span>Theo dõi</span>
            <a href="https://facebook.com" target="_blank" rel="noreferrer">Fb</a>
            <a href="https://youtube.com" target="_blank" rel="noreferrer">Yt</a>
            <a href="https://instagram.com" target="_blank" rel="noreferrer">Ig</a>
          </div>
          <span>© 2026 NOVA PC · Cửa hàng linh kiện & máy tính</span>
        </div>
      </footer>
      <ChatAssistant />
    </>
  );
}
