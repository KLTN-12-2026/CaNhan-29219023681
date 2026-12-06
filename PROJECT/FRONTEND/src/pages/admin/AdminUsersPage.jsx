import { useCallback, useEffect, useState } from "react";
import {
  createAdminUser,
  fetchAdminUserAuditLogs,
  fetchAdminUsers,
  resetAdminUserPassword,
  updateAdminUserRole,
  updateAdminUserStatus,
} from "../../services/api.js";
import "./admin-users.css";

const RBAC_ROLES = [
  {
    key: "Customer",
    label: "Customer (Khách hàng)",
    desc: "Mua sắm, Build PC, đặt hàng, theo dõi đơn, gửi yêu cầu hỗ trợ & bảo hành.",
  },
  {
    key: "Staff",
    label: "Staff (Nhân viên)",
    desc: "Xử lý đơn hàng (/staff/orders), Helpdesk 3 cột, lập phiếu RMA, tra cứu kho (chỉ xem).",
  },
  {
    key: "Manager",
    label: "Manager (Quản lý)",
    desc: "Có toàn bộ quyền của Nhân viên, đồng thời quản lý sản phẩm và tồn kho, quản trị dữ liệu AI và xem báo cáo kinh doanh.",
  },
  {
    key: "Admin",
    label: "Admin (Quản trị viên hệ thống)",
    desc: "Cấp và quản lý tài khoản, phân quyền, thu hồi phiên đăng nhập, giám sát nhật ký và bảo trì hệ thống.",
  },
];

function roleBadgeClass(role) {
  switch (String(role || "").toLowerCase()) {
    case "admin":
      return "is-admin";
    case "manager":
      return "is-manager";
    case "staff":
      return "is-staff";
    default:
      return "is-customer";
  }
}

