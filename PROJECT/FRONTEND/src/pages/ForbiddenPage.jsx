import { Link } from "react-router-dom";

const ROLE_HOME = {
  admin: { path: "/admin/dashboard", label: "Vào trang Quản trị (Admin)" },
  manager: { path: "/manager/dashboard", label: "Vào trang Quản lý (Manager)" },
  staff: { path: "/staff/dashboard", label: "Vào trang Nhân viên (Staff)" },
  customer: { path: "/", label: "Quay về Trang chủ cửa hàng" },
};

const ROLE_NAMES = {
  admin: "Admin (Quản trị viên)",
  manager: "Manager (Quản lý)",
  staff: "Staff (Nhân viên)",
  customer: "Customer (Khách hàng)",
};

export function ForbiddenPage() {
  const role = (sessionStorage.getItem("nova-role") || "customer").toLowerCase();
  const home = ROLE_HOME[role] || ROLE_HOME.customer;

  return (
    <div className="p7-page">
      <div className="p1-container">
        <section className="p7-empty-card" style={{ maxWidth: "620px", margin: "28px auto" }}>
          <div
            className="p7-empty-icon"
            style={{ background: "#FEF2F2", color: "#D70018", fontWeight: 900, fontSize: "26px" }}
            aria-hidden="true"
          >
            403
          </div>
          <h1>Không có quyền truy cập (Access Denied)</h1>
          <p>
            Tài khoản hiện tại của bạn đang có vai trò{" "}
            <strong style={{ color: "#1A1A1A" }}>{ROLE_NAMES[role] || role}</strong> và không được phép truy cập vào khu vực này.
          </p>
          <div className="p7-empty-actions">
            <Link to={home.path} className="p7-btn-primary">
              {home.label}
            </Link>
            <Link to="/" className="p7-btn-neutral">
              Về Trang chủ
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
