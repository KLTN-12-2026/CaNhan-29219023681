import { NavLink } from "react-router-dom";

const items = [
  ["/manager/reports", "📈", "Báo cáo Kinh doanh"],
  ["/manager/ai", "🤖", "Quản trị AI & Tri thức"],
  ["/manager/products", "🖥️", "Quản lý Sản phẩm"],
  ["/staff/dashboard", "▦", "Tổng quan ca làm việc"],
  ["/staff/orders", "📋", "Xử lý đơn hàng"],
  ["/staff/support", "💬", "Hỗ trợ & Tư vấn"],
  ["/staff/assembly", "🛠", "Yêu cầu lắp ráp"],
  ["/staff/inventory", "📦", "Tra cứu sản phẩm & Tồn kho"],
];

export function ManagerNavigation({ onNavigate }) {
  return (
    <nav className="stf-nav" aria-label="Chức năng quản lý và vận hành">
      {items.map(([path, icon, label]) => (
        <NavLink key={path} to={path} onClick={onNavigate}
          className={({ isActive }) => `stf-nav-item ${isActive ? "is-active" : ""}`}>
          <span className="stf-nav-icon" aria-hidden="true">{icon}</span>
          <span className="stf-nav-label">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
