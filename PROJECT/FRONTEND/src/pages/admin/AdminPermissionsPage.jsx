import { Link } from "react-router-dom";
import "./admin-permissions.css";

const ROLE_PERMISSIONS = [
  {
    role: "CUSTOMER",
    title: "Khách hàng",
    description: "Mua sắm và quản lý thông tin, đơn hàng của chính mình.",
    permissions: [
      "Xem danh mục và chi tiết sản phẩm",
      "Quản lý giỏ hàng và đặt hàng",
      "Xem, theo dõi và yêu cầu hỗ trợ cho đơn hàng cá nhân",
    ],
  },
  {
    role: "STAFF",
    title: "Nhân viên",
    description: "Xử lý các công việc vận hành và hỗ trợ khách hàng.",
    permissions: [
      "Tra cứu và xử lý đơn hàng",
      "Tiếp nhận, phản hồi yêu cầu hỗ trợ",
      "Tra cứu tồn kho và yêu cầu lắp ráp",
    ],
  },
  {
    role: "MANAGER",
    title: "Quản lý",
    description: "Quản lý hoạt động cửa hàng và theo dõi hiệu quả kinh doanh.",
    permissions: [
      "Bao gồm quyền vận hành của Nhân viên",
      "Quản lý sản phẩm và tồn kho",
      "Quản trị nội dung tư vấn AI",
      "Xem báo cáo kinh doanh",
    ],
  },
  {
    role: "ADMIN",
    title: "Quản trị viên",
    description: "Quản trị tài khoản, vai trò và cấu hình hệ thống.",
    permissions: [
      "Bao gồm các quyền vận hành và quản lý",
      "Cấp tài khoản, đổi vai trò và khóa/mở khóa tài khoản",
      "Xem nhật ký kiểm toán và giám sát hệ thống",
    ],
  },
];

export function AdminPermissionsPage() {
  return (
    <div className="uc16-page">
      <header className="uc16-header">
        <div>
          <h2>Phân quyền hệ thống</h2>
          <p>Ma trận quyền truy cập theo vai trò tài khoản (RBAC).</p>
        </div>
        <span className="uc16-status"><span aria-hidden="true">●</span> Đang áp dụng</span>
      </header>

      <div className="uc16-notice">
        <span aria-hidden="true">ℹ</span>
        <p>
          Quyền hiện được gán theo vai trò. Để đổi vai trò của một tài khoản, vào{" "}
          <Link to="/admin/users">Quản lý người dùng</Link> rồi chọn <strong>Phân quyền</strong> ở dòng tài khoản.
        </p>
      </div>

      <section className="uc16-role-grid" aria-label="Quyền của từng vai trò">
        {ROLE_PERMISSIONS.map((item) => (
          <article className={`uc16-role-card is-${item.role.toLowerCase()}`} key={item.role}>
            <div className="uc16-role-card-head">
              <span className="uc16-role-icon" aria-hidden="true">
                {item.role === "CUSTOMER" ? "👤" : item.role === "STAFF" ? "🧰" : item.role === "MANAGER" ? "📊" : "🛡"}
              </span>
              <span className="uc16-role-code">{item.role}</span>
            </div>
            <h3>{item.title}</h3>
            <p className="uc16-role-description">{item.description}</p>
            <ul>
              {item.permissions.map((permission) => (
                <li key={permission}>
                  <span aria-hidden="true">✓</span>
                  {permission}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <div className="uc16-footer-action">
        <div>
          <strong>Cần thay đổi quyền cho một tài khoản?</strong>
          <span>Chọn vai trò mới trong danh sách người dùng; thay đổi được ghi vào Audit Log.</span>
        </div>
        <Link className="stf-btn-primary" to="/admin/users">Đi đến Quản lý người dùng →</Link>
      </div>
    </div>
  );
}