function logLevelClass(level) {
  switch (String(level || "").toUpperCase()) {
    case "CRITICAL":
    case "ERROR":
      return "is-red";
    case "WARN":
      return "is-amber";
    default:
      return "is-blue";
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

export function AdminUsersPage() {
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  // Modal 1: Create User
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    role: "Staff",
    password: "",
  });
  const [createdResult, setCreatedResult] = useState(null);
  const [createError, setCreateError] = useState("");

  // Modal 2: Change Role
  const [roleModalUser, setRoleModalUser] = useState(null);
  const [nextRole, setNextRole] = useState("Customer");

  // Modal 3: Lock / Unlock
  const [statusModalUser, setStatusModalUser] = useState(null);
  const [statusReason, setStatusReason] = useState("");

  // Modal 4: Reset Password
  const [resetTarget, setResetTarget] = useState(null);
  const [resetResult, setResetResult] = useState(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Modal 5: Audit Logs
  const [auditUser, setAuditUser] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchTerm(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminUsers({
        page,
        limit: 10,
        search: searchTerm,
        role: roleFilter,
        status: statusFilter,
      });
      setData(res);
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể tải danh sách người dùng." });
    } finally {
      setLoading(false);
    }
  }, [page, searchTerm, roleFilter, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateSubmit(event) {
    event.preventDefault();
    setCreateError("");
    setBusy(true);
    try {
      const res = await createAdminUser({
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || null,
        role: createForm.role,
        password: createForm.password.trim() || null,
      });
      setCreatedResult(res);
      setCreateForm({ fullName: "", email: "", phone: "", role: "Staff", password: "" });
      await loadUsers();
    } catch (err) {
      setCreateError(err?.message || "Không thể cấp phát tài khoản mới.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmRole(event) {
    event.preventDefault();
    if (!roleModalUser) return;
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const updated = await updateAdminUserRole(roleModalUser.id, nextRole);
      setRoleModalUser(null);
      setToast({
        type: "success",
        text: `Cập nhật phân quyền thành công: ${updated.email} → ${updated.role}.`,
      });
      await loadUsers();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể cập nhật phân quyền." });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmStatus(event) {
    event.preventDefault();
    if (!statusModalUser || !statusReason.trim()) return;
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const targetActive = !statusModalUser.isActive;
      await updateAdminUserStatus(statusModalUser.id, targetActive, statusReason.trim());
      setStatusModalUser(null);
      setStatusReason("");
      setToast({
        type: "success",
        text: targetActive
          ? `Đã mở khóa tài khoản ${statusModalUser.email}.`
          : `Đã khóa tài khoản ${statusModalUser.email} và thu hồi toàn bộ phiên đăng nhập.`,
      });
      await loadUsers();
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể cập nhật trạng thái tài khoản." });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResetPassword() {
    if (!resetTarget) return;
    setBusy(true);
    setToast({ type: "", text: "" });
    try {
      const res = await resetAdminUserPassword(resetTarget.id);
      setResetResult(res);
      setCopiedPwd(false);
    } catch (err) {
      setToast({ type: "error", text: err?.message || "Không thể đặt lại mật khẩu." });
    } finally {
      setBusy(false);
    }
  }

  async function openAuditLogs(user) {
    setAuditUser(user);
    setAuditLogs([]);
    setAuditLoading(true);
    try {
      const logs = await fetchAdminUserAuditLogs(user.id);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  }

  function copyText(text) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedPwd(true);
    setTimeout(() => setCopiedPwd(false), 1800);
  }

  const users = data?.items || [];

  return (
    <div className="uc14-page">
      {/* Header */}
      <div className="uc14-header">
        <div>
          <h2>Quản lý Người dùng &amp; Phân quyền</h2>
          <p>Cấp phát tài khoản nội bộ, phân quyền RBAC, khóa/thu hồi phiên và giám sát Audit Log</p>
        </div>
        <button
          type="button"
          className="stf-btn-primary"
          onClick={() => {
            setCreatedResult(null);
            setCreateError("");
            setCreateOpen(true);
          }}
        >
          + Cấp phát tài khoản mới
        </button>
      </div>

      {toast.text && (
        <div className={toast.type === "error" ? "stf-toast-error" : "stf-toast-success"}>
          {toast.text}
        </div>
      )}

      {/* 4 Stats Cards */}
      <section className="uc14-stats-grid" aria-label="Thống kê người dùng">
        <div className="uc14-stat-card">
          <span>Tổng tài khoản</span>
          <strong>{loading ? "…" : data?.totalAllUsers ?? 0}</strong>
        </div>
        <div className="uc14-stat-card">
          <span>Khách hàng (CUSTOMER)</span>
          <strong>{loading ? "…" : data?.customerCount ?? 0}</strong>
        </div>
        <div className="uc14-stat-card">
          <span>Nhân viên &amp; Quản lý</span>
          <strong>{loading ? "…" : data?.internalStaffManagerCount ?? 0}</strong>
        </div>
        <div className="uc14-stat-card is-danger">
          <span>Tài khoản đang bị khóa</span>
          <strong>{loading ? "…" : data?.lockedCount ?? 0}</strong>
        </div>
      </section>

      {/* Filter Bar & Table Card */}
      <div className="stf-card">
        <div className="stf-filter-bar">
          <div className="stf-input-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm theo Họ tên, Email, SĐT hoặc ID..."
            />
          </div>

          <div className="stf-filter-controls">
            <select
              className="stf-select"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo vai trò"
            >
              <option value="ALL">Tất cả vai trò</option>
              <option value="CUSTOMER">CUSTOMER</option>
              <option value="STAFF">STAFF</option>
              <option value="MANAGER">MANAGER</option>
              <option value="ADMIN">ADMIN</option>
            </select>

            <select
              className="stf-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo trạng thái"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Đã khóa</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="stf-empty">Đang tải danh sách tài khoản…</div>
        ) : users.length === 0 ? (
          <div className="stf-empty">Không tìm thấy tài khoản nào khớp bộ lọc.</div>
        ) : (
          <div className="stf-table-wrap">
            <table className="stf-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Họ tên</th>
                  <th>Email &amp; SĐT</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Ngày tạo</th>
                  <th className="stf-col-right">Hành động</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><span className="stf-code">{u.shortId}</span></td>
                    <td>
                      <div className="uc14-user-cell">
                        <span className="uc14-avatar">
                          {u.avatarUrl ? (
                            <img src={u.avatarUrl} alt={u.fullName} />
                          ) : (
                            (u.fullName || "U").charAt(0).toUpperCase()
                          )}
                        </span>
                        <span className="stf-cell-main">{u.fullName}</span>
                      </div>
                    </td>
                    <td>
                      <div className="stf-cell-main">{u.email}</div>
                      <div className="stf-cell-sub">{u.phone || "Chưa cập nhật SĐT"}</div>
                    </td>
                    <td>
                      <span className={`uc14-role-pill ${roleBadgeClass(u.role)}`}>
                        {u.role.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <span className={`stf-pill ${u.isActive ? "is-green" : "is-red"}`}>
                        {u.isActive ? "Hoạt động" : "Đã khóa (Inactive)"}
                      </span>
                    </td>
                    <td className="stf-cell-muted">{formatDateTime(u.createdAt)}</td>
                    <td className="stf-col-right">
                      <div className="uc14-actions">
                        <button
                          type="button"
                          className="stf-btn-outline stf-btn-sm"
                          onClick={() => {
                            setRoleModalUser(u);
                            setNextRole(u.role);
                          }}
                        >
                          Phân quyền
                        </button>
                        <button
                          type="button"
                          className={u.isActive ? "stf-btn-danger-outline stf-btn-sm" : "stf-btn-success stf-btn-sm"}
                          onClick={() => {
                            setStatusModalUser(u);
                            setStatusReason("");
                          }}
                        >
                          {u.isActive ? "Khóa" : "Mở khóa"}
                        </button>
                        <button
                          type="button"
                          className="stf-btn-ghost stf-btn-sm"
                          onClick={() => {
                            setResetTarget(u);
                            setResetResult(null);
                          }}
                        >
                          Đặt lại MK
                        </button>
                        <button
                          type="button"
                          className="stf-btn-ghost stf-btn-sm"
                          onClick={() => openAuditLogs(u)}
                        >
                          Nhật ký
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(data?.totalPages || 1) > 1 && (
          <div className="uc14-pagination">
            <button
              type="button"
              className="stf-btn-ghost stf-btn-sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ‹ Trước
            </button>
            <span>
              Trang <strong>{data.page}</strong> / {data.totalPages} ({data.totalCount} tài khoản)
            </span>
            <button
              type="button"
              className="stf-btn-ghost stf-btn-sm"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
            >
              Sau ›
            </button>
          </div>
        )}
      </div>

      {/* ================= MODAL 1: CREATE USER ================= */}
      {createOpen && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "540px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Cấp phát tài khoản mới</h2>
                <p>Mật khẩu được mã hóa BCrypt an toàn và ghi nhận Audit Log</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setCreateOpen(false)}>✕</button>
            </div>
            {createdResult ? (
              <div className="stf-modal-body">
                <div className="stf-toast-success">
                  Đã tạo tài khoản <strong>{createdResult.user.email}</strong> ({createdResult.user.role}) thành công!
                </div>
                <div className="uc14-temp-pwd-box">
                  <span>Mật khẩu tạm thời:</span>
                  <div>
                    <code>{createdResult.temporaryPassword}</code>
                    <button
                      type="button"
                      className="stf-btn-outline stf-btn-sm"
                      onClick={() => copyText(createdResult.temporaryPassword)}
                    >
                      {copiedPwd ? "Đã chép ✓" : "Sao chép"}
                    </button>
                  </div>
                </div>
                <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                  <button type="button" className="stf-btn-primary" onClick={() => setCreateOpen(false)}>
                    Hoàn tất
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateSubmit} className="stf-modal-body">
                {createError && <div className="stf-toast-error">{createError}</div>}
                <label className="stf-form-field">
                  <span>Họ và tên *</span>
                  <input required value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} placeholder="Nguyễn Văn Nhân Viên" />
                </label>
                <div className="stf-order-info-grid">
                  <label className="stf-form-field">
                    <span>Email đăng nhập *</span>
                    <input type="email" required value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="staff2@pcstore.vn" />
                  </label>
                  <label className="stf-form-field">
                    <span>Số điện thoại (10 số VN)</span>
                    <input value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="0912345678" />
                  </label>
                </div>
                <div className="stf-order-info-grid">
                  <label className="stf-form-field">
                    <span>Vai trò RBAC *</span>
                    <select value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}>
                      <option value="Customer">Customer</option>
                      <option value="Staff">Staff</option>
                      <option value="Manager">Manager</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </label>
                  <label className="stf-form-field">
                    <span>Mật khẩu tạm (để trống = tự sinh)</span>
                    <input value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} placeholder="Tự sinh mạnh 12 ký tự" />
                  </label>
                </div>
                <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                  <button type="button" className="stf-btn-ghost" onClick={() => setCreateOpen(false)}>Hủy</button>
                  <button type="submit" className="stf-btn-primary" disabled={busy}>
                    {busy ? "Đang tạo…" : "Cấp phát tài khoản"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL 2: RBAC ROLE ASSIGNMENT ================= */}
      {roleModalUser && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "560px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Phân quyền vai trò (RBAC)</h2>
                <p>Tài khoản: <strong>{roleModalUser.fullName}</strong> ({roleModalUser.email})</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setRoleModalUser(null)}>✕</button>
            </div>
            <form onSubmit={handleConfirmRole} className="stf-modal-body">
              <div className="uc14-role-cards">
                {RBAC_ROLES.map((r) => (
                  <label key={r.key} className={`uc14-role-card ${nextRole === r.key ? "is-selected" : ""}`}>
                    <input
                      type="radio"
                      name="rbacRole"
                      checked={nextRole === r.key}
                      onChange={() => setNextRole(r.key)}
                    />
                    <div>
                      <strong>{r.label}</strong>
                      <small>{r.desc}</small>
                    </div>
                  </label>
                ))}
              </div>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setRoleModalUser(null)}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={busy}>
                  {busy ? "Đang lưu…" : "Lưu phân quyền mới"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: LOCK / UNLOCK ACCOUNT ================= */}
      {statusModalUser && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "500px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>{statusModalUser.isActive ? "Xác nhận Khóa tài khoản" : "Mở khóa tài khoản"}</h2>
                <p>{statusModalUser.fullName} ({statusModalUser.email})</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setStatusModalUser(null)}>✕</button>
            </div>
            <form onSubmit={handleConfirmStatus} className="stf-modal-body">
              {statusModalUser.isActive && (
                <div className="stf-toast-error">
                  Khi khóa tài khoản, hệ thống sẽ <strong>thu hồi ngay toàn bộ phiên đăng nhập (user_sessions)</strong> và chặn truy cập API tức thì.
                </div>
              )}
              <label className="stf-form-field">
                <span>Lý do {statusModalUser.isActive ? "khóa" : "mở khóa"} (bắt buộc) *</span>
                <textarea
                  rows="3"
                  required
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="VD: Vi phạm chính sách / Nhân viên nghỉ việc / Khôi phục sau khi xác minh..."
                />
              </label>
              <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setStatusModalUser(null)}>Hủy</button>
                <button
                  type="submit"
                  className={statusModalUser.isActive ? "stf-btn-danger" : "stf-btn-success"}
                  disabled={busy || !statusReason.trim()}
                >
                  {busy
                    ? "Đang xử lý…"
                    : statusModalUser.isActive
                      ? "Xác nhận Khóa tài khoản"
                      : "Xác nhận Mở khóa"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 4: RESET PASSWORD ================= */}
      {resetTarget && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "480px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Đặt lại mật khẩu</h2>
                <p>{resetTarget.fullName} ({resetTarget.email})</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setResetTarget(null)}>✕</button>
            </div>
            <div className="stf-modal-body">
              {resetResult ? (
                <>
                  <div className="stf-toast-success">
                    Đã đặt lại mật khẩu bằng BCrypt và thu hồi các phiên cũ thành công!
                  </div>
                  <div className="uc14-temp-pwd-box">
                    <span>Mật khẩu tạm mới (gửi cho người dùng):</span>
                    <div>
                      <code>{resetResult.temporaryPassword}</code>
                      <button
                        type="button"
                        className="stf-btn-outline stf-btn-sm"
                        onClick={() => copyText(resetResult.temporaryPassword)}
                      >
                        {copiedPwd ? "Đã chép ✓" : "Sao chép"}
                      </button>
                    </div>
                  </div>
                  <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                    <button type="button" className="stf-btn-primary" onClick={() => setResetTarget(null)}>
                      Đóng
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="stf-cell-muted">
                    Hệ thống sẽ sinh một mật khẩu tạm thời ngẫu nhiên có độ mạnh cao (12 ký tự gồm chữ hoa, thường, số, ký tự đặc biệt), mã hóa bằng <strong>BCrypt</strong> và thu hồi phiên đăng nhập hiện tại của tài khoản này.
                  </p>
                  <div className="stf-modal-foot" style={{ padding: "12px 0 0", background: "transparent" }}>
                    <button type="button" className="stf-btn-ghost" onClick={() => setResetTarget(null)}>Hủy</button>
                    <button type="button" className="stf-btn-primary" disabled={busy} onClick={handleConfirmResetPassword}>
                      {busy ? "Đang tạo…" : "Xác nhận đặt lại mật khẩu"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 5: USER AUDIT LOGS ================= */}
      {auditUser && (
        <div className="stf-modal-overlay" role="dialog" aria-modal="true">
          <div className="stf-modal" style={{ maxWidth: "780px" }}>
            <div className="stf-modal-head">
              <div>
                <h2>Nhật ký hoạt động (Audit Logs)</h2>
                <p>{auditUser.fullName} ({auditUser.email}) — 50 bản ghi gần nhất</p>
              </div>
              <button type="button" className="stf-modal-close" onClick={() => setAuditUser(null)}>✕</button>
            </div>
            <div className="stf-modal-body">
              {auditLoading ? (
                <div className="stf-empty">Đang tải nhật ký hoạt động…</div>
              ) : auditLogs.length === 0 ? (
                <div className="stf-empty">Chưa có bản ghi nhật ký nào cho tài khoản này.</div>
              ) : (
                <div className="stf-table-wrap">
                  <table className="stf-table">
                    <thead>
                      <tr>
                        <th>Thời gian</th>
                        <th>Cấp độ</th>
                        <th>Địa chỉ IP</th>
                        <th>Hành động / Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="stf-cell-muted" style={{ whiteSpace: "nowrap" }}>
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td>
                            <span className={`stf-pill ${logLevelClass(log.logLevel)}`}>
                              {log.logLevel}
                            </span>
                          </td>
                          <td><span className="stf-sku">{log.ipAddress || "127.0.0.1"}</span></td>
                          <td>{log.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
