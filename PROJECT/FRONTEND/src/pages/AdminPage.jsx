import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { products as demoProducts } from "@catalog/products.js";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";

export function AdminPage({ initialRole = "admin" }) {
  const [activeSection, setActiveSection] = useState(
    initialRole === "staff" ? "orders"
      : initialRole === "manager" ? "reports"
        : "users",
  ); // 'products', 'product-editor', 'orders', 'order-detail', 'rma', 'support', 'reports', 'ai-knowledge', 'ai-prompt'
  const [editingProductId, setEditingProductId] = useState(null);
  const [selectedOrderInternal, setSelectedOrderInternal] = useState(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReasonRadio, setCancelReasonRadio] = useState("Hết hàng trong kho");
  const [cancelNote, setCancelNote] = useState("");
  const [rmaModalOpen, setRmaModalOpen] = useState(false);

  // New States: AI Conversion Funnel & PC Builder Analytics (Image 1)
  const [conversionTimeframe, setConversionTimeframe] = useState("30d");

  // New States: User & RBAC Management (Image 4, Image 6)
  const [usersList, setUsersList] = useState([
    {
      id: "usr-1",
      name: "Nguyen Van A",
      email: "user_a@example.com",
      phone: "098xxxxxxx",
      role: "Customer",
      roleLabel: "Customer",
      joinedDate: "10/01/2026",
      lastLogin: "1 giờ trước",
      status: "active",
    },
    {
      id: "usr-2",
      name: "Tran Thi B",
      email: "staff_b@pcstore.vn",
      phone: "091xxxxxxx",
      role: "Staff",
      roleLabel: "Staff (Kỹ thuật/Bán hàng)",
      joinedDate: "15/03/2026",
      lastLogin: "10 phút trước",
      status: "active",
    },
    {
      id: "usr-3",
      name: "Le Van C",
      email: "spamer@example.com",
      phone: "090xxxxxxx",
      role: "Customer",
      roleLabel: "Customer",
      joinedDate: "02/05/2026",
      lastLogin: "3 ngày trước",
      status: "blocked",
    },
    {
      id: "usr-4",
      name: "Pham Minh D",
      email: "admin@pcstore.vn",
      phone: "096xxxxxxx",
      role: "Admin",
      roleLabel: "Quản trị viên (Admin)",
      joinedDate: "01/01/2026",
      lastLogin: "5 phút trước",
      status: "active",
    },
    {
      id: "usr-5",
      name: "Hoang Quoc E",
      email: "manager_kho@pcstore.vn",
      phone: "097xxxxxxx",
      role: "Manager",
      roleLabel: "Quản lý kho (Manager)",
      joinedDate: "12/02/2026",
      lastLogin: "2 giờ trước",
      status: "active",
    },
  ]);
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [userDateFilter, setUserDateFilter] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState([]);

  // Modals: User RBAC, Activity Logs, Quick Reset Password, Alert Config
  const [createUserModalOpen, setCreateUserModalOpen] = useState(false);
  const [editingUserTarget, setEditingUserTarget] = useState(null);
  const [newUserData, setNewUserData] = useState({
    fullName: "",
    email: "",
    phone: "",
    branch: "Showroom Hà Nội",
    role: "Staff",
    permRevenue: false,
    permHighOrder: true,
    permAiVector: false,
    tempPassword: "PCStore@2026#",
    forceChangePass: true,
  });

  const [userLogsModalOpen, setUserLogsModalOpen] = useState(false);
  const [selectedLogUser, setSelectedLogUser] = useState({
    name: "Tran Thi B",
    email: "staff_b@pcstore.vn",
  });

  const [resetPassModalOpen, setResetPassModalOpen] = useState(false);
  const [selectedResetUser, setSelectedResetUser] = useState({
    name: "Tran Thi B",
    email: "staff_b@pcstore.vn",
  });
  const [resetPassMethod, setResetPassMethod] = useState("random");
  const [generatedPass, setGeneratedPass] = useState("8k#dM9!xZ");

  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertChannels, setAlertChannels] = useState({
    telegram: true,
    telegramBot: "@pcstore_ops_bot",
    email: true,
    emailList: "devops-alerts@pcstore.vn, cto@pcstore.vn",
    discord: false,
    discordWebhook: "https://discord.com/api/webhooks/example",
  });
  const [alertTriggers, setAlertTriggers] = useState({
    cpuRam: true,
    api5xx: true,
    diskLow: true,
    dbPool: true,
  });
  const [alertCooldown, setAlertCooldown] = useState("15m");

  // System Monitor & Maintenance States (Image 7, Image 8)
  const [systemAutoRefresh, setSystemAutoRefresh] = useState(true);
  const [logSeverityFilter, setLogSeverityFilter] = useState("all");
  const [logServiceFilter, setLogServiceFilter] = useState("all");
  const [logSearchQuery, setLogSearchQuery] = useState("");
  const [backupScheduleEnabled, setBackupScheduleEnabled] = useState(true);
  const [systemSubmenuOpen, setSystemSubmenuOpen] = useState(true);
  const [expandedLogId, setExpandedLogId] = useState(null);

  const [backupSnapshots, setBackupSnapshots] = useState([
    {
      id: "bk-1",
      filename: "pcstore_full_20261125_0200.dump",
      createdAt: "Hôm nay, 02:00",
      size: "4.2 GB",
      type: "Tự động (Full)",
      status: "Thành công",
    },
    {
      id: "bk-2",
      filename: "pcstore_manual_pre_update.dump",
      createdAt: "Hôm qua, 18:30",
      size: "4.1 GB",
      type: "Thủ công",
      status: "Thành công",
    },
    {
      id: "bk-3",
      filename: "pcstore_full_20261124_0200.dump",
      createdAt: "24/11, 02:00",
      size: "4.0 GB",
      type: "Tự động (Full)",
      status: "Thành công",
    },
  ]);

  // Search & Global Header State
  const [globalSearch, setGlobalSearch] = useState("");

  // Product List Filters & State
  const [selectedProductIds, setSelectedProductIds] = useState(["SKU-CPU-001", "SKU-VGA-099"]);
  const [prodCategoryFilter, setProdCategoryFilter] = useState("all");
  const [prodBrandFilter, setProdBrandFilter] = useState("all");
  const [prodStatusFilter, setProdStatusFilter] = useState("all");
  const [prodStockFilter, setProdStockFilter] = useState("all");

  // Orders Admin State
  const [orderStatusTab, setOrderStatusTab] = useState("pending_review"); // 'pending_review', 'approved_pack', 'shipping', 'completed', 'cancelled'
  const [selectedAdminOrderIds, setSelectedAdminOrderIds] = useState(["ORD-2026-101"]);

  // Reports Filter State
  const [reportPeriod, setReportPeriod] = useState("month");

  // Support / Chat State
  const [activeTicketId, setActiveTicketId] = useState("TK-2026-108");
  const [staffOnline, setStaffOnline] = useState(true);
  const [supportStaffNote, setSupportStaffNote] = useState("Khách hỏi nâng cấp RAM, đã hướng dẫn bật XMP trong BIOS...");
  const [supportReplyInput, setSupportReplyInput] = useState("");
  const [supportMessages, setSupportMessages] = useState([
    {
      id: "msg-1",
      sender: "customer",
      time: "09:40",
      text: "Chào shop, mình mua Main B760M của shop tuần trước thì lắp được thanh RAM 6000MHz này không?",
    },
    {
      id: "msg-2",
      sender: "staff",
      time: "09:42",
      text: "Chào anh A, em kiểm tra thấy Mainboard của anh hỗ trợ tối đa 7200MHz (OC), nên lắp hoàn toàn tương thích nhé ạ.",
    },
  ]);

  // AI Prompt & Logs State
  const [aiModel, setAiModel] = useState("GPT-4o");
  const [temperature, setTemperature] = useState(0.3);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [topP, setTopP] = useState(0.9);
  const [aiScriptTab, setAiScriptTab] = useState("gaming");
  const [systemPersonaText, setSystemPersonaText] = useState(
    `1   Nhập hướng dẫn vai trò: Bạn là trợ lý tư vấn cấu hình PC chuyên nghiệp của
2   PCSTORE. Luôn ưu tiên độ tương thích socket, công suất nguồn PSU và ngân sách
3   khách hàng...
4
5
6
7
8
9
10`
  );

  // AI Knowledge & pgvector State
  const [isSyncingVector, setIsSyncingVector] = useState(false);
  const [rulesState, setRulesState] = useState({
    socket: true,
    ram: true,
    psu: true,
  });

  // Product Editor Form State (Image 3)
  const [editorData, setEditorData] = useState({
    name: "Intel Core i7-13700K",
    sku: "SKU-CPU-001",
    category: "CPU",
    brand: "Intel",
    shortDesc: "Bộ vi xử lý Intel Core i7 thế hệ 13 mạnh mẽ cho gaming và đồ họa",
    detailDesc: "16 Cores (8 P-cores + 8 E-cores) và 24 Threads, kiến trúc Raptor Lake đỉnh cao...",
    socket: "LGA1700",
    coresThreads: "16 Cores / 24 Threads",
    baseClock: "3.4",
    boostClock: "5.4",
    tdp: "125",
    ramSupport: "DDR4 / DDR5",
    cache: "30 MB Intel Smart Cache",
    igpu: "Intel UHD Graphics 770",
    listPrice: "10500000",
    salePrice: "8990000",
    warrantyMonths: "36 Tháng",
    installment0: true,
    initialStock: "18",
    lowStockAlert: "5",
    outOfStockBehavior: "auto_out_of_stock", // 'allow_backorder' | 'auto_out_of_stock'
    status: "active",
  });

  // RMA State (Image 2)
  const [rmaInspection, setRmaInspection] = useState("valid_exchange"); // 'valid_exchange', 'forward_tech', 'reject'
  const [rmaResolution, setRmaResolution] = useState("new_exchange_1_1"); // 'new_exchange_1_1', 'refund_vietqr', 'send_warranty'
  const [rmaInternalNote, setRmaInternalNote] = useState("");

  function handleSendSupportReply(e) {
    if (e) e.preventDefault();
    if (!supportReplyInput.trim()) return;
    setSupportMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}`,
        sender: "staff",
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        text: supportReplyInput.trim(),
      },
    ]);
    setSupportReplyInput("");
  }

  function handleSelectAllProducts(e) {
    if (e.target.checked) {
      setSelectedProductIds(["SKU-CPU-001", "SKU-VGA-099", "SKU-RAM-042"]);
    } else {
      setSelectedProductIds([]);
    }
  }

  function handleToggleProductId(sku) {
    setSelectedProductIds((prev) =>
      prev.includes(sku) ? prev.filter((id) => id !== sku) : [...prev, sku]
    );
  }

  const canManageUsers = initialRole === "admin";
  const canManageSystem = initialRole === "admin";
  const canManageAi = initialRole === "admin";
  const canViewReports = initialRole === "manager" || initialRole === "admin";
  const canManageProducts = initialRole === "staff" || initialRole === "manager" || initialRole === "admin";

  return (
    <div className="admin-wireframe-layout">
      {/* Top Header */}
      <header className="admin-global-header">
        <div className="admin-brand-col">
          <Link to="/admin" className="admin-brand-link">
            <span className="admin-pc-icon">💻</span>
            <strong>
              {initialRole === "staff" ? "PCSTORE Nhân viên"
                : initialRole === "manager" ? "PCSTORE Quản lý"
                  : "PCSTORE Admin"}
            </strong>
          </Link>
        </div>

        <div className="admin-search-col">
          <div className="admin-search-input-box">
            <span className="search-icon">⌕</span>
            <input
              type="text"
              placeholder="Tìm theo tên linh kiện, SKU, danh mục, mã đơn..."
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="admin-user-col">
          <div className="admin-user-pill">
            <span className="user-avatar-circle">👤</span>
            <span>
              {initialRole === "staff" ? "Nhân viên"
                : initialRole === "manager" ? "Quản lý"
                  : "Quản trị viên"}
            </span>
            <span className="arrow-down">▾</span>
          </div>
          <Link to="/" className="view-storefront-btn" title="Mở trang khách hàng">
            Mở Store ↗
          </Link>
        </div>
      </header>

      <div className="admin-main-grid">
        {/* Left Sidebar */}
        <aside className="admin-sidebar-menu">
          <div className="sidebar-section-label">KHÔNG GIAN QUẢN TRỊ</div>

          {canViewReports && <button
            type="button"
            className={`admin-nav-item ${activeSection === "reports" ? "is-active" : ""}`}
            onClick={() => setActiveSection("reports")}
          >
            <span className="nav-icon">📊</span>
            <span>Báo cáo kinh doanh</span>
          </button>}

          {canViewReports && <button
            type="button"
            className={`admin-nav-item ${activeSection === "ai-conversion" ? "is-active" : ""}`}
            onClick={() => setActiveSection("ai-conversion")}
          >
            <span className="nav-icon">📈</span>
            <span>Hiệu quả AI &amp; PC Builder</span>
          </button>}

          {canManageProducts && <button
            type="button"
            className={`admin-nav-item ${activeSection === "products" || activeSection === "product-editor" ? "is-active" : ""}`}
            onClick={() => setActiveSection("products")}
          >
            <span className="nav-icon">⚙</span>
            <span>Quản lý sản phẩm &amp; Linh kiện</span>
          </button>}

          <button
            type="button"
            className={`admin-nav-item ${activeSection === "orders" || activeSection === "order-detail" ? "is-active" : ""}`}
            onClick={() => setActiveSection("orders")}
          >
            <span className="nav-icon">📋</span>
            <span>Quản lý đơn hàng</span>
            <span className="nav-badge-count">12 mới</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeSection === "rma" ? "is-active" : ""}`}
            onClick={() => {
              setActiveSection("rma");
              setRmaModalOpen(true);
            }}
          >
            <span className="nav-icon">🔄</span>
            <span>Xử lý RMA &amp; Đổi trả</span>
          </button>

          <button
            type="button"
            className={`admin-nav-item ${activeSection === "support" ? "is-active" : ""}`}
            onClick={() => setActiveSection("support")}
          >
            <span className="nav-icon">💬</span>
            <span>Hỗ trợ khách hàng</span>
            <span className="nav-badge-count">3</span>
          </button>

          {canManageAi && <div className="sidebar-group-heading">QUẢN TRỊ AI TƯ VẤN</div>}

          {canManageAi && <button
            type="button"
            className={`admin-nav-item ${activeSection === "ai-knowledge" ? "is-active" : ""}`}
            onClick={() => setActiveSection("ai-knowledge")}
          >
            <span className="nav-icon">🧠</span>
            <span>Cơ sở tri thức &amp; Quy tắc</span>
          </button>}

          {canManageAi && <button
            type="button"
            className={`admin-nav-item ${activeSection === "ai-prompt" ? "is-active" : ""}`}
            onClick={() => setActiveSection("ai-prompt")}
          >
            <span className="nav-icon">🤖</span>
            <span>System Prompt &amp; AI Logs</span>
          </button>}

          {canManageUsers && <div className="sidebar-section-label" style={{ marginTop: "24px" }}>QUẢN TRỊ HỆ THỐNG</div>}

          {canManageUsers && <button
            type="button"
            className={`admin-nav-item ${activeSection === "users" ? "is-active" : ""}`}
            onClick={() => setActiveSection("users")}
          >
            <span className="nav-icon">👥</span>
            <span>Quản lý người dùng &amp; Phân quyền</span>
          </button>}

          {canManageSystem && (
            <div className="admin-nav-group">
            <button
              type="button"
              className={`admin-nav-item has-sub ${activeSection === "system-monitor" || activeSection === "system-maintenance" ? "is-parent-active" : ""}`}
              onClick={() => setSystemSubmenuOpen(!systemSubmenuOpen)}
            >
              <span className="nav-icon">🖥</span>
              <span style={{ flex: 1, textAlign: "left" }}>Giám sát &amp; Bảo trì hệ thống</span>
              <span style={{ fontSize: "11px", opacity: 0.7 }}>{systemSubmenuOpen ? "▾" : "▸"}</span>
            </button>
            {systemSubmenuOpen && (
              <div className="admin-subnav-list">
                <button
                  type="button"
                  className={`admin-subnav-item ${activeSection === "system-monitor" ? "is-active" : ""}`}
                  onClick={() => setActiveSection("system-monitor")}
                >
                  <span className="nav-icon">📑</span>
                  <span>Giám sát log &amp; Hiệu năng</span>
                </button>
                <button
                  type="button"
                  className={`admin-subnav-item ${activeSection === "system-maintenance" ? "is-active" : ""}`}
                  onClick={() => setActiveSection("system-maintenance")}
                >
                  <span className="nav-icon">💾</span>
                  <span>Bảo trì hệ thống &amp; Sao lưu</span>
                </button>
              </div>
            )}
          </div>
          )}

          <button
            type="button"
            className="admin-nav-item"
            onClick={() => alert("Cài đặt cấu hình hệ thống PCSTORE.")}
          >
            <span className="nav-icon">⚙</span>
            <span>Cài đặt hệ thống</span>
          </button>

          <div className="admin-sidebar-footer">
            <strong>PCSTORE Admin Portal</strong>
            <small>Quản trị &amp; kiểm soát truy cập</small>
          </div>
        </aside>

        {/* Right Main Content */}
        <section className="admin-view-container">
          {/* =========================================================================
              VIEW 1: DANH SÁCH SẢN PHẨM & LINH KIỆN (Image 1)
              ========================================================================= */}
          {activeSection === "products" && (
            <div className="admin-page-products-list">
              <header className="admin-view-header-row">
                <div className="header-title-left">
                  <h1>Danh sách Sản phẩm &amp; Linh kiện</h1>
                  <span className="header-total-tag">Tổng: 1.240 linh kiện</span>
                </div>
                <div className="header-actions-right">
                  <button type="button" className="btn-export-excel" onClick={() => alert("Xuất file Excel linh kiện...")}>
                    📥 Xuất file Excel
                  </button>
                  <button type="button" className="btn-import-excel" onClick={() => alert("Nhập file Excel bulk import...")}>
                    📤 Nhập file Excel (Bulk Import)
                  </button>
                  <button
                    type="button"
                    className="btn-add-product-cta"
                    onClick={() => {
                      setEditingProductId(null);
                      setActiveSection("product-editor");
                    }}
                  >
                    + Thêm sản phẩm linh kiện mới
                  </button>
                </div>
              </header>

              {/* Filter Row */}
              <div className="admin-filter-selects-row">
                <select value={prodCategoryFilter} onChange={(e) => setProdCategoryFilter(e.target.value)}>
                  <option value="all">Danh mục (CPU, Main, RAM, VGA, SSD...)</option>
                  <option value="CPU">CPU</option>
                  <option value="Mainboard">Mainboard</option>
                  <option value="RAM">RAM</option>
                  <option value="VGA">VGA</option>
                  <option value="SSD">SSD</option>
                </select>

                <select value={prodBrandFilter} onChange={(e) => setProdBrandFilter(e.target.value)}>
                  <option value="all">Thương hiệu (Tất cả)</option>
                  <option value="Intel">Intel</option>
                  <option value="AMD">AMD</option>
                  <option value="ASUS">ASUS</option>
                  <option value="Gigabyte">Gigabyte</option>
                  <option value="Corsair">Corsair</option>
                </select>

                <select value={prodStatusFilter} onChange={(e) => setProdStatusFilter(e.target.value)}>
                  <option value="all">Trạng thái (Đang bán / Hết hàng / Đã ẩn)</option>
                  <option value="active">Đang kinh doanh</option>
                  <option value="low_stock">Sắp hết hàng</option>
                  <option value="disabled">Đã vô hiệu hóa (Ẩn)</option>
                </select>

                <select value={prodStockFilter} onChange={(e) => setProdStockFilter(e.target.value)}>
                  <option value="all">Tồn kho (&lt; 5 cái)</option>
                  <option value="low">Dưới 5 sản phẩm</option>
                  <option value="out">Hết hàng (0 cái)</option>
                  <option value="abundant">Còn dồi dào (&gt; 10 cái)</option>
                </select>
              </div>

              {/* Bulk Actions Bar */}
              {selectedProductIds.length > 0 && (
                <div className="admin-bulk-actions-bar">
                  <span className="bulk-count-label">Đã chọn {selectedProductIds.length} linh kiện</span>
                  <button type="button" className="btn-bulk-disable" onClick={() => alert("Đã vô hiệu hóa hàng loạt.")}>
                    🚫 Vô hiệu hóa hàng loạt
                  </button>
                  <button type="button" className="btn-bulk-delete" onClick={() => alert("Đã xóa hàng loạt.")}>
                    🗑 Xóa hàng loạt
                  </button>
                </div>
              )}

              {/* Data Table */}
              <div className="admin-data-table-wrap">
                <table className="admin-wireframe-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>
                        <input
                          type="checkbox"
                          checked={selectedProductIds.length === 3}
                          onChange={handleSelectAllProducts}
                        />
                      </th>
                      <th>Hình ảnh</th>
                      <th>Mã SKU</th>
                      <th>Tên sản phẩm &amp; Danh mục</th>
                      <th>Giá niêm yết</th>
                      <th>Giá bán / Khuyến mãi</th>
                      <th>Tồn kho thực tế</th>
                      <th>Trạng thái</th>
                      <th>Hành động</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Row 1 */}
                    <tr>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedProductIds.includes("SKU-CPU-001")}
                          onChange={() => handleToggleProductId("SKU-CPU-001")}
                        />
                      </td>
                      <td>
                        <div className="table-img-placeholder">🖼</div>
                      </td>
                      <td>
                        <strong className="sku-text">SKU-CPU-001</strong>
                      </td>
                      <td>
                        <div className="prod-name-block">
                          <strong>Intel Core i7-13700K 16 Cores</strong>
                          <small>Danh mục: CPU</small>
                        </div>
                      </td>
                      <td>8.500.000đ</td>
                      <td>
                        <strong className="sale-price-text">7.990.000đ</strong>
                      </td>
                      <td>18 cái</td>
                      <td>
                        <span className="badge-status-active">Đang kinh doanh</span>
                      </td>
                      <td>
                        <div className="table-action-cell">
                          <button
                            type="button"
                            className="btn-edit-link"
                            onClick={() => {
                              setEditingProductId("SKU-CPU-001");
                              setActiveSection("product-editor");
                            }}
                          >
                            Sửa thông tin
                          </button>
                          <button type="button" className="icon-btn-action" title="Ẩn/Hiện">
                            👁
                          </button>
                          <button type="button" className="icon-btn-action" title="Xóa">
                            🗑
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Row 2 */}
                    <tr>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedProductIds.includes("SKU-VGA-099")}
                          onChange={() => handleToggleProductId("SKU-VGA-099")}
                        />
                      </td>
                      <td>
                        <div className="table-img-placeholder">🖼</div>
                      </td>
                      <td>
                        <strong className="sku-text">SKU-VGA-099</strong>
                      </td>
                      <td>
                        <div className="prod-name-block">
                          <strong>GeForce RTX 4070 OC 12GB</strong>
                          <small>Danh mục: VGA</small>
                        </div>
                      </td>
                      <td>21.000.000đ</td>
                      <td>
                        <strong className="sale-price-text">19.500.000đ</strong>
                      </td>
                      <td>
                        <span className="low-stock-alert">2 cái (Sắp hết)</span>
                      </td>
                      <td>
                        <span className="badge-status-warning">Sắp hết hàng</span>
                      </td>
                      <td>
                        <div className="table-action-cell">
                          <button
                            type="button"
                            className="btn-edit-link"
                            onClick={() => {
                              setEditingProductId("SKU-VGA-099");
                              setActiveSection("product-editor");
                            }}
                          >
                            Sửa thông tin
                          </button>
                          <button type="button" className="icon-btn-action" title="Ẩn/Hiện">
                            👁
                          </button>
                          <button type="button" className="icon-btn-action" title="Xóa">
                            🗑
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Row 3 */}
                    <tr>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedProductIds.includes("SKU-RAM-042")}
                          onChange={() => handleToggleProductId("SKU-RAM-042")}
                        />
                      </td>
                      <td>
                        <div className="table-img-placeholder">🖼</div>
                      </td>
                      <td>
                        <strong className="sku-text">SKU-RAM-042</strong>
                      </td>
                      <td>
                        <div className="prod-name-block">
                          <strong>Corsair Vengeance 16GB DDR4</strong>
                          <small>Danh mục: RAM</small>
                        </div>
                      </td>
                      <td>1.200.000đ</td>
                      <td>
                        <strong className="sale-price-text">1.100.000đ</strong>
                      </td>
                      <td>0 cái</td>
                      <td>
                        <span className="badge-status-disabled">Đã vô hiệu hóa (Ẩn)</span>
                      </td>
                      <td>
                        <div className="table-action-cell">
                          <button
                            type="button"
                            className="btn-edit-link"
                            onClick={() => {
                              setEditingProductId("SKU-RAM-042");
                              setActiveSection("product-editor");
                            }}
                          >
                            Sửa thông tin
                          </button>
                          <button type="button" className="icon-btn-action" title="Bỏ ẩn">
                            👁
                          </button>
                          <button type="button" className="icon-btn-action" title="Xóa">
                            🗑
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <footer className="admin-table-pagination-row">
                <span className="pagination-info">Hiển thị 1 - 20 trên tổng số 1.240 linh kiện</span>
                <div className="pagination-controls">
                  <button type="button" className="page-btn" disabled>
                    &lt; Previous
                  </button>
                  <button type="button" className="page-btn is-active">
                    1
                  </button>
                  <button type="button" className="page-btn">
                    2
                  </button>
                  <button type="button" className="page-btn">
                    3
                  </button>
                  <button type="button" className="page-btn">
                    4
                  </button>
                  <span className="page-dots">...</span>
                  <button type="button" className="page-btn">
                    62
                  </button>
                  <button type="button" className="page-btn">
                    Next &gt;
                  </button>
                </div>
              </footer>
            </div>
          )}

          {/* =========================================================================
              VIEW 2: THÊM LINH KIỆN MỚI / CHỈNH SỬA SẢN PHẨM (Image 3)
              ========================================================================= */}
          {activeSection === "product-editor" && (
            <div className="admin-page-product-editor">
              <header className="editor-top-bar">
                <div>
                  <button
                    type="button"
                    className="editor-back-btn"
                    onClick={() => setActiveSection("products")}
                  >
                    &lt; Quay lại danh sách sản phẩm
                  </button>
                  <h2>Thêm linh kiện mới / Chỉnh sửa sản phẩm</h2>
                </div>
                <div className="editor-top-actions">
                  <button
                    type="button"
                    className="btn-editor-cancel"
                    onClick={() => setActiveSection("products")}
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    className="btn-editor-draft"
                    onClick={() => alert("Đã lưu bản nháp sản phẩm.")}
                  >
                    Lưu bản nháp
                  </button>
                  <button
                    type="button"
                    className="btn-editor-publish"
                    onClick={() => {
                      alert("Đã lưu & xuất bản sản phẩm thành công!");
                      setActiveSection("products");
                    }}
                  >
                    Lưu &amp; Xuất bản sản phẩm
                  </button>
                </div>
              </header>

              <div className="editor-two-cols-grid">
                {/* Left Column: Specs & Info */}
                <div className="editor-col-left">
                  {/* Khối Thông tin cơ bản */}
                  <div className="editor-card">
                    <h3>Thông tin cơ bản</h3>
                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Tên sản phẩm / Linh kiện *</span>
                        <input
                          type="text"
                          value={editorData.name}
                          onChange={(e) => setEditorData({ ...editorData, name: e.target.value })}
                        />
                      </label>
                      <label className="editor-field">
                        <span>Mã SKU / Barcode *</span>
                        <input
                          type="text"
                          value={editorData.sku}
                          onChange={(e) => setEditorData({ ...editorData, sku: e.target.value })}
                        />
                      </label>
                    </div>

                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Danh mục linh kiện * (CPU, Mainboard, VGA, RAM...)</span>
                        <select
                          value={editorData.category}
                          onChange={(e) => setEditorData({ ...editorData, category: e.target.value })}
                        >
                          <option value="CPU">CPU</option>
                          <option value="Mainboard">Mainboard</option>
                          <option value="RAM">RAM</option>
                          <option value="VGA">VGA</option>
                          <option value="SSD">SSD</option>
                          <option value="PSU">PSU</option>
                          <option value="Case">Case</option>
                          <option value="Cooling">Cooling</option>
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Thương hiệu / Hãng sản xuất *</span>
                        <select
                          value={editorData.brand}
                          onChange={(e) => setEditorData({ ...editorData, brand: e.target.value })}
                        >
                          <option value="Intel">Intel</option>
                          <option value="AMD">AMD</option>
                          <option value="ASUS">ASUS</option>
                          <option value="Gigabyte">Gigabyte</option>
                          <option value="Corsair">Corsair</option>
                        </select>
                      </label>
                    </div>

                    <label className="editor-field">
                      <span>Mô tả sản phẩm ngắn gọn</span>
                      <input
                        type="text"
                        placeholder="Nhập mô tả ngắn cho linh kiện..."
                        value={editorData.shortDesc}
                        onChange={(e) => setEditorData({ ...editorData, shortDesc: e.target.value })}
                      />
                    </label>

                    <label className="editor-field">
                      <span>Mô tả chi tiết &amp; Tính năng nổi bật</span>
                      <textarea
                        rows={4}
                        placeholder="Mô tả chi tiết &amp; Tính năng nổi bật..."
                        value={editorData.detailDesc}
                        onChange={(e) => setEditorData({ ...editorData, detailDesc: e.target.value })}
                      />
                    </label>
                  </div>

                  {/* Cấu hình thông số kỹ thuật chuyên sâu (JSONB Specs Schema) */}
                  <div className="editor-card">
                    <div className="schema-badge-header">
                      <div>
                        <h3>Cấu hình thông số kỹ thuật chuyên sâu</h3>
                        <small className="schema-note">
                          Thông số kỹ thuật chuyên sâu (JSONB Specs Schema) — Trường dữ liệu tự động thay đổi theo danh mục đã chọn
                        </small>
                      </div>
                      <span className="category-pill-tag">{editorData.category}</span>
                    </div>

                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Chuẩn Socket (ví dụ: LGA1700, AM5)</span>
                        <input
                          type="text"
                          value={editorData.socket}
                          onChange={(e) => setEditorData({ ...editorData, socket: e.target.value })}
                        />
                      </label>
                      <label className="editor-field">
                        <span>Số nhân / Số luồng (ví dụ: 16 Cores / 24 Threads)</span>
                        <input
                          type="text"
                          value={editorData.coresThreads}
                          onChange={(e) => setEditorData({ ...editorData, coresThreads: e.target.value })}
                        />
                      </label>
                    </div>

                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Xung nhịp cơ bản (GHz)</span>
                        <input
                          type="text"
                          value={editorData.baseClock}
                          onChange={(e) => setEditorData({ ...editorData, baseClock: e.target.value })}
                        />
                      </label>
                      <label className="editor-field">
                        <span>Xung nhịp tối đa / Boost (GHz)</span>
                        <input
                          type="text"
                          value={editorData.boostClock}
                          onChange={(e) => setEditorData({ ...editorData, boostClock: e.target.value })}
                        />
                      </label>
                    </div>

                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Công suất tiêu thụ (TDP - Watts)</span>
                        <input
                          type="text"
                          value={editorData.tdp}
                          onChange={(e) => setEditorData({ ...editorData, tdp: e.target.value })}
                        />
                      </label>
                      <label className="editor-field">
                        <span>Chuẩn RAM hỗ trợ (DDR4 / DDR5)</span>
                        <input
                          type="text"
                          value={editorData.ramSupport}
                          onChange={(e) => setEditorData({ ...editorData, ramSupport: e.target.value })}
                        />
                      </label>
                    </div>

                    <div className="editor-grid-2">
                      <label className="editor-field">
                        <span>Bộ nhớ đệm (Cache)</span>
                        <input
                          type="text"
                          value={editorData.cache}
                          onChange={(e) => setEditorData({ ...editorData, cache: e.target.value })}
                        />
                      </label>
                      <label className="editor-field">
                        <span>Card đồ họa tích hợp (iGPU)</span>
                        <input
                          type="text"
                          value={editorData.igpu}
                          onChange={(e) => setEditorData({ ...editorData, igpu: e.target.value })}
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      className="btn-add-custom-spec"
                      onClick={() => alert("Thêm trường thuộc tính JSONB tùy chỉnh.")}
                    >
                      + Thêm thuộc tính thông số kỹ thuật tùy chỉnh
                    </button>
                  </div>

                  {/* Thư viện hình ảnh sản phẩm */}
                  <div className="editor-card">
                    <h3>Thư viện hình ảnh sản phẩm</h3>
                    <div className="upload-dropzone-box">
                      <span>📤 Kéo thả ảnh sản phẩm hoặc click để chọn ảnh (.JPG, .PNG, tối đa 5MB)</span>
                    </div>

                    <div className="image-slots-grid">
                      <div className="img-slot">
                        <span>🖼</span>
                        <small>Ảnh đại diện (Primary)</small>
                      </div>
                      <div className="img-slot">
                        <span>🖼</span>
                        <small>Ảnh 2</small>
                      </div>
                      <div className="img-slot">
                        <span>🖼</span>
                        <small>Ảnh 3</small>
                      </div>
                      <div className="img-slot">
                        <span>🖼</span>
                        <small>Ảnh 4</small>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Pricing, Inventory, Publishing */}
                <div className="editor-col-right">
                  {/* Giá bán & Chính sách bảo hành */}
                  <div className="editor-card">
                    <h3>Giá bán &amp; Chính sách bảo hành</h3>
                    <label className="editor-field">
                      <span>Giá niêm yết (Gốc)</span>
                      <input
                        type="text"
                        value={formatPrice(Number(editorData.listPrice) || 0)}
                        onChange={(e) =>
                          setEditorData({ ...editorData, listPrice: e.target.value.replace(/\D/g, "") })
                        }
                      />
                    </label>
                    <label className="editor-field">
                      <span>Giá bán khuyến mãi</span>
                      <input
                        type="text"
                        value={formatPrice(Number(editorData.salePrice) || 0)}
                        onChange={(e) =>
                          setEditorData({ ...editorData, salePrice: e.target.value.replace(/\D/g, "") })
                        }
                      />
                    </label>
                    <label className="editor-field">
                      <span>Thời hạn bảo hành (Tháng)</span>
                      <input
                        type="text"
                        value={editorData.warrantyMonths}
                        onChange={(e) => setEditorData({ ...editorData, warrantyMonths: e.target.value })}
                      />
                    </label>
                    <label className="editor-checkbox-row">
                      <input
                        type="checkbox"
                        checked={editorData.installment0}
                        onChange={(e) => setEditorData({ ...editorData, installment0: e.target.checked })}
                      />
                      <span>Cho phép mua trả góp 0%</span>
                    </label>
                  </div>

                  {/* Quản lý / Cập nhật số lượng tồn kho */}
                  <div className="editor-card">
                    <h3>Quản lý / Cập nhật số lượng tồn kho</h3>
                    <label className="editor-field">
                      <span>Số lượng tồn kho ban đầu</span>
                      <div className="stock-counter-input">
                        <button
                          type="button"
                          onClick={() =>
                            setEditorData({
                              ...editorData,
                              initialStock: String(Math.max(0, Number(editorData.initialStock) - 1)),
                            })
                          }
                        >
                          -
                        </button>
                        <input
                          type="text"
                          value={editorData.initialStock}
                          onChange={(e) => setEditorData({ ...editorData, initialStock: e.target.value })}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditorData({
                              ...editorData,
                              initialStock: String(Number(editorData.initialStock) + 1),
                            })
                          }
                        >
                          +
                        </button>
                      </div>
                    </label>
                    <label className="editor-field">
                      <span>Cảnh báo khi tồn kho dưới mức:</span>
                      <input
                        type="text"
                        value={editorData.lowStockAlert}
                        onChange={(e) => setEditorData({ ...editorData, lowStockAlert: e.target.value })}
                      />
                    </label>

                    <div className="out-of-stock-rules">
                      <span className="sub-label">Khi sản phẩm hết hàng:</span>
                      <label className="radio-label">
                        <input
                          type="radio"
                          name="outOfStock"
                          checked={editorData.outOfStockBehavior === "allow_backorder"}
                          onChange={() =>
                            setEditorData({ ...editorData, outOfStockBehavior: "allow_backorder" })
                          }
                        />
                        <span>Tiếp tục cho đặt khi hết hàng (Đặt trước)</span>
                      </label>
                      <label className="radio-label">
                        <input
                          type="radio"
                          name="outOfStock"
                          checked={editorData.outOfStockBehavior === "auto_out_of_stock"}
                          onChange={() =>
                            setEditorData({ ...editorData, outOfStockBehavior: "auto_out_of_stock" })
                          }
                        />
                        <span>Tự động chuyển trạng thái Hết hàng</span>
                      </label>
                    </div>
                  </div>

                  {/* Trạng thái & Quyền hiển thị */}
                  <div className="editor-card">
                    <h3>Trạng thái &amp; Quyền hiển thị</h3>
                    <label className="editor-field">
                      <span>Trạng thái hiển thị</span>
                      <select
                        value={editorData.status}
                        onChange={(e) => setEditorData({ ...editorData, status: e.target.value })}
                      >
                        <option value="active">Đang kinh doanh (Active)</option>
                        <option value="disabled">Đã ẩn (Disabled)</option>
                      </select>
                    </label>

                    <div className="danger-zone-box">
                      <span className="danger-icon">⚠</span>
                      <div>
                        <strong>Thao tác không thể hoàn tác</strong>
                        <small>Xóa vĩnh viễn linh kiện này khỏi hệ thống cơ sở dữ liệu</small>
                      </div>
                      <button
                        type="button"
                        className="btn-danger-delete"
                        onClick={() => {
                          if (window.confirm("Bạn có chắc chắn muốn xóa linh kiện này?")) {
                            alert("Đã xóa sản phẩm.");
                            setActiveSection("products");
                          }
                        }}
                      >
                        🗑 Xóa sản phẩm
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 3: TIẾP NHẬN & XỬ LÝ ĐƠN HÀNG (Image 7)
              ========================================================================= */}
          {activeSection === "orders" && (
            <div className="admin-page-orders">
              <header className="admin-view-header-row">
                <div>
                  <h1>Tiếp nhận &amp; Xử lý đơn hàng</h1>
                  <span className="header-total-tag">Danh sách đơn hàng cần xử lý</span>
                </div>
                <div className="header-actions-right">
                  <button type="button" className="btn-export-excel">
                    Xuất danh sách Excel
                  </button>
                  <button
                    type="button"
                    className="btn-add-product-cta"
                    onClick={() => alert("Mở form tạo đơn tại quầy...")}
                  >
                    + Tạo đơn tại quầy
                  </button>
                </div>
              </header>

              {/* Status Tabs */}
              <div className="order-tabs-header-row">
                {[
                  { id: "pending_review", label: "Cần xử lý / Chờ duyệt (12)" },
                  { id: "approved_pack", label: "Đã duyệt / Chờ đóng gói (5)" },
                  { id: "shipping", label: "Đang giao hàng (18)" },
                  { id: "completed", label: "Hoàn tất" },
                  { id: "cancelled", label: "Đã hủy" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`order-tab-pill ${orderStatusTab === t.id ? "is-active" : ""}`}
                    onClick={() => setOrderStatusTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Filter controls */}
              <div className="admin-filter-selects-row">
                <select>
                  <option>Hình thức: Tất cả (Online / Tại quầy)</option>
                  <option>Online</option>
                  <option>Tại quầy</option>
                </select>
                <select>
                  <option>Thanh toán: COD / VietQR / VNPAY</option>
                  <option>VietQR</option>
                  <option>COD</option>
                  <option>VNPAY</option>
                </select>
                <input
                  type="text"
                  placeholder="Từ ngày — Đến ngày"
                  style={{ width: 220 }}
                  readOnly
                  value="01/11/2026 — 25/11/2026"
                />
              </div>

              <small className="order-case-note">
                [DỮ LIỆU MẪU] Ba tình huống xử lý; dòng #ORD-2026-098 minh họa trạng thái đã duyệt.
              </small>

              {/* Orders Table */}
              <div className="admin-data-table-wrap">
                <table className="admin-wireframe-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>-</th>
                      <th>Mã đơn hàng</th>
                      <th>Khách hàng &amp; SĐT</th>
                      <th>Ngày đặt</th>
                      <th>Tổng tiền</th>
                      <th>Phương thức TT</th>
                      <th>Tình trạng tồn kho</th>
                      <th>Trạng thái đơn</th>
                      <th>Hành động</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Row 1 */}
                    <tr>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedAdminOrderIds.includes("ORD-2026-101")}
                          onChange={() =>
                            setSelectedAdminOrderIds((prev) =>
                              prev.includes("ORD-2026-101")
                                ? prev.filter((id) => id !== "ORD-2026-101")
                                : [...prev, "ORD-2026-101"]
                            )
                          }
                        />
                      </td>
                      <td>
                        <strong className="order-code-bold">#ORD-2026-101</strong>
                      </td>
                      <td>
                        <strong>Nguyen Van A</strong>
                        <small className="d-block text-muted">098xxxxxxx</small>
                      </td>
                      <td>
                        10:30<br />
                        <small>06/11/2026</small>
                      </td>
                      <td>
                        <strong>28.500.000đ</strong>
                      </td>
                      <td>
                        VietQR<br />
                        <small className="text-muted">(Đã TT)</small>
                      </td>
                      <td>
                        <span className="stock-ok-badge">Đủ tồn kho 8/8</span>
                      </td>
                      <td>
                        <span className="badge-pending-review">Chờ duyệt</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-order-action-link"
                          onClick={() => {
                            setSelectedOrderInternal("ORD-2026-101");
                            setActiveSection("order-detail");
                          }}
                        >
                          Xem &amp; Duyệt
                        </button>
                      </td>
                    </tr>

                    {/* Row 2 */}
                    <tr>
                      <td>
                        <input type="checkbox" />
                      </td>
                      <td>
                        <strong className="order-code-bold">#ORD-2026-102</strong>
                      </td>
                      <td>
                        <strong>Le Thi C</strong>
                        <small className="d-block text-muted">091xxxxxxx</small>
                      </td>
                      <td>
                        11:15<br />
                        <small>06/11/2026</small>
                      </td>
                      <td>
                        <strong>15.200.000đ</strong>
                      </td>
                      <td>COD</td>
                      <td>
                        <span className="stock-miss-badge">Thiếu hàng (RAM hết)</span>
                      </td>
                      <td>
                        <span className="badge-pending-review">Chờ duyệt</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-order-action-link"
                          onClick={() => alert("Kiểm tra tồn kho chi tiết...")}
                        >
                          Kiểm tra kho
                        </button>
                      </td>
                    </tr>

                    {/* Row 3 */}
                    <tr>
                      <td>
                        <input type="checkbox" />
                      </td>
                      <td>
                        <strong className="order-code-bold">#ORD-2026-098</strong>
                      </td>
                      <td>
                        <strong>Tran Van D</strong>
                        <small className="d-block text-muted">090xxxxxxx</small>
                      </td>
                      <td>
                        09:00<br />
                        <small>06/11/2026</small>
                      </td>
                      <td>
                        <strong>42.000.000đ</strong>
                      </td>
                      <td>
                        VNPAY<br />
                        <small className="text-muted">(Đã TT)</small>
                      </td>
                      <td>
                        <span className="stock-ok-badge">Đủ tồn kho</span>
                      </td>
                      <td>
                        <span className="badge-packing">Đang đóng gói</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-print-bill-outline"
                          onClick={() => alert("In vận đơn & phiếu xuất kho...")}
                        >
                          In vận đơn
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Bulk actions */}
              <div className="admin-orders-bottom-bar">
                <button
                  type="button"
                  className="btn-bulk-approve"
                  onClick={() => alert("Đã duyệt nhanh các đơn được chọn.")}
                >
                  Duyệt nhanh hàng loạt
                </button>
                <span className="selected-hint">1 đơn đã chọn</span>

                <div className="pagination-controls" style={{ marginLeft: "auto" }}>
                  <button type="button" className="page-btn" disabled>&lt;</button>
                  <button type="button" className="page-btn is-active">1</button>
                  <button type="button" className="page-btn">2</button>
                  <button type="button" className="page-btn">3</button>
                  <button type="button" className="page-btn">&gt;</button>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 4: CHI TIẾT ĐƠN HÀNG NỘI BỘ #ORD-2026-101 (Image 12 & 13)
              ========================================================================= */}
          {activeSection === "order-detail" && (
            <div className="admin-page-order-detail-internal">
              <header className="internal-order-top-bar">
                <div>
                  <button
                    type="button"
                    className="editor-back-btn"
                    onClick={() => setActiveSection("orders")}
                  >
                    &lt; Quay lại danh sách
                  </button>
                  <h2>
                    Chi tiết đơn hàng #ORD-2026-101 <small className="online-tag">Đơn online</small>
                  </h2>
                  <small className="sub-note">Chi tiết đơn hàng &amp; Tồn kho thực tế</small>
                </div>

                <div className="internal-order-actions">
                  <button
                    type="button"
                    className="btn-cancel-internal"
                    onClick={() => setCancelModalOpen(true)}
                  >
                    🚫 Hủy đơn hàng (Hết hàng / Sai thông tin)
                  </button>
                  <button
                    type="button"
                    className="btn-print-internal"
                    onClick={() => window.print()}
                  >
                    🖨 In vận đơn &amp; Phiếu xuất kho
                  </button>
                  <button
                    type="button"
                    className="btn-approve-internal"
                    onClick={() => {
                      alert("Đã xác nhận & duyệt đơn hàng thành công!");
                      setActiveSection("orders");
                    }}
                  >
                    ✓ Xác nhận &amp; Duyệt đơn hàng
                  </button>
                </div>
              </header>

              <div className="internal-order-grid">
                {/* Left Side */}
                <div className="internal-left-col">
                  {/* A. Kiểm tra chi tiết đơn hàng & Tồn kho thực tế */}
                  <div className="internal-card">
                    <h3>A. Kiểm tra chi tiết đơn hàng &amp; Tồn kho thực tế</h3>
                    <table className="internal-items-table">
                      <thead>
                        <tr>
                          <th>STT</th>
                          <th>Linh kiện</th>
                          <th>Mã SKU</th>
                          <th>Số lượng đặt</th>
                          <th>Tồn kho thực tế</th>
                          <th>Trạng thái tồn</th>
                          <th>Vị trí kệ kho</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>1</td>
                          <td>
                            <strong>CPU Core i7-13700K</strong>
                          </td>
                          <td>SKU-INTEL-14700K</td>
                          <td>1</td>
                          <td>15 cái</td>
                          <td>
                            <span className="stock-ok-badge">✓ Đạt</span>
                          </td>
                          <td>Kệ A-02</td>
                        </tr>
                        <tr>
                          <td>2</td>
                          <td>
                            <strong>VGA RTX 4070 Ti 12GB</strong>
                          </td>
                          <td>SKU-VGA-4070TI</td>
                          <td>1</td>
                          <td>3 cái</td>
                          <td>
                            <span className="stock-ok-badge">✓ Đạt</span>
                          </td>
                          <td>Kệ C-05</td>
                        </tr>
                        <tr className="is-out-stock-row">
                          <td>3</td>
                          <td>
                            <strong>Nguồn 750W Gold</strong>
                          </td>
                          <td>SKU-PSU-750W</td>
                          <td>1</td>
                          <td>0 cái</td>
                          <td>
                            <span className="stock-out-badge">HẾT HÀNG</span>
                          </td>
                          <td>Hàng đang về</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="internal-stock-warning-box">
                      <span className="warning-icon">⚠</span>
                      <div>
                        <strong>Nguồn 750W Gold — HẾT HÀNG</strong>
                        <p>Số lượng đặt: 1 / Tồn kho thực tế: 0 cái / Hàng đang về</p>
                      </div>
                    </div>
                  </div>

                  {/* B. Quy trình Đóng gói & Vận chuyển */}
                  <div className="internal-card">
                    <h3>B. Quy trình Đóng gói &amp; Vận chuyển</h3>
                    <div className="shipping-pack-fields-row">
                      <label className="editor-field">
                        <span>Đơn vị vận chuyển</span>
                        <select defaultValue="ghn">
                          <option value="ghn">Giao Hàng Nhanh (GHN) / Hỏa tốc</option>
                          <option value="ghtk">Giao Hàng Tiết Kiệm (GHTK)</option>
                          <option value="express">Hỏa tốc nội thành 2h</option>
                        </select>
                      </label>
                      <label className="editor-field">
                        <span>Mã vận đơn bưu tá</span>
                        <input type="text" defaultValue="#VN-GHN-889922" />
                      </label>
                    </div>

                    <div className="shipping-status-radios">
                      <span>Cập nhật nhanh trạng thái giao hàng:</span>
                      <div className="radio-options-grid">
                        <label className="radio-box">
                          <input type="radio" name="shippingStatus" defaultChecked />
                          <span>Chờ lấy hàng</span>
                        </label>
                        <label className="radio-box">
                          <input type="radio" name="shippingStatus" />
                          <span>Đang giao hàng (SHIPPING)</span>
                        </label>
                        <label className="radio-box">
                          <input type="radio" name="shippingStatus" />
                          <span>Giao thành công (DELIVERED)</span>
                        </label>
                        <label className="radio-box">
                          <input type="radio" name="shippingStatus" />
                          <span>Giao thất bại / Hoàn hàng</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Side */}
                <div className="internal-right-col">
                  {/* Thông tin khách hàng & Giao nhận */}
                  <div className="internal-card">
                    <h3>Thông tin khách hàng &amp; Giao nhận</h3>
                    <div className="info-kv-row">
                      <span>Họ tên:</span>
                      <strong>Nguyen Van A</strong>
                    </div>
                    <div className="info-kv-row">
                      <span>SĐT:</span>
                      <strong>098xxxxxxx 📞</strong>
                    </div>
                    <div className="info-kv-row">
                      <span>Địa chỉ:</span>
                      <span>Số 123 Đường XYZ, Phường 5, Quận 1, TP.HCM</span>
                    </div>
                    <div className="customer-note-box">
                      <small>Ghi chú từ khách:</small>
                      <p>Giao trong giờ hành chính, gọi trước 15p</p>
                    </div>
                  </div>

                  {/* Trạng thái thanh toán & Doanh thu */}
                  <div className="internal-card">
                    <h3>Trạng thái thanh toán &amp; Doanh thu</h3>
                    <div className="info-kv-row">
                      <span>Phương thức:</span>
                      <strong>VietQR</strong>
                    </div>
                    <div className="paid-status-box">
                      <span>Trạng thái:</span>
                      <strong>✓ Đã khớp lệnh thanh toán 100%</strong>
                    </div>
                    <div className="info-kv-row">
                      <span>Tổng tiền hàng:</span>
                      <span>28.500.000đ</span>
                    </div>
                    <div className="info-kv-row">
                      <span>Phí vận chuyển:</span>
                      <span>0đ</span>
                    </div>
                    <div className="info-kv-row grand-total-row">
                      <span>Tổng thu:</span>
                      <strong>28.500.000đ</strong>
                    </div>
                  </div>

                  {/* Lịch sử thao tác nội bộ */}
                  <div className="internal-card">
                    <h3>Lịch sử thao tác nội bộ</h3>
                    <ul className="internal-audit-logs">
                      <li>
                        <span className="dot" />
                        <div>
                          <strong>10:30</strong> — Khách tạo đơn
                        </div>
                      </li>
                      <li>
                        <span className="dot" />
                        <div>
                          <strong>10:32</strong> — Hệ thống ghi nhận TT
                        </div>
                      </li>
                      <li>
                        <span className="dot is-active" />
                        <div>
                          <strong>10:45</strong> — NV Kho kiểm tồn kho
                        </div>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* Modal Xác nhận hủy đơn hàng (Image 13) */}
              {cancelModalOpen && (
                <div
                  className="admin-modal-backdrop"
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setCancelModalOpen(false)}
                >
                  <div className="admin-cancel-modal" onClick={(e) => e.stopPropagation()}>
                    <header className="modal-head">
                      <h3>Xác nhận hủy đơn hàng</h3>
                      <button type="button" onClick={() => setCancelModalOpen(false)}>
                        ×
                      </button>
                    </header>
                    <div className="modal-body">
                      <div className="cancel-radios-list">
                        <label className="radio-label">
                          <input
                            type="radio"
                            name="cancelReason"
                            checked={cancelReasonRadio === "Hết hàng trong kho"}
                            onChange={() => setCancelReasonRadio("Hết hàng trong kho")}
                          />
                          <span>Hết hàng trong kho</span>
                        </label>
                        <label className="radio-label">
                          <input
                            type="radio"
                            name="cancelReason"
                            checked={cancelReasonRadio === "Thông tin không hợp lệ"}
                            onChange={() => setCancelReasonRadio("Thông tin không hợp lệ")}
                          />
                          <span>Thông tin giao hàng không hợp lệ / Không liên lạc được</span>
                        </label>
                        <label className="radio-label">
                          <input
                            type="radio"
                            name="cancelReason"
                            checked={cancelReasonRadio === "Khách yêu cầu hủy"}
                            onChange={() => setCancelReasonRadio("Khách yêu cầu hủy")}
                          />
                          <span>Khách yêu cầu hủy</span>
                        </label>
                      </div>

                      <label className="editor-field" style={{ marginTop: 12 }}>
                        <span>Ghi chú lý do hủy chi tiết...</span>
                        <textarea
                          rows={3}
                          placeholder="Ghi chú lý do hủy chi tiết..."
                          value={cancelNote}
                          onChange={(e) => setCancelNote(e.target.value)}
                        />
                      </label>
                    </div>
                    <footer className="modal-foot">
                      <button
                        type="button"
                        className="btn-modal-close"
                        onClick={() => setCancelModalOpen(false)}
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        className="btn-modal-confirm-cancel"
                        onClick={() => {
                          alert(`Đã hủy đơn hàng #ORD-2026-101. Lý do: ${cancelReasonRadio}`);
                          setCancelModalOpen(false);
                          setActiveSection("orders");
                        }}
                      >
                        Xác nhận hủy đơn
                      </button>
                    </footer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEW 5: XỬ LÝ PHIẾU KHIẾU NẠI / ĐỔI TRẢ #RMA-2026-088 (Image 2)
              ========================================================================= */}
          {activeSection === "rma" && (
            <div className="admin-page-rma-modal-view">
              <header className="rma-view-header">
                <span className="staff-tag">PCSTORE / STAFF SUPPORT</span>
                <div className="rma-title-row">
                  <h2>Xử lý phiếu khiếu nại / Đổi trả #RMA-2026-088</h2>
                  <button type="button" className="close-rma-btn" onClick={() => setActiveSection("orders")}>
                    ×
                  </button>
                </div>
                <div className="rma-status-banner">
                  <strong>Chờ nhân viên thẩm định (PENDING REVIEW)</strong> — Chưa có kết luận thẩm định.
                </div>
              </header>

              <div className="rma-content-grid">
                {/* Left Side: Yêu cầu & Bằng chứng */}
                <div className="rma-col-left">
                  <h3>Thông tin yêu cầu &amp; Bằng chứng</h3>
                  <div className="rma-card">
                    <span className="card-kicker">ĐƠN HÀNG LIÊN QUAN</span>
                    <div className="rma-info-row">
                      <span>Mã đơn hàng:</span>
                      <strong>#ORD-2026-092</strong>
                    </div>
                    <div className="rma-info-row">
                      <span>Khách hàng:</span>
                      <strong>Tran Thi B</strong>
                    </div>
                    <div className="rma-info-row">
                      <span>Ngày mua:</span>
                      <span>01/11/2026</span>
                    </div>
                  </div>

                  <div className="rma-card">
                    <span className="card-kicker">Sản phẩm khiếu nại / Đổi trả</span>
                    <div className="rma-prod-box">
                      <div className="rma-prod-thumb">🖼</div>
                      <div>
                        <strong>Card đồ họa VGA RTX Series</strong>
                        <small className="d-block text-muted">Serial Number/IMEI: #SN8892110</small>
                        <small className="d-block text-muted">Còn hạn bảo hành 36 tháng</small>
                      </div>
                    </div>
                  </div>

                  <div className="rma-card">
                    <span className="card-kicker">Lý do khiếu nại:</span>
                    <p className="rma-reason-text">
                      Sản phẩm lỗi không lên hình, trầy xước góc quạt tản nhiệt khi bóc seal
                    </p>
                  </div>

                  <div className="rma-card">
                    <div className="evidence-header-row">
                      <span className="card-kicker">Bằng chứng đính kèm</span>
                      <small>2 ảnh · 1 video</small>
                    </div>

                    <div className="evidence-grid-3">
                      <div className="evidence-box">
                        <span>🖼 PHOTO</span>
                        <small>Photo 1: Hộp móp</small>
                      </div>
                      <div className="evidence-box">
                        <span>🖼 PHOTO</span>
                        <small>Photo 2: Góc card trầy</small>
                      </div>
                      <div className="evidence-box">
                        <span>▶ VIDEO</span>
                        <small>Video: Test quạt không quay</small>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Side: Thẩm định & Hướng giải quyết */}
                <div className="rma-col-right">
                  <h3>Thẩm định &amp; Hướng giải quyết</h3>

                  <div className="rma-card">
                    <span className="card-kicker">Kết quả thẩm định ban đầu:</span>
                    <div className="radio-options-column">
                      <label className="radio-label-box">
                        <input
                          type="radio"
                          name="rmaInspection"
                          checked={rmaInspection === "valid_exchange"}
                          onChange={() => setRmaInspection("valid_exchange")}
                        />
                        <span>Đủ điều kiện 1 đổi 1 (Lỗi do nhà sản xuất / vận chuyển)</span>
                      </label>
                      <label className="radio-label-box">
                        <input
                          type="radio"
                          name="rmaInspection"
                          checked={rmaInspection === "forward_tech"}
                          onChange={() => setRmaInspection("forward_tech")}
                        />
                        <span>Chuyển tiếp phòng Kỹ thuật kiểm tra chuyên sâu</span>
                      </label>
                      <label className="radio-label-box">
                        <input
                          type="radio"
                          name="rmaInspection"
                          checked={rmaInspection === "reject"}
                          onChange={() => setRmaInspection("reject")}
                        />
                        <span>Từ chối yêu cầu (Lỗi do người dùng / rơi vỡ)</span>
                      </label>
                    </div>
                  </div>

                  <div className="rma-card">
                    <span className="card-kicker">Phương án xử lý</span>
                    <select
                      className="rma-resolution-select"
                      value={rmaResolution}
                      onChange={(e) => setRmaResolution(e.target.value)}
                    >
                      <option value="new_exchange_1_1">Tạo đơn hàng đổi mới 1-1</option>
                      <option value="refund_vietqr">Hoàn tiền qua VietQR/Ví</option>
                      <option value="send_warranty">Gửi linh kiện đi bảo hành hãng</option>
                    </select>
                  </div>

                  <div className="rma-card">
                    <span className="card-kicker">Ghi chú nội bộ</span>
                    <textarea
                      rows={3}
                      placeholder="Nhập hướng giải quyết và lý do chấp thuận/từ chối..."
                      value={rmaInternalNote}
                      onChange={(e) => setRmaInternalNote(e.target.value)}
                    />
                    <small className="text-muted">Chỉ nhân viên nhìn thấy</small>
                  </div>

                  <div className="rma-actions-row">
                    <button
                      type="button"
                      className="btn-rma-reject"
                      onClick={() => {
                        alert("Đã từ chối phiếu khiếu nại #RMA-2026-088.");
                        setActiveSection("orders");
                      }}
                    >
                      Từ chối khiếu nại
                    </button>
                    <button
                      type="button"
                      className="btn-rma-approve"
                      onClick={() => {
                        alert("Đã phê duyệt & tạo mã vận đơn thu hồi sản phẩm thành công!");
                        setActiveSection("orders");
                      }}
                    >
                      Phê duyệt &amp; Tạo mã vận đơn thu hồi sản phẩm
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 6: HỖ TRỢ KHÁCH HÀNG / CSKH TICKET (Image 14)
              ========================================================================= */}
          {activeSection === "support" && (
            <div className="admin-page-support-3cols">
              {/* Col 1: Tickets List */}
              <div className="support-col-tickets">
                <header className="support-tickets-head">
                  <div className="head-title">
                    <span className="kicker">PCSTORE / STAFF SUPPORT</span>
                    <h3>Hỗ trợ khách hàng</h3>
                  </div>
                  <label className="staff-online-toggle">
                    <input
                      type="checkbox"
                      checked={staffOnline}
                      onChange={(e) => setStaffOnline(e.target.checked)}
                    />
                    <span>{staffOnline ? "Đang trực tuyến (Active)" : "Ngoại tuyến"}</span>
                  </label>
                </header>

                <div className="support-status-tabs">
                  <button type="button" className="tab-btn is-active">Đang xử lý (3)</button>
                  <button type="button" className="tab-btn">Chờ tiếp nhận (5)</button>
                  <button type="button" className="tab-btn">Đã giải quyết</button>
                </div>

                <div className="support-search-box">
                  <span>⌕</span>
                  <input type="text" placeholder="Tìm theo tên khách, SĐT, Ticket ID..." />
                </div>

                <div className="support-tickets-list">
                  <article
                    className={`ticket-card ${activeTicketId === "TK-2026-108" ? "is-active" : ""}`}
                    onClick={() => setActiveTicketId("TK-2026-108")}
                  >
                    <div className="ticket-top">
                      <span className="ticket-badge-tag">Tư vấn kỹ thuật</span>
                      <small className="ticket-time">2m ago</small>
                    </div>
                    <strong>Nguyen Van A</strong>
                    <p className="ticket-snippet">Nhờ tư vấn RAM DDR5...</p>
                    <div className="ticket-foot">
                      <small>#TK-2026-108 · Đang xử lý</small>
                      <span className="unread-dot">1</span>
                    </div>
                  </article>

                  <article
                    className={`ticket-card ${activeTicketId === "TK-2026-107" ? "is-active" : ""}`}
                    onClick={() => setActiveTicketId("TK-2026-107")}
                  >
                    <div className="ticket-top">
                      <span className="ticket-badge-tag is-rma">Khiếu nại / Đổi trả</span>
                      <small className="ticket-time">10m ago</small>
                    </div>
                    <strong>Tran Thi B</strong>
                    <p className="ticket-snippet">VGA nhận về bị móp hộp...</p>
                    <div className="ticket-foot">
                      <small>#TK-2026-107 · Đang xử lý</small>
                    </div>
                  </article>

                  <article
                    className={`ticket-card ${activeTicketId === "TK-2026-106" ? "is-active" : ""}`}
                    onClick={() => setActiveTicketId("TK-2026-106")}
                  >
                    <div className="ticket-top">
                      <span className="ticket-badge-tag">Hỏi tiến độ đơn</span>
                      <small className="ticket-time">25m ago</small>
                    </div>
                    <strong>Le C</strong>
                    <p className="ticket-snippet">Đơn hàng đã giao tới đâu rồi shop?</p>
                    <div className="ticket-foot">
                      <small>#TK-2026-106 · Đang xử lý</small>
                    </div>
                  </article>
                </div>
              </div>

              {/* Col 2: Chat Pane */}
              <div className="support-col-chat">
                <header className="chat-pane-head">
                  <div className="customer-meta">
                    <span className="avatar-box">👤</span>
                    <div>
                      <strong>Nguyen Van A</strong>
                      <div className="tags-row">
                        <span className="user-level-tag">Khách hàng thân thiết</span>
                        <span className="viewing-tag">Đang xem: PC Gaming i7</span>
                      </div>
                    </div>
                  </div>
                  <div className="chat-head-actions">
                    <button type="button" className="btn-head-outline" onClick={() => alert("Chuyển tiếp ticket...")}>
                      Chuyển tiếp Ticket
                    </button>
                    <button type="button" className="btn-head-outline" onClick={() => alert("Đã kết thúc hội thoại.")}>
                      Kết thúc hội thoại
                    </button>
                  </div>
                </header>

                <div className="chat-pane-messages">
                  <span className="chat-date-separator">Hôm nay · 05/11/2026</span>
                  {supportMessages.map((m) => (
                    <div key={m.id} className={`support-bubble-row ${m.sender === "staff" ? "is-staff" : "is-customer"}`}>
                      <div className="bubble-body">
                        <p>{m.text}</p>
                        <small className="bubble-time">{m.time}</small>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="chat-pane-input-bar">
                  <div className="quick-canned-shortcuts">
                    <button
                      type="button"
                      className="canned-pill"
                      onClick={() =>
                        setSupportReplyInput(
                          "Dạ chào anh, em gửi anh liên kết cấu hình PC tối ưu tương thích nhất: https://pcstore.vn/pc-builder"
                        )
                      }
                    >
                      + Gửi liên kết cấu hình PC
                    </button>
                    <button
                      type="button"
                      className="canned-pill"
                      onClick={() =>
                        setSupportReplyInput(
                          "Dạ PCSTORE cam kết bảo hành chính hãng 36 tháng 1 đổi 1 trong 15 ngày đầu nếu phát sinh lỗi nhà sản xuất ạ."
                        )
                      }
                    >
                      + Mẫu trả lời nhanh (Canned Response)
                    </button>
                    <button
                      type="button"
                      className="canned-pill"
                      onClick={() =>
                        setSupportReplyInput(
                          "Em đính kèm tài liệu bảo hành và hướng dẫn kích hoạt XMP trong BIOS gửi anh nhé!"
                        )
                      }
                    >
                      + Đính kèm tài liệu bảo hành
                    </button>
                  </div>

                  <form className="chat-send-form" onSubmit={handleSendSupportReply}>
                    <input
                      type="text"
                      placeholder="Nhập tin nhắn tư vấn hoặc gõ / để chọn mẫu..."
                      value={supportReplyInput}
                      onChange={(e) => setSupportReplyInput(e.target.value)}
                    />
                    <button type="button" className="btn-attach" title="Đính kèm file">
                      📎
                    </button>
                    <button type="submit" className="btn-send-message">
                      Gửi
                    </button>
                  </form>
                </div>
              </div>

              {/* Col 3: Customer 360 Pane */}
              <div className="support-col-customer360">
                <header className="c360-head">
                  <h3>KHÁCH HÀNG 360</h3>
                  <small>Hồ sơ minh họa</small>
                </header>

                <div className="c360-card">
                  <h4>Thông tin đơn hàng &amp; Khách hàng</h4>
                  <div className="c360-kv-row">
                    <span>SĐT:</span>
                    <strong>098xxxxxxx</strong>
                  </div>
                  <div className="c360-kv-row">
                    <span>Email:</span>
                    <span>user@example.com</span>
                  </div>
                  <div className="c360-kv-row">
                    <span>Địa chỉ:</span>
                    <span>Quận 1, TP.HCM</span>
                  </div>

                  <div className="c360-recent-order">
                    <div className="order-head">
                      <strong>#ORD-2026-101</strong>
                      <span className="order-status-badge">Đã giao hàng</span>
                    </div>
                    <div className="order-total-line">
                      <span>Tổng thanh toán:</span>
                      <strong>32.500.000đ</strong>
                    </div>
                    <ul className="order-mini-items">
                      <li>• Mainboard B760M</li>
                      <li>• CPU i7 14700K</li>
                    </ul>
                  </div>

                  <button type="button" className="view-all-orders-link" onClick={() => setActiveSection("orders")}>
                    Xem toàn bộ 4 đơn hàng cũ &gt;
                  </button>
                </div>

                <div className="c360-card">
                  <h4>Ghi chú nội bộ (Staff Notes)</h4>
                  <textarea
                    rows={3}
                    value={supportStaffNote}
                    onChange={(e) => setSupportStaffNote(e.target.value)}
                  />
                  <div className="staff-note-foot">
                    <small>Chỉ nhân viên nhìn thấy</small>
                    <button type="button" className="btn-save-note" onClick={() => alert("Đã lưu ghi chú nội bộ.")}>
                      Lưu ghi chú
                    </button>
                  </div>
                </div>

                <div className="c360-card">
                  <h4>Lịch sử hỗ trợ</h4>
                  <ul className="support-history-logs">
                    <li>
                      <strong>Tư vấn lựa chọn Mainboard B760M</strong>
                      <small>#TK-2026-082 · 29/10/2026 · Đã giải quyết</small>
                    </li>
                    <li>
                      <strong>Kiểm tra tiến độ giao hàng</strong>
                      <small>#TK-2026-075 · 27/10/2026 · Đã giải quyết</small>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 7: BÁO CÁO HOẠT ĐỘNG KINH DOANH (Image 6)
              ========================================================================= */}
          {activeSection === "reports" && (
            <div className="admin-page-reports">
              <header className="reports-top-bar">
                <div className="reports-title-left">
                  <h1>Báo cáo Hoạt động Kinh doanh</h1>
                  <span className="live-demo-tag">Dữ liệu minh họa</span>
                </div>

                <div className="reports-controls-right">
                  <div className="period-tabs">
                    {["Hôm nay", "Tuần này", "Tháng này", "Năm nay", "Tùy chọn ngày"].map((p, idx) => (
                      <button
                        key={p}
                        type="button"
                        className={`period-btn ${idx === 2 ? "is-active" : ""}`}
                        onClick={() => setReportPeriod(p)}
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <button type="button" className="btn-report-export" onClick={() => window.print()}>
                    📥 Xuất file PDF
                  </button>
                  <button type="button" className="btn-report-excel" onClick={() => alert("Đang xuất file Excel báo cáo...")}>
                    📊 Xuất file Excel báo cáo
                  </button>
                </div>
              </header>

              {/* 4 Metric KPI Cards */}
              <div className="reports-kpis-grid">
                <article className="kpi-card">
                  <span className="kpi-label">Tổng doanh thu</span>
                  <strong className="kpi-number">1.450.000.000 đ</strong>
                  <span className="kpi-trend-up">+12.5% so với tháng trước</span>
                </article>

                <article className="kpi-card">
                  <span className="kpi-label">Tổng đơn hàng</span>
                  <strong className="kpi-number">342 đơn</strong>
                  <span className="kpi-trend-up">+8%</span>
                </article>

                <article className="kpi-card">
                  <span className="kpi-label">Giá trị trung bình đơn (AOV)</span>
                  <strong className="kpi-number">24.800.000 đ</strong>
                  <small className="kpi-sub">Giá trị mẫu trong kỳ báo cáo</small>
                </article>

                <article className="kpi-card is-danger">
                  <span className="kpi-label">Cảnh báo tồn kho thấp</span>
                  <strong className="kpi-number">14 linh kiện</strong>
                  <span className="kpi-badge-danger">Cần nhập gấp</span>
                </article>
              </div>

              {/* Chart & Low Stock Alerts Row */}
              <div className="reports-middle-grid">
                {/* Left Chart */}
                <div className="reports-chart-card">
                  <div className="chart-head">
                    <h3>Biểu đồ Doanh thu &amp; Lợi nhuận gộp</h3>
                    <small>BIỂU ĐỒ MẪU · 520 × 260 px</small>
                  </div>

                  <div className="chart-canvas-wireframe">
                    {/* SVG Chart visual representation */}
                    <svg viewBox="0 0 520 220" className="chart-svg">
                      {/* Grid lines */}
                      <line x1="40" y1="20" x2="500" y2="20" stroke="#f1f5f9" />
                      <line x1="40" y1="70" x2="500" y2="70" stroke="#f1f5f9" />
                      <line x1="40" y1="120" x2="500" y2="120" stroke="#f1f5f9" />
                      <line x1="40" y1="170" x2="500" y2="170" stroke="#cbd5e1" />

                      {/* Bar columns */}
                      <rect x="70" y="110" width="28" height="60" fill="#94a3b8" rx="2" />
                      <rect x="130" y="90" width="28" height="80" fill="#94a3b8" rx="2" />
                      <rect x="190" y="100" width="28" height="70" fill="#94a3b8" rx="2" />
                      <rect x="250" y="70" width="28" height="100" fill="#94a3b8" rx="2" />
                      <rect x="310" y="60" width="28" height="110" fill="#94a3b8" rx="2" />
                      <rect x="370" y="45" width="28" height="125" fill="#3b82f6" rx="2" />
                      <rect x="430" y="55" width="28" height="115" fill="#3b82f6" rx="2" />

                      {/* Target trend line */}
                      <polyline
                        points="84,120 144,110 204,95 264,80 324,65 384,50 444,40"
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth="2.5"
                        strokeDasharray="4 4"
                      />
                    </svg>

                    <div className="chart-legend-row">
                      <span className="legend-item">
                        <span className="bar-sample" /> Doanh thu thực tế
                      </span>
                      <span className="legend-item">
                        <span className="line-sample" /> Mục tiêu kinh doanh
                      </span>
                    </div>
                  </div>
                  <small className="chart-note">Chú thích: hình dạng biểu đồ minh họa, không phản ánh số liệu KPI.</small>
                </div>

                {/* Right Low Stock Warning List */}
                <div className="reports-lowstock-card">
                  <div className="lowstock-head">
                    <h3>Cảnh báo Tồn kho Linh kiện (&lt; 5 sản phẩm)</h3>
                  </div>

                  <div className="lowstock-list">
                    <div className="lowstock-item">
                      <div>
                        <strong>SKU-VGA-4070</strong>
                        <small className="d-block text-muted">GeForce RTX 4070 OC 12GB</small>
                      </div>
                      <span className="stock-danger-badge">Còn 1 cái</span>
                      <button type="button" className="btn-stock-order" onClick={() => alert("Tạo phiếu nhập SKU-VGA-4070")}>
                        Tạo phiếu nhập
                      </button>
                    </div>

                    <div className="lowstock-item">
                      <div>
                        <strong>SKU-CPU-14700K</strong>
                        <small className="d-block text-muted">Intel Core i7-14700K</small>
                      </div>
                      <span className="stock-danger-badge">Còn 3 cái</span>
                      <button type="button" className="btn-stock-order" onClick={() => alert("Tạo phiếu nhập SKU-CPU-14700K")}>
                        Tạo phiếu nhập
                      </button>
                    </div>

                    <div className="lowstock-item">
                      <div>
                        <strong>SKU-RAM-DDR5</strong>
                        <small className="d-block text-muted">Corsair 32GB DDR5 5600MHz</small>
                      </div>
                      <span className="stock-warning-badge">Còn 4 cái</span>
                      <button type="button" className="btn-stock-order" onClick={() => alert("Tạo phiếu nhập SKU-RAM-DDR5")}>
                        Tạo phiếu nhập
                      </button>
                    </div>

                    <div className="lowstock-item">
                      <div>
                        <strong>SKU-SSD-004</strong>
                        <small className="d-block text-muted">Kingston 1TB NVMe PCIe 4.0</small>
                      </div>
                      <span className="stock-danger-badge">Còn 2 cái</span>
                      <button type="button" className="btn-stock-order" onClick={() => alert("Tạo phiếu nhập SKU-SSD-004")}>
                        Tạo phiếu nhập
                      </button>
                    </div>
                  </div>

                  <button type="button" className="view-all-stock-link" onClick={() => setActiveSection("products")}>
                    Xem toàn bộ danh sách tồn kho thấp &gt;
                  </button>
                </div>
              </div>

              {/* Bottom Top Sellers Table */}
              <div className="reports-topsellers-card">
                <div className="topsellers-head">
                  <h3>Top Linh kiện &amp; Cấu hình PC Bán chạy nhất</h3>
                  <div className="topsellers-actions">
                    <span className="btn-opt-pill">• Phân tích hiệu quả tư vấn AI &amp; PC Builder</span>
                    <small>Xếp hạng theo doanh thu · Trong kỳ đã chọn</small>
                  </div>
                </div>

                <table className="admin-wireframe-table">
                  <thead>
                    <tr>
                      <th>Xếp hạng</th>
                      <th>Mã SKU</th>
                      <th>Tên sản phẩm / Bộ PC</th>
                      <th>Danh mục</th>
                      <th>Số lượng đã bán</th>
                      <th>Doanh thu tạo ra</th>
                      <th>Tỷ trọng đóng góp (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Top 1</strong></td>
                      <td>SKU-PC-01</td>
                      <td><strong>Bộ PC Gaming Prebuilt #01</strong></td>
                      <td>PC Trọn bộ</td>
                      <td>45 bộ</td>
                      <td><strong>675.000.000 đ</strong></td>
                      <td>
                        <div className="contrib-bar-wrap">
                          <div className="contrib-bar" style={{ width: "46.5%" }} />
                          <span>46.5%</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td><strong>Top 2</strong></td>
                      <td>SKU-CPU-02</td>
                      <td><strong>Intel Core i5-13400F Tray</strong></td>
                      <td>CPU</td>
                      <td>78 cái</td>
                      <td><strong>312.000.000 đ</strong></td>
                      <td>
                        <div className="contrib-bar-wrap">
                          <div className="contrib-bar" style={{ width: "21.5%" }} />
                          <span>21.5%</span>
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td><strong>Top 3</strong></td>
                      <td>SKU-VGA-03</td>
                      <td><strong>GeForce RTX 4060 8GB GDDR6</strong></td>
                      <td>VGA</td>
                      <td>32 cái</td>
                      <td><strong>256.000.000 đ</strong></td>
                      <td>
                        <div className="contrib-bar-wrap">
                          <div className="contrib-bar" style={{ width: "17.6%" }} />
                          <span>17.6%</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 8: QUẢN TRỊ CƠ SỞ TRI THỨC & AI TƯ VẤN (Image 8)
              ========================================================================= */}
          {activeSection === "ai-knowledge" && (
            <div className="admin-page-ai-knowledge">
              <header className="admin-view-header-row">
                <div>
                  <span className="section-breadcrumb">Quản trị / Dữ liệu AI tư vấn</span>
                  <h1>Quản trị Cơ sở Tri thức &amp; AI Tư vấn</h1>
                </div>
                <div className="header-actions-right">
                  <button type="button" className="btn-export-excel" onClick={() => alert("Xuất file CSV...")}>
                    📥 Xuất nhật ký hội thoại (CSV)
                  </button>
                  <button
                    type="button"
                    className="btn-add-product-cta"
                    onClick={() => {
                      setIsSyncingVector(true);
                      setTimeout(() => {
                        setIsSyncingVector(false);
                        alert("Đã đồng bộ pgvector thành công!");
                      }, 1200);
                    }}
                  >
                    🔄 {isSyncingVector ? "Đang đồng bộ..." : "Đồng bộ & Re-index Vector (pgvector)"}
                  </button>
                </div>
              </header>

              {/* 3 Metric KPI Cards */}
              <div className="ai-kpi-grid">
                <article className="kpi-card">
                  <span className="kpi-label">Tổng số Vector Embeddings</span>
                  <strong className="kpi-number">12.450 vectors</strong>
                  <small className="kpi-sub">Lần đồng bộ cuối: 15 phút trước</small>
                </article>

                <article className="kpi-card">
                  <span className="kpi-label">Tỷ lệ phản hồi AI chính xác</span>
                  <strong className="kpi-number">96.4%</strong>
                  <small className="kpi-sub">Đánh giá từ 1.820 phiên chat</small>
                </article>

                <article className="kpi-card">
                  <span className="kpi-label">Quy tắc tương thích linh kiện</span>
                  <strong className="kpi-number">48 Rules</strong>
                  <small className="kpi-sub">Socket, RAM, TDP, Kích thước</small>
                </article>
              </div>

              {/* Two Column Grid */}
              <div className="ai-knowledge-grid">
                {/* Left Card: Đồng bộ & Re-index Vector Embeddings (pgvector) */}
                <div className="ai-card">
                  <span className="card-kicker">CƠ SỞ TRI THỨC / RAG</span>
                  <h3>Đồng bộ &amp; Re-index Vector Embeddings (pgvector)</h3>
                  <p className="card-desc">Cập nhật cơ sở tri thức sản phẩm mới nhất vào hệ thống RAG</p>

                  <div className="sync-status-box">
                    <div className="sync-head">
                      <span>Trạng thái đồng bộ:</span>
                      <span className="badge-synced">✓ pgvector Synced</span>
                    </div>
                    <div className="index-progress-row">
                      <span>Đang index: 100%</span>
                      <div className="progress-bar-bg">
                        <div className="progress-bar-fill" style={{ width: "100%" }} />
                      </div>
                    </div>
                    <small className="embed-model-meta">
                      Embedding Model: text-embedding-3-small | Chunks: 3.200
                    </small>
                  </div>

                  <div className="ai-expand-training-box">
                    <span className="expand-title">ĐIỂM MỞ RỘNG · TÁI LẬP CHỈ MỤC &amp; HUẤN LUYỆN</span>
                    <button
                      type="button"
                      className="btn-reindex-all"
                      onClick={() => alert("Bắt đầu Re-index toàn bộ dữ liệu kho.")}
                    >
                      Re-index toàn bộ dữ liệu kho
                    </button>
                    <button
                      type="button"
                      className="btn-finetune-dataset"
                      onClick={() => alert("Bắt đầu chu trình Fine-tune tập dữ liệu tri thức.")}
                    >
                      Huấn luyện lại / Fine-tune tập dữ liệu tri thức
                    </button>
                  </div>
                </div>

                {/* Right Card: Cấu hình Quy tắc Tương thích Linh kiện */}
                <div className="ai-card">
                  <span className="card-kicker">BỘ QUY TẮC / PC BUILDER</span>
                  <h3>Cấu hình Quy tắc Tương thích Linh kiện (Compatibility Rules)</h3>
                  <p className="card-desc">Thiết lập điều kiện ràng buộc kỹ thuật cho AI &amp; công cụ PC Builder</p>

                  <div className="rules-list">
                    <div className="rule-item">
                      <div>
                        <strong>Socket Match</strong>
                        <code>CPU.socket == Mainboard.socket</code>
                      </div>
                      <label className="switch-toggle-label">
                        <input
                          type="checkbox"
                          checked={rulesState.socket}
                          onChange={(e) => setRulesState({ ...rulesState, socket: e.target.checked })}
                        />
                        <span className="slider" />
                        <small>{rulesState.socket ? "Enabled" : "Disabled"}</small>
                      </label>
                    </div>

                    <div className="rule-item">
                      <div>
                        <strong>RAM Type Match</strong>
                        <code>RAM.type in Mainboard.ram_support</code>
                      </div>
                      <label className="switch-toggle-label">
                        <input
                          type="checkbox"
                          checked={rulesState.ram}
                          onChange={(e) => setRulesState({ ...rulesState, ram: e.target.checked })}
                        />
                        <span className="slider" />
                        <small>{rulesState.ram ? "Enabled" : "Disabled"}</small>
                      </label>
                    </div>

                    <div className="rule-item">
                      <div>
                        <strong>PSU Wattage Safety</strong>
                        <code>PSU.wattage &gt;= Total_TDP * 1.25</code>
                      </div>
                      <label className="switch-toggle-label">
                        <input
                          type="checkbox"
                          checked={rulesState.psu}
                          onChange={(e) => setRulesState({ ...rulesState, psu: e.target.checked })}
                        />
                        <span className="slider" />
                        <small>{rulesState.psu ? "Enabled" : "Disabled"}</small>
                      </label>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-add-rule-outline"
                    onClick={() => alert("Mở modal thêm quy tắc tương thích mới...")}
                  >
                    + Thêm quy tắc tương thích mới
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 9: CẤU HÌNH SYSTEM PROMPT & GIÁM SÁT NHẬT KÝ AI (Image 5)
              ========================================================================= */}
          {activeSection === "ai-prompt" && (
            <div className="admin-page-ai-prompt">
              <header className="admin-view-header-row">
                <div>
                  <span className="section-breadcrumb">Quản trị AI &gt; System Prompt &amp; AI Logs</span>
                  <h1>Cấu hình System Prompt &amp; Giám sát Nhật ký AI</h1>
                  <small className="text-muted">Quản lý System Prompt và giám sát nhật ký phản hồi AI</small>
                </div>
              </header>

              <div className="ai-prompt-grid">
                {/* Left Side: System Prompt */}
                <div className="prompt-left-col">
                  <div className="ai-card">
                    <span className="card-kicker">CẤU HÌNH / SYSTEM PROMPT</span>
                    <h3>Quản lý System Prompt</h3>

                    <label className="editor-field">
                      <span>Mô hình LLM:</span>
                      <select value={aiModel} onChange={(e) => setAiModel(e.target.value)}>
                        <option value="GPT-4o">GPT-4o</option>
                        <option value="Claude 3.5 Sonnet">Claude 3.5 Sonnet</option>
                        <option value="Gemini Pro">Gemini Pro</option>
                      </select>
                      <small className="field-hint">Lựa chọn: GPT-4o / Claude 3.5 Sonnet / Gemini Pro</small>
                    </label>

                    <label className="editor-field">
                      <div className="textarea-head-row">
                        <span>System Persona &amp; Core Guidelines</span>
                        <small>TEXTAREA · 10 DÒNG</small>
                      </div>
                      <textarea
                        rows={10}
                        className="prompt-code-textarea"
                        value={systemPersonaText}
                        onChange={(e) => setSystemPersonaText(e.target.value)}
                      />
                    </label>

                    {/* Parameters sliders */}
                    <div className="prompt-sliders-row">
                      <div className="slider-item">
                        <span>Temperature: <b>{temperature}</b></span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={temperature}
                          onChange={(e) => setTemperature(Number(e.target.value))}
                        />
                      </div>
                      <div className="slider-item">
                        <span>Max Output Tokens: <b>{maxTokens}</b></span>
                        <input
                          type="range"
                          min="512"
                          max="4096"
                          step="256"
                          value={maxTokens}
                          onChange={(e) => setMaxTokens(Number(e.target.value))}
                        />
                      </div>
                      <div className="slider-item">
                        <span>Top-P: <b>{topP}</b></span>
                        <input
                          type="range"
                          min="0.1"
                          max="1"
                          step="0.05"
                          value={topP}
                          onChange={(e) => setTopP(Number(e.target.value))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Kịch bản tư vấn phân luồng */}
                  <div className="ai-card">
                    <h3>Kịch bản tư vấn phân luồng</h3>
                    <div className="script-tabs-row">
                      <button
                        type="button"
                        className={`script-tab ${aiScriptTab === "gaming" ? "is-active" : ""}`}
                        onClick={() => setAiScriptTab("gaming")}
                      >
                        Kịch bản Gaming
                      </button>
                      <button
                        type="button"
                        className={`script-tab ${aiScriptTab === "render" ? "is-active" : ""}`}
                        onClick={() => setAiScriptTab("render")}
                      >
                        Kịch bản Đồ họa / Render
                      </button>
                      <button
                        type="button"
                        className={`script-tab ${aiScriptTab === "office" ? "is-active" : ""}`}
                        onClick={() => setAiScriptTab("office")}
                      >
                        Kịch bản Văn phòng
                      </button>
                    </div>

                    <textarea
                      rows={4}
                      className="script-textarea"
                      defaultValue="Hướng dẫn đề xuất cấu hình theo từng mức ngân sách cụ thể..."
                    />

                    <div className="script-actions-row">
                      <button
                        type="button"
                        className="btn-playground-test"
                        onClick={() => alert("Mở cửa sổ thử nghiệm Prompt (Playground)...")}
                      >
                        Thử nghiệm Prompt (Playground)
                      </button>
                      <button
                        type="button"
                        className="btn-save-prompt"
                        onClick={() => alert("Đã lưu & áp dụng bản System Prompt mới.")}
                      >
                        Lưu &amp; Áp dụng bản Prompt mới
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Side: AI Logs & Fine-tuning */}
                <div className="prompt-right-col">
                  <div className="ai-card">
                    <span className="card-kicker">GIÁM SÁT &amp; ĐÁNH GIÁ / AI LOGS</span>
                    <h3>Nhật ký hội thoại AI gần đây</h3>
                    <select className="logs-filter-select">
                      <option>Lọc: Tất cả</option>
                      <option>Có phản hồi tiêu cực</option>
                      <option>Sai tương thích</option>
                    </select>

                    <div className="ai-logs-list">
                      <article className="log-card">
                        <div className="log-head">
                          <span className="log-type-tag">HỘI THOẠI</span>
                          <small>10:15 · Session #9821</small>
                        </div>
                        <strong>Tư vấn máy 20tr chơi Wukong</strong>
                        <p>Đề xuất i5 13400F + RTX 4060...</p>
                        <div className="log-badges-row">
                          <span className="badge-log-positive">👍 Tích cực</span>
                          <span className="badge-log-compat">Độ tương thích: 100%</span>
                        </div>
                      </article>

                      <article className="log-card is-flagged">
                        <div className="log-head">
                          <span className="log-type-tag is-danger">CẦN XEM XÉT</span>
                          <span className="flag-icon">🚩</span>
                        </div>
                        <strong>Main B760 lắp được DDR4 không?</strong>
                        <p>Cần kiểm tra phiên bản mã D4...</p>
                        <div className="log-badges-row">
                          <span className="badge-log-negative">👎 Tiêu cực</span>
                          <span className="badge-log-tagging">Cần gắn nhãn dữ liệu</span>
                        </div>
                        <button
                          type="button"
                          className="btn-flag-finetune"
                          onClick={() => alert("Đã gắn cờ phiên chat này làm mẫu Fine-tune.")}
                        >
                          🚩 Gắn cờ làm mẫu Fine-tune
                        </button>
                      </article>
                    </div>
                  </div>

                  <div className="ai-card">
                    <span className="card-kicker">ĐIỂM MỞ RỘNG / HUẤN LUYỆN LẠI · FINE-TUNE</span>
                    <h3>Tinh chỉnh dữ liệu tri thức</h3>
                    <div className="finetune-box">
                      <strong>Tập dữ liệu đã gắn cờ để huấn luyện lại (34 mẫu)</strong>
                      <p>
                        Dữ liệu phản hồi sai hoặc chưa tối ưu từ AI Logs sẽ được tổng hợp để bổ sung vào vector tri thức hoặc bộ dữ liệu tinh chỉnh.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-start-finetune"
                      onClick={() => alert("Bắt đầu chu trình Fine-tune & cập nhật tri thức mới.")}
                    >
                      Bắt đầu chu trình Fine-tune / Cập nhật tri thức mới
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 10: PHÂN TÍCH TỶ LỆ CHUYỂN ĐỔI TỪ AI & DỰNG PC (Image 1)
              ========================================================================= */}
          {activeSection === "ai-conversion" && (
            <div className="admin-page-conversion-analytics">
              {/* Breadcrumb & Header */}
              <div className="admin-view-header-row">
                <div className="header-title-left">
                  <div className="admin-view-breadcrumb">
                    <span>Báo cáo kinh doanh</span> &gt; <span>Hiệu quả Tư vấn AI &amp; PC Builder</span>
                  </div>
                  <h1>Phân tích Tỷ lệ Chuyển đổi từ AI &amp; Công cụ Dựng PC</h1>
                  <span className="analytics-kicker">PCSTORE MANAGER / AI &amp; PC BUILDER</span>
                </div>
                <div className="header-actions-right">
                  <span className="demo-data-badge">Dữ liệu minh họa</span>
                  <select
                    className="period-filter-select"
                    value={conversionTimeframe}
                    onChange={(e) => setConversionTimeframe(e.target.value)}
                  >
                    <option value="7d">7 ngày qua</option>
                    <option value="30d">30 ngày qua</option>
                    <option value="90d">Quý này</option>
                  </select>
                  <button
                    type="button"
                    className="btn-export-excel"
                    onClick={() => alert("Đang xuất báo cáo phân tích hiệu quả AI (.xlsx)...")}
                  >
                    📥 Xuất báo cáo phân tích (.xlsx)
                  </button>
                </div>
              </div>

              {/* Phễu chuyển đổi từ Tư vấn đến Đơn hàng */}
              <div className="conversion-funnel-card">
                <h3>Phễu chuyển đổi từ Tư vấn đến Đơn hàng</h3>
                <div className="funnel-steps-grid">
                  <div className="funnel-step-item">
                    <div className="step-icon-circle">🤖</div>
                    <span className="step-label">Phiên chat AI / Dựng PC</span>
                    <strong className="step-value">15.420 lượt</strong>
                  </div>

                  <div className="funnel-arrow">➔</div>

                  <div className="funnel-step-item">
                    <div className="step-icon-circle">⚙</div>
                    <span className="step-label">Đề xuất cấu hình thành công</span>
                    <strong className="step-value">11.200 cấu hình <span className="rate-sub">(72.6%)</span></strong>
                  </div>

                  <div className="funnel-arrow">➔</div>

                  <div className="funnel-step-item">
                    <div className="step-icon-circle">🛒</div>
                    <span className="step-label">Thêm vào giỏ hàng</span>
                    <strong className="step-value">3.580 lượt <span className="rate-sub">(23.2%)</span></strong>
                  </div>

                  <div className="funnel-arrow">➔</div>

                  <div className="funnel-step-item is-final-success">
                    <div className="step-icon-circle is-check">✓</div>
                    <span className="step-label">Đơn hàng thanh toán thành công</span>
                    <strong className="step-value text-success">1.240 đơn <span className="rate-sub">(8.0%)</span></strong>
                  </div>
                </div>
                <div className="funnel-caption-note">
                  * Tỷ lệ chuyển đổi được tính trên tổng 15.420 phiên ban đầu, không phải tỷ lệ giữa hai bước liên tiếp.
                </div>
              </div>

              {/* 2-Column Section: Doanh thu theo Nguồn & Top Cấu hình */}
              <div className="conversion-two-col-grid">
                {/* Left: Doanh thu theo Nguồn tư vấn (Donut) */}
                <div className="analytics-card">
                  <h3>Doanh thu đóng góp theo Nguồn tư vấn</h3>
                  <div className="donut-chart-wrapper">
                    <div className="donut-visual-container">
                      <svg viewBox="0 0 160 160" className="donut-svg">
                        <circle cx="80" cy="80" r="60" fill="transparent" stroke="#e2e8f0" strokeWidth="22" />
                        {/* 52% AI Chatbot */}
                        <circle
                          cx="80"
                          cy="80"
                          r="60"
                          fill="transparent"
                          stroke="#0f172a"
                          strokeWidth="22"
                          strokeDasharray="196 377"
                          strokeDashoffset="94"
                        />
                        {/* 38% PC Builder */}
                        <circle
                          cx="80"
                          cy="80"
                          r="60"
                          fill="transparent"
                          stroke="#475569"
                          strokeWidth="22"
                          strokeDasharray="143 377"
                          strokeDashoffset="-102"
                        />
                        {/* 10% Chuyển từ AI sang PC Builder */}
                        <circle
                          cx="80"
                          cy="80"
                          r="60"
                          fill="transparent"
                          stroke="#94a3b8"
                          strokeWidth="22"
                          strokeDasharray="38 377"
                          strokeDashoffset="-245"
                        />
                      </svg>
                      <div className="donut-center-label">
                        <small>Tổng tư vấn</small>
                        <strong>1.000 Tỷ</strong>
                      </div>
                    </div>

                    <div className="donut-legend-list">
                      <div className="legend-item">
                        <span className="legend-color-box color-slate-dark"></span>
                        <div>
                          <div className="legend-title">AI Chatbot (Tư vấn tự động)</div>
                          <strong className="legend-amount">520.000.000 đ - 52%</strong>
                        </div>
                      </div>

                      <div className="legend-item">
                        <span className="legend-color-box color-slate-mid"></span>
                        <div>
                          <div className="legend-title">Tự dựng trên công cụ PC Builder</div>
                          <strong className="legend-amount">380.000.000 đ - 38%</strong>
                        </div>
                      </div>

                      <div className="legend-item">
                        <span className="legend-color-box color-slate-light"></span>
                        <div>
                          <div className="legend-title">Chuyển cấu hình từ AI sang PC Builder tùy chỉnh</div>
                          <strong className="legend-amount">100.000.000 đ - 10%</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="chart-footer-note">Biểu đồ giữ chỗ • Tỷ trọng doanh thu theo nguồn tư vấn.</div>
                </div>

                {/* Right: Top Cấu hình chuyển đổi cao nhất */}
                <div className="analytics-card">
                  <h3>Top Cấu hình chuyển đổi cao nhất</h3>
                  <table className="admin-table is-compact">
                    <thead>
                      <tr>
                        <th>Tên cấu hình</th>
                        <th>Tầm giá</th>
                        <th>Lượt tạo</th>
                        <th>Số đơn chốt</th>
                        <th>Tỷ lệ CR</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td><strong>Cấu hình PC Gaming 20-25Tr</strong></td>
                        <td>22.500.000 đ</td>
                        <td>450</td>
                        <td>85 đơn</td>
                        <td><strong className="text-success">18.8%</strong></td>
                      </tr>
                      <tr>
                        <td><strong>Cấu hình Đồ họa / Render 30-40Tr</strong></td>
                        <td>35.000.000 đ</td>
                        <td>280</td>
                        <td>42 đơn</td>
                        <td><strong className="text-success">15.0%</strong></td>
                      </tr>
                      <tr>
                        <td><strong>Cấu hình Văn phòng giá rẻ</strong></td>
                        <td>9.500.000 đ</td>
                        <td>190</td>
                        <td>38 đơn</td>
                        <td><strong className="text-success">20.0%</strong></td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="chart-footer-note">Các cấu hình minh họa trong kỳ báo cáo.</div>
                </div>
              </div>

              {/* Bottom Insight Card */}
              <div className="analytics-insight-card">
                <div className="insight-title">
                  <span className="bulb-icon">💡</span>
                  <strong>Gợi ý tối ưu kinh doanh từ dữ liệu AI:</strong>
                </div>
                <ul className="insight-bullets">
                  <li>
                    Nhu cầu cấu hình tầm giá 20-25Tr chiếm <strong>45%</strong> tổng phiên hỏi nhưng VGA tương ứng đang sắp hết hàng.
                  </li>
                  <li>
                    Linh kiện <strong>RAM DDR5 32GB</strong> có tỷ lệ thêm vào giỏ cao nhất qua công cụ PC Builder.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 11: DANH SÁCH TÀI KHOẢN NGƯỜI DÙNG & PHÂN QUYỀN RBAC (Image 4)
              ========================================================================= */}
          {activeSection === "users" && (
            <div className="admin-page-users-list">
              <div className="admin-view-header-row">
                <div className="header-title-left">
                  <div className="admin-view-breadcrumb">UC14 · Quản lý người dùng &amp; Phân quyền</div>
                  <h1>Danh sách Tài khoản Người dùng</h1>
                  <span className="header-total-tag">Tổng: 4.820 tài khoản</span>
                </div>
                <div className="header-actions-right">
                  <button
                    type="button"
                    className="btn-export-excel"
                    onClick={() => alert("Đang xuất danh sách tài khoản CSV...")}
                  >
                    📥 Xuất danh sách (CSV)
                  </button>
                  <button
                    type="button"
                    className="btn-add-product-cta"
                    onClick={() => {
                      setEditingUserTarget(null);
                      setNewUserData({
                        fullName: "",
                        email: "",
                        phone: "",
                        branch: "Showroom Hà Nội",
                        role: "Staff",
                        permRevenue: false,
                        permHighOrder: true,
                        permAiVector: false,
                        tempPassword: "PCStore@2026#",
                        forceChangePass: true,
                      });
                      setCreateUserModalOpen(true);
                    }}
                  >
                    + Cấp phát tài khoản mới (RBAC)
                  </button>
                </div>
              </div>

              {/* Filter Row */}
              <div className="admin-filter-selects-row">
                <select value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)}>
                  <option value="all">Vai trò: Tất cả (Tất cả / Admin / Manager / Staff / Customer)</option>
                  <option value="Admin">Admin (Quản trị viên)</option>
                  <option value="Manager">Manager (Quản lý)</option>
                  <option value="Staff">Staff (Nhân viên)</option>
                  <option value="Customer">Customer (Khách hàng)</option>
                </select>

                <select value={userStatusFilter} onChange={(e) => setUserStatusFilter(e.target.value)}>
                  <option value="all">Trạng thái: Tất cả (Tất cả / Hoạt động / Đã khóa)</option>
                  <option value="active">Hoạt động (Active)</option>
                  <option value="blocked">Đã khóa (Blocked)</option>
                </select>

                <div className="date-filter-box">
                  <span className="date-icon">📅</span>
                  <input
                    type="text"
                    placeholder="Ngày tạo tài khoản (Từ ngày — Đến ngày)"
                    value={userDateFilter}
                    onChange={(e) => setUserDateFilter(e.target.value)}
                  />
                </div>
              </div>

              {/* Users Table */}
              <div className="admin-table-container">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th style={{ width: "40px" }}>
                        <input
                          type="checkbox"
                          checked={selectedUserIds.length === usersList.length && usersList.length > 0}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedUserIds(usersList.map((u) => u.id));
                            } else {
                              setSelectedUserIds([]);
                            }
                          }}
                        />
                      </th>
                      <th>Người dùng (Tên &amp; Email)</th>
                      <th>Số điện thoại</th>
                      <th>Vai trò (RBAC Role)</th>
                      <th>Ngày tham gia</th>
                      <th>Lần đăng nhập cuối</th>
                      <th>Trạng thái</th>
                      <th style={{ textAlign: "right" }}>Hành động</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList
                      .filter((u) => (userRoleFilter === "all" ? true : u.role === userRoleFilter))
                      .filter((u) => (userStatusFilter === "all" ? true : u.status === userStatusFilter))
                      .map((user) => {
                        const isSelected = selectedUserIds.includes(user.id);
                        return (
                          <tr key={user.id} className={isSelected ? "is-row-selected" : ""}>
                            <td>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {
                                  setSelectedUserIds((prev) =>
                                    prev.includes(user.id) ? prev.filter((id) => id !== user.id) : [...prev, user.id]
                                  );
                                }}
                              />
                            </td>
                            <td>
                              <div className="user-profile-cell">
                                <div className="user-avatar-badge">👤</div>
                                <div>
                                  <strong>{user.name}</strong>
                                  <small className="user-email-text">{user.email}</small>
                                </div>
                              </div>
                            </td>
                            <td>{user.phone}</td>
                            <td>
                              <span className={`rbac-badge role-${user.role.toLowerCase()}`}>
                                {user.roleDetail || user.roleLabel || user.role}
                              </span>
                            </td>
                            <td>{user.joinedDate}</td>
                            <td>{user.lastLogin}</td>
                            <td>
                              {user.status === "active" ? (
                                <span className="status-badge-active">• Hoạt động</span>
                              ) : (
                                <span className="status-badge-blocked">Đã khóa (Blocked)</span>
                              )}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div className="table-actions-cluster">
                                <button
                                  type="button"
                                  className="btn-edit-role"
                                  onClick={() => {
                                    setEditingUserTarget(user);
                                    setNewUserData({
                                      fullName: user.name,
                                      email: user.email,
                                      phone: user.phone,
                                      branch: "Showroom Hà Nội",
                                      role: user.role,
                                      permRevenue: user.role === "Admin" || user.role === "Manager",
                                      permHighOrder: true,
                                      permAiVector: user.role === "Admin",
                                      tempPassword: "PCStore@2026#",
                                      forceChangePass: false,
                                    });
                                    setCreateUserModalOpen(true);
                                  }}
                                >
                                  Sửa quyền
                                </button>
                                <button
                                  type="button"
                                  className="action-icon-btn"
                                  title={user.status === "active" ? "Khóa tài khoản" : "Mở khóa tài khoản"}
                                  onClick={() => {
                                    setUsersList((prev) =>
                                      prev.map((item) =>
                                        item.id === user.id
                                          ? { ...item, status: item.status === "active" ? "blocked" : "active" }
                                          : item
                                      )
                                    );
                                  }}
                                >
                                  {user.status === "active" ? "🔒" : "🔓"}
                                </button>
                                <button
                                  type="button"
                                  className="action-icon-btn"
                                  title="Đặt lại mật khẩu"
                                  onClick={() => {
                                    setSelectedResetUser(user);
                                    setGeneratedPass("8k#dM9!xZ");
                                    setResetPassModalOpen(true);
                                  }}
                                >
                                  🔑
                                </button>
                                <button
                                  type="button"
                                  className="action-icon-btn"
                                  title="Xem nhật ký hoạt động (Logs)"
                                  onClick={() => {
                                    setSelectedLogUser(user);
                                    setUserLogsModalOpen(true);
                                  }}
                                >
                                  👁
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              {/* Table Footer: Bulk action & Pagination */}
              <div className="table-bottom-bar">
                <div className="bulk-actions-left">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={selectedUserIds.length === usersList.length && usersList.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedUserIds(usersList.map((u) => u.id));
                        } else {
                          setSelectedUserIds([]);
                        }
                      }}
                    />
                    <span>Chọn tất cả</span>
                  </label>
                  <button
                    type="button"
                    className="btn-bulk-block"
                    disabled={selectedUserIds.length === 0}
                    onClick={() => {
                      setUsersList((prev) =>
                        prev.map((u) => (selectedUserIds.includes(u.id) ? { ...u, status: "blocked" } : u))
                      );
                      alert(`Đã khóa ${selectedUserIds.length} tài khoản đã chọn.`);
                    }}
                  >
                    Khóa các tài khoản đã chọn
                  </button>
                </div>

                <div className="pagination-bar">
                  <span>Page 1 of 241</span>
                  <div className="pagination-pages">
                    <button type="button" className="page-btn">&lt;</button>
                    <button type="button" className="page-btn is-current">1</button>
                    <button type="button" className="page-btn">2</button>
                    <button type="button" className="page-btn">3</button>
                    <span className="page-ellipsis">...</span>
                    <button type="button" className="page-btn">241</button>
                    <button type="button" className="page-btn">&gt;</button>
                  </div>
                </div>
              </div>

              {/* Chú giải hành động */}
              <div className="admin-audit-footer-row">
                <div className="audit-legend">
                  <strong>Chú giải hành động:</strong>
                  <span>🔒 Khóa tài khoản</span>
                  <span>🔓 Mở khóa</span>
                  <span>🔑 Reset MK</span>
                  <span>👁 Xem Logs</span>
                </div>
                <div className="audit-disclaimer">
                  Dữ liệu minh họa giả lập - Số điện thoại đã được che - Không sử dụng thông tin cá nhân thật.
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 12: GIÁM SÁT HIỆU NĂNG MÁY CHỦ & NHẬT KÝ HỆ THỐNG (Image 7)
              ========================================================================= */}
          {activeSection === "system-monitor" && (
            <div className="admin-page-system-monitor">
              {/* Header */}
              <div className="admin-view-header-row">
                <div className="header-title-left">
                  <div className="admin-view-breadcrumb">Hệ thống &gt; Giám sát &amp; Nhật ký</div>
                  <h1>Giám sát Hiệu năng Máy chủ &amp; Nhật ký Hệ thống</h1>
                </div>
                <div className="header-actions-right">
                  <button
                    type="button"
                    className="btn-header-secondary"
                    onClick={() => setAlertModalOpen(true)}
                  >
                    🔔 Cấu hình cảnh báo sự cố tự động (Alerts)
                  </button>
                  <button
                    type="button"
                    className="btn-header-primary"
                    onClick={() => setActiveSection("system-maintenance")}
                  >
                    🛠 Bảo trì &amp; Tác vụ hệ thống
                  </button>
                </div>
              </div>

              {/* 4 Performance KPI Cards */}
              <div className="server-gauges-grid">
                <div className="gauge-kpi-card">
                  <div className="gauge-header">
                    <span>CPU Usage</span>
                    <strong className="gauge-percent">42%</strong>
                  </div>
                  <div className="gauge-bar-track">
                    <div className="gauge-bar-fill fill-normal" style={{ width: "42%" }}></div>
                  </div>
                  <div className="gauge-sub">
                    <small>8 Cores Intel Xeon E-2388G @ 3.20GHz</small>
                    <span className="badge-status-normal">Bình thường</span>
                  </div>
                </div>

                <div className="gauge-kpi-card">
                  <div className="gauge-header">
                    <span>Memory (RAM)</span>
                    <strong className="gauge-percent">18.2 / 32 GB (57%)</strong>
                  </div>
                  <div className="gauge-bar-track">
                    <div className="gauge-bar-fill fill-normal" style={{ width: "57%" }}></div>
                  </div>
                  <div className="gauge-sub">
                    <small>Cached: 4.8 GB | Free: 9.0 GB</small>
                    <span className="badge-status-normal">Ổn định</span>
                  </div>
                </div>

                <div className="gauge-kpi-card">
                  <div className="gauge-header">
                    <span>Active DB Connections</span>
                    <strong className="gauge-percent">84 / 150</strong>
                  </div>
                  <div className="gauge-bar-track">
                    <div className="gauge-bar-fill fill-healthy" style={{ width: "56%" }}></div>
                  </div>
                  <div className="gauge-sub">
                    <small>PostgreSQL 16 Pool • Avg Query: 14ms</small>
                    <span className="badge-status-healthy">Tốt</span>
                  </div>
                </div>

                <div className="gauge-kpi-card">
                  <div className="gauge-header">
                    <span>Disk Storage (SSD)</span>
                    <strong className="gauge-percent">340 / 500 GB (68%)</strong>
                  </div>
                  <div className="gauge-bar-track">
                    <div className="gauge-bar-fill fill-warning" style={{ width: "68%" }}></div>
                  </div>
                  <div className="gauge-sub">
                    <small>Log files: 42 GB | pgvector: 18 GB</small>
                    <span className="badge-status-warning">Cảnh báo nhẹ</span>
                  </div>
                </div>
              </div>

              {/* System & Audit Logs Viewer Card */}
              <div className="system-logs-card">
                <div className="logs-card-header">
                  <div>
                    <h3>System &amp; Audit Logs Viewer</h3>
                    <small>Nhật ký hệ thống &amp; Ghi vết hoạt động thời gian thực</small>
                  </div>
                  <div className="logs-header-actions">
                    <label className="realtime-toggle-label">
                      <input
                        type="checkbox"
                        checked={systemAutoRefresh}
                        onChange={(e) => setSystemAutoRefresh(e.target.checked)}
                      />
                      <span>Tự động cuộn &amp; Cập nhật thời gian thực (Auto-refresh: 5s)</span>
                      {systemAutoRefresh && <span className="live-pulse-dot"></span>}
                    </label>
                  </div>
                </div>

                {/* Filter Toolbar */}
                <div className="logs-filter-toolbar">
                  <select value={logSeverityFilter} onChange={(e) => setLogSeverityFilter(e.target.value)}>
                    <option value="all">Mức độ: Tất cả (INFO / WARN / ERROR / CRITICAL)</option>
                    <option value="INFO">INFO</option>
                    <option value="WARN">WARN</option>
                    <option value="ERROR">ERROR</option>
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="AUDIT">AUDIT</option>
                  </select>

                  <select value={logServiceFilter} onChange={(e) => setLogServiceFilter(e.target.value)}>
                    <option value="all">Dịch vụ: Tất cả</option>
                    <option value="API Gateway">API Gateway</option>
                    <option value="Worker-RAG">Worker-RAG</option>
                    <option value="PostgreSQL">PostgreSQL</option>
                    <option value="Admin Auth">Admin Auth</option>
                    <option value="Payment Service">Payment Service</option>
                  </select>

                  <div className="logs-search-box">
                    <span className="search-icon">⌕</span>
                    <input
                      type="text"
                      placeholder="Lọc từ khóa, endpoint, IP, mã lỗi (500, 404)..."
                      value={logSearchQuery}
                      onChange={(e) => setLogSearchQuery(e.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-download-log"
                    onClick={() => alert("Đang tải file system.log về máy...")}
                  >
                    📥 Tải file log (.log)
                  </button>
                </div>

                {/* Logs Table */}
                <div className="admin-table-container">
                  <table className="admin-table is-logs-table">
                    <thead>
                      <tr>
                        <th>Thời gian</th>
                        <th>Mức độ</th>
                        <th>Dịch vụ</th>
                        <th>IP / Client</th>
                        <th>Nội dung thông điệp</th>
                        <th style={{ textAlign: "right" }}>Chi tiết / Stack</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        {
                          id: "log-1",
                          time: "11:42:05.112",
                          level: "INFO",
                          service: "API Gateway",
                          ip: "14.161.22.40",
                          message: "GET /api/v1/products?cat=vga 200 OK (38ms)",
                          stack: "Route: /api/v1/products\nStatus: 200 OK\nPayload Size: 42KB\nCache: HIT",
                        },
                        {
                          id: "log-2",
                          time: "11:41:58.820",
                          level: "WARN",
                          service: "Worker-RAG",
                          ip: "127.0.0.1",
                          message: "Embedding latency spike: 412ms on OpenAI API",
                          stack: "Warning: High response latency from remote embedding API.\nLatency: 412ms (>200ms threshold)\nSession: #9821",
                        },
                        {
                          id: "log-3",
                          time: "11:40:12.004",
                          level: "ERROR",
                          service: "PostgreSQL",
                          ip: "10.0.4.12",
                          message: "Connection pool acquisition timeout (>5000ms)",
                          stack: "Error: QueryTimeout\nat pg-pool/acquire (pool.js:84)\nat queryExecutor (/server/db/index.js:142)\nPool: 84/150 busy",
                        },
                        {
                          id: "log-4",
                          time: "11:38:45.302",
                          level: "AUDIT",
                          service: "Admin Auth",
                          ip: "118.69.10.8",
                          message: "User staff_b@pcstore.vn updated product SKU-VGA-4070",
                          stack: "Action: UPDATE_PRODUCT\nUser: staff_b@pcstore.vn\nTarget: SKU-VGA-4070 (Stock: 18 -> 15)\nIP: 118.69.10.8",
                        },
                        {
                          id: "log-5",
                          time: "11:35:10.980",
                          level: "CRITICAL",
                          service: "Payment Service",
                          ip: "14.161.22.40",
                          message: "VietQR webhook signature mismatch on transaction #VQR-8831",
                          stack: "SecurityAlert: Invalid HMAC SHA256 Signature\nReceived: 8a7c... != Computed: 9f12...\nTx: #VQR-8831",
                        },
                      ]
                        .filter((item) => (logSeverityFilter === "all" ? true : item.level === logSeverityFilter))
                        .filter((item) => (logServiceFilter === "all" ? true : item.service === logServiceFilter))
                        .filter((item) =>
                          logSearchQuery
                            ? item.message.toLowerCase().includes(logSearchQuery.toLowerCase()) ||
                              item.ip.includes(logSearchQuery)
                            : true
                        )
                        .map((entry) => (
                          <tr key={entry.id}>
                            <td className="log-time-cell">{entry.time}</td>
                            <td>
                              <span className={`log-level-badge level-${entry.level.toLowerCase()}`}>
                                {entry.level}
                              </span>
                            </td>
                            <td><strong>{entry.service}</strong></td>
                            <td><code>{entry.ip}</code></td>
                            <td className="log-msg-cell">
                              {entry.message}
                              {expandedLogId === entry.id && (
                                <div className="log-stack-trace">
                                  <pre>{entry.stack}</pre>
                                </div>
                              )}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <button
                                type="button"
                                className="btn-view-trace"
                                onClick={() =>
                                  setExpandedLogId(expandedLogId === entry.id ? null : entry.id)
                                }
                              >
                                {expandedLogId === entry.id ? "Thu gọn" : "Xem Stack"}
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 13: BẢO TRÌ HỆ THỐNG & QUẢN LÝ SAO LƯU DỮ LIỆU (Image 8)
              ========================================================================= */}
          {activeSection === "system-maintenance" && (
            <div className="admin-page-system-maintenance">
              <div className="admin-view-header-row">
                <div className="header-title-left">
                  <div className="admin-view-breadcrumb">Hệ thống &gt; Bảo trì &amp; Sao lưu</div>
                  <h1>Bảo trì Hệ thống &amp; Quản lý Sao lưu Dữ liệu</h1>
                  <span className="analytics-kicker">
                    Quản lý snapshot cơ sở dữ liệu PostgreSQL, giải phóng bộ nhớ đệm và dọn dẹp log định kỳ
                  </span>
                </div>
                <div className="header-actions-right">
                  <button
                    type="button"
                    className="btn-header-secondary"
                    onClick={() => setAlertModalOpen(true)}
                  >
                    🔔 Cấu hình kênh cảnh báo sự cố
                  </button>
                </div>
              </div>

              {/* 2-Column Maintenance Grid */}
              <div className="maintenance-layout-grid">
                {/* Left: PostgreSQL Backup & Restore */}
                <div className="maintenance-card">
                  <div className="card-top-header">
                    <div>
                      <h3>Sao lưu &amp; Khôi phục dữ liệu (PostgreSQL Backup &amp; Restore)</h3>
                      <small>Snapshot toàn bộ database, tablespaces và chỉ mục vector pgvector</small>
                    </div>
                  </div>

                  <div className="backup-actions-toolbar">
                    <button
                      type="button"
                      className="btn-create-snapshot"
                      onClick={() => {
                        const newSnap = {
                          id: `bk-${Date.now()}`,
                          filename: `pcstore_manual_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.dump`,
                          createdAt: "Vừa xong",
                          size: "4.2 GB",
                          type: "Thủ công",
                          status: "Thành công",
                        };
                        setBackupSnapshots([newSnap, ...backupSnapshots]);
                        alert("Đã tạo bản sao lưu snapshot cơ sở dữ liệu thành công!");
                      }}
                    >
                      + Tạo bản sao lưu ngay lập tức (Create Snapshot)
                    </button>

                    <label className="toggle-switch-label">
                      <input
                        type="checkbox"
                        checked={backupScheduleEnabled}
                        onChange={(e) => setBackupScheduleEnabled(e.target.checked)}
                      />
                      <span>
                        Lịch tự động sao lưu định kỳ (Hàng ngày lúc 02:00 AM) -{" "}
                        <strong className={backupScheduleEnabled ? "text-success" : "text-muted"}>
                          {backupScheduleEnabled ? "Đang BẬT" : "Đã TẮT"}
                        </strong>
                      </span>
                    </label>
                  </div>

                  <table className="admin-table is-compact">
                    <thead>
                      <tr>
                        <th>Tên bản sao lưu</th>
                        <th>Thời gian tạo</th>
                        <th>Dung lượng</th>
                        <th>Loại</th>
                        <th>Trạng thái</th>
                        <th style={{ textAlign: "right" }}>Hành động</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backupSnapshots.map((snap) => (
                        <tr key={snap.id}>
                          <td><strong>{snap.filename}</strong></td>
                          <td>{snap.createdAt}</td>
                          <td>{snap.size}</td>
                          <td><span className="badge-backup-type">{snap.type}</span></td>
                          <td><span className="badge-backup-success">✓ {snap.status}</span></td>
                          <td style={{ textAlign: "right" }}>
                            <div className="table-actions-cluster">
                              <button
                                type="button"
                                className="btn-table-action"
                                onClick={() => alert(`Đang tải file ${snap.filename}...`)}
                              >
                                📥 Tải về
                              </button>
                              <button
                                type="button"
                                className="btn-table-restore"
                                onClick={() => {
                                  if (confirm(`CẢNH BÁO: Bạn có chắc chắn muốn khôi phục dữ liệu từ bản ${snap.filename}? Toàn bộ dữ liệu hiện tại sẽ được rollback về thời điểm này!`)) {
                                    alert(`Đang tiến hành khôi phục từ snapshot ${snap.filename}...`);
                                  }
                                }}
                              >
                                Khôi phục
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="maintenance-warning-banner">
                    <span className="warn-icon">⚠️</span>
                    <div>
                      <strong>Lưu ý quan trọng:</strong> Quá trình khôi phục (Restore) sẽ tạm thời ngắt kết nối các phiên người dùng và rollback dữ liệu về thời điểm snapshot. Vui lòng chỉ thực hiện vào khung giờ bảo trì.
                    </div>
                  </div>
                </div>

                {/* Right: Tác vụ bảo trì & Dọn dẹp */}
                <div className="maintenance-side-column">
                  {/* Card 1: Cache Flush */}
                  <div className="maintenance-task-card">
                    <h3>Dọn dẹp Bộ nhớ đệm (Cache Flush)</h3>
                    <p className="task-desc">
                      Giải phóng bộ nhớ Redis và Next.js Static Cache nhằm cập nhật giá sản phẩm, tồn kho và danh mục tức thì.
                    </p>
                    <div className="cache-metrics-box">
                      <div className="metric-item">
                        <span>Redis Object Cache:</span>
                        <strong>5.2 GB</strong>
                      </div>
                      <div className="metric-item">
                        <span>Next.js Page Cache:</span>
                        <strong>3.3 GB</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-task-action"
                      onClick={() => alert("Đã giải phóng thành công 8.5 GB bộ nhớ đệm cache.")}
                    >
                      🧹 Xóa toàn bộ Cache (Flush All)
                    </button>
                  </div>

                  {/* Card 2: Log Rotation */}
                  <div className="maintenance-task-card">
                    <h3>Xoay vòng &amp; Nén nhật ký (Log Rotation)</h3>
                    <p className="task-desc">
                      Nén và lưu trữ các file log cũ sang định dạng <code>.tar.gz</code> để giải phóng không gian ổ cứng SSD máy chủ.
                    </p>
                    <div className="cache-metrics-box">
                      <div className="metric-item">
                        <span>Dung lượng log hiện tại:</span>
                        <strong className="text-warning">42 GB</strong>
                      </div>
                      <div className="metric-item">
                        <span>Chính sách lưu giữ:</span>
                        <strong>30 ngày gần nhất</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-task-action"
                      onClick={() => alert("Đã chạy tiến trình Log Rotation: Nén 42 GB thành 3.8 GB.")}
                    >
                      🗜 Chạy xoay vòng &amp; Nén log ngay
                    </button>
                  </div>

                  {/* Card 3: Vacuum Database */}
                  <div className="maintenance-task-card">
                    <h3>Tối ưu hóa Index &amp; Vacuum Database</h3>
                    <p className="task-desc">
                      Thu dọn dead tuples trong PostgreSQL, reindex bảng pgvector tri thức AI và cập nhật thống kê query planner.
                    </p>
                    <button
                      type="button"
                      className="btn-task-action"
                      onClick={() => alert("Đang chạy lệnh VACUUM FULL ANALYZE trên PostgreSQL...")}
                    >
                      ⚡ Chạy VACUUM ANALYZE
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* =========================================================================
          MODAL 1: CẤP PHÁT TÀI KHOẢN & THIẾT LẬP QUYỀN HẠN RBAC (Image 6)
          ========================================================================= */}
      {createUserModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateUserModalOpen(false)}
        >
          <div className="admin-modal-box is-medium-width" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <h2>{editingUserTarget ? "Sửa quyền tài khoản (RBAC)" : "Cấp phát tài khoản & Thiết lập quyền hạn (RBAC)"}</h2>
                <small className="modal-sub-label">Hệ thống phân quyền chi tiết cho nhân viên &amp; người dùng PCSTORE</small>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setCreateUserModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body">
              <div className="modal-form-grid-2">
                <div className="form-group">
                  <label>Họ và tên *</label>
                  <input
                    type="text"
                    placeholder="Nguyễn Văn A"
                    value={newUserData.fullName}
                    onChange={(e) => setNewUserData({ ...newUserData, fullName: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Email định danh *</label>
                  <input
                    type="email"
                    placeholder="staff_new@pcstore.vn"
                    value={newUserData.email}
                    onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Số điện thoại *</label>
                  <input
                    type="text"
                    placeholder="09xxxxxxxx"
                    value={newUserData.phone}
                    onChange={(e) => setNewUserData({ ...newUserData, phone: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Chi nhánh / Phòng ban</label>
                  <select
                    value={newUserData.branch}
                    onChange={(e) => setNewUserData({ ...newUserData, branch: e.target.value })}
                  >
                    <option value="Showroom Hà Nội">Showroom Hà Nội</option>
                    <option value="Showroom TP.HCM">Showroom TP.HCM</option>
                    <option value="Kho tổng miền Bắc">Kho tổng miền Bắc</option>
                    <option value="Phòng Kỹ thuật &amp; Bảo hành">Phòng Kỹ thuật &amp; Bảo hành</option>
                    <option value="Chăm sóc khách hàng">Chăm sóc khách hàng</option>
                  </select>
                </div>
              </div>

              {/* Nhóm vai trò chính */}
              <div className="form-section-title">Nhóm vai trò chính (Primary Role)</div>
              <div className="role-options-cards-grid">
                {[
                  {
                    key: "Admin",
                    title: "Quản trị viên (Admin)",
                    desc: "Toàn quyền quản trị, xem báo cáo tài chính, quản lý cấu hình và phân quyền",
                  },
                  {
                    key: "Manager",
                    title: "Quản lý (Manager)",
                    desc: "Quản lý kho hàng, duyệt đơn, tạo phiếu RMA và theo dõi tiến độ nhân sự",
                  },
                  {
                    key: "Staff",
                    title: "Nhân viên (Staff)",
                    desc: "Xử lý đơn hàng, hỗ trợ chat khách hàng, kiểm tra tương thích PC",
                  },
                  {
                    key: "Customer",
                    title: "Khách hàng (Customer)",
                    desc: "Mua hàng, tự dựng PC, lưu cấu hình và gửi yêu cầu bảo hành",
                  },
                ].map((roleOpt) => (
                  <label
                    key={roleOpt.key}
                    className={`role-select-card ${newUserData.role === roleOpt.key ? "is-selected" : ""}`}
                  >
                    <div className="role-radio-head">
                      <input
                        type="radio"
                        name="primaryRole"
                        checked={newUserData.role === roleOpt.key}
                        onChange={() => setNewUserData({ ...newUserData, role: roleOpt.key })}
                      />
                      <strong>{roleOpt.title}</strong>
                    </div>
                    <p>{roleOpt.desc}</p>
                  </label>
                ))}
              </div>

              {/* Quyền hạn bổ sung */}
              <div className="form-section-title">Quyền hạn bổ sung (Custom Permissions)</div>
              <div className="permissions-checkboxes-list">
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={newUserData.permRevenue}
                    onChange={(e) => setNewUserData({ ...newUserData, permRevenue: e.target.checked })}
                  />
                  <span>Quyền xem doanh thu &amp; Báo cáo tài chính nhạy cảm</span>
                </label>
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={newUserData.permHighOrder}
                    onChange={(e) => setNewUserData({ ...newUserData, permHighOrder: e.target.checked })}
                  />
                  <span>Quyền duyệt / Hủy đơn hàng giá trị cao (&gt; 50.000.000 đ)</span>
                </label>
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={newUserData.permAiVector}
                    onChange={(e) => setNewUserData({ ...newUserData, permAiVector: e.target.checked })}
                  />
                  <span>Quyền điều chỉnh Vector tri thức &amp; System Prompt của AI</span>
                </label>
              </div>

              {/* Bảo mật & Mật khẩu khởi tạo */}
              <div className="form-section-title">Bảo mật &amp; Mật khẩu khởi tạo</div>
              <div className="temp-password-group">
                <label>Mật khẩu tạm thời:</label>
                <div className="input-with-button">
                  <input
                    type="text"
                    value={newUserData.tempPassword}
                    onChange={(e) => setNewUserData({ ...newUserData, tempPassword: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn-generate-pw"
                    onClick={() => {
                      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
                      let randomStr = "";
                      for (let i = 0; i < 10; i++) randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
                      setNewUserData({ ...newUserData, tempPassword: randomStr });
                    }}
                  >
                    Tạo mới
                  </button>
                </div>
              </div>

              <label className="perm-checkbox-item" style={{ marginTop: "10px" }}>
                <input
                  type="checkbox"
                  checked={newUserData.forceChangePass}
                  onChange={(e) => setNewUserData({ ...newUserData, forceChangePass: e.target.checked })}
                />
                <span>Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên (Force Password Change)</span>
              </label>
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-cancel-modal"
                onClick={() => setCreateUserModalOpen(false)}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                className="btn-confirm-save"
                onClick={() => {
                  if (!newUserData.fullName || !newUserData.email) {
                    alert("Vui lòng điền đủ Họ tên và Email định danh!");
                    return;
                  }
                  if (editingUserTarget) {
                    setUsersList((prev) =>
                      prev.map((u) =>
                        u.id === editingUserTarget.id
                          ? {
                              ...u,
                              name: newUserData.fullName,
                              email: newUserData.email,
                              phone: newUserData.phone,
                              role: newUserData.role,
                              roleLabel: newUserData.role,
                            }
                          : u
                      )
                    );
                    alert("Cập nhật phân quyền thành công!");
                  } else {
                    const newUser = {
                      id: `usr-${Date.now()}`,
                      name: newUserData.fullName,
                      email: newUserData.email,
                      phone: newUserData.phone || "09xxxxxxxx",
                      role: newUserData.role,
                      roleLabel: newUserData.role,
                      joinedDate: new Date().toLocaleDateString("vi-VN"),
                      lastLogin: "Chưa đăng nhập",
                      status: "active",
                    };
                    setUsersList([newUser, ...usersList]);
                    alert("Đã cấp phát tài khoản mới thành công!");
                  }
                  setCreateUserModalOpen(false);
                }}
              >
                {editingUserTarget ? "Lưu phân quyền" : "Tạo tài khoản & Phân quyền"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: NHẬT KÝ HOẠT ĐỘNG NGƯỜI DÙNG (Image 2)
          ========================================================================= */}
      {userLogsModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setUserLogsModalOpen(false)}
        >
          <div className="admin-modal-box is-medium-width" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <small className="modal-kicker">PCSTORE Admin · System Logs</small>
                <h2>Nhật ký hoạt động: {selectedLogUser?.email || "staff_b@pcstore.vn"}</h2>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setUserLogsModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body">
              <div className="logs-timeline-sub">
                <strong>Giám sát truy cập &amp; Thao tác</strong>
                <span className="events-count-tag">4 sự kiện</span>
              </div>

              {/* Timeline list */}
              <div className="user-activity-timeline">
                <div className="timeline-item">
                  <div className="timeline-dot"></div>
                  <div className="timeline-content-card">
                    <div className="timeline-timestamp">10:45:12 - 06/11/2026</div>
                    <div className="timeline-event-box">
                      <span className="log-ip-tag">IP: 14.161.x.x</span>
                      <div className="log-event-desc">Đăng nhập thành công</div>
                    </div>
                  </div>
                </div>

                <div className="timeline-item">
                  <div className="timeline-dot"></div>
                  <div className="timeline-content-card">
                    <div className="timeline-timestamp">10:48:30 - 06/11/2026</div>
                    <div className="timeline-event-box">
                      <span className="log-module-tag">Module: Đơn hàng</span>
                      <div className="log-event-desc">Duyệt đơn hàng #ORD-101</div>
                    </div>
                  </div>
                </div>

                <div className="timeline-item">
                  <div className="timeline-dot"></div>
                  <div className="timeline-content-card">
                    <div className="timeline-timestamp">11:05:00 - 06/11/2026</div>
                    <div className="timeline-event-box">
                      <span className="log-module-tag">Module: Kho hàng</span>
                      <div className="log-event-desc">Cập nhật tồn kho SKU-VGA-4070</div>
                    </div>
                  </div>
                </div>

                <div className="timeline-item is-warning-event">
                  <div className="timeline-dot is-warning"></div>
                  <div className="timeline-content-card">
                    <div className="timeline-timestamp">11:15:22 - 06/11/2026</div>
                    <div className="timeline-event-box is-warning-border">
                      <span className="log-warning-tag">Cảnh báo</span>
                      <div className="log-event-desc font-bold">
                        3 lần thử truy cập trang Phân quyền bị từ chối (403 Forbidden)
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="admin-modal-footer is-column-footer">
              <button
                type="button"
                className="btn-download-full-logs"
                onClick={() => alert("Đang tải toàn bộ file audit log của người dùng (.txt)...")}
              >
                Tải toàn bộ log file (.txt)
              </button>
              <small className="logs-footer-disclaimer">Dữ liệu minh họa giả lập · IP đã được che.</small>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: ĐẶT LẠI MẬT KHẨU TÀI KHOẢN (Image 3)
          ========================================================================= */}
      {resetPassModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setResetPassModalOpen(false)}
        >
          <div className="admin-modal-box is-small-width" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <small className="modal-kicker">PCSTORE Admin · Thao tác nhanh</small>
                <h2>Đặt lại mật khẩu cho tài khoản: {selectedResetUser?.email || "staff_b@pcstore.vn"}</h2>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setResetPassModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body">
              <div className="form-section-title">Phương thức đặt lại</div>
              <div className="reset-options-list">
                <label className={`reset-option-card ${resetPassMethod === "email" ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="resetMethod"
                    checked={resetPassMethod === "email"}
                    onChange={() => setResetPassMethod("email")}
                  />
                  <span>Gửi liên kết khôi phục mật khẩu qua Email người dùng</span>
                </label>

                <label className={`reset-option-card ${resetPassMethod === "random" ? "is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="resetMethod"
                    checked={resetPassMethod === "random"}
                    onChange={() => setResetPassMethod("random")}
                  />
                  <span>Tạo mật khẩu ngẫu nhiên mới và sao chép thủ công</span>
                </label>
              </div>

              {resetPassMethod === "random" && (
                <div className="new-password-field-group">
                  <label>Mật khẩu mới tự sinh</label>
                  <div className="input-with-button">
                    <input
                      type="text"
                      readOnly
                      value={generatedPass}
                    />
                    <button
                      type="button"
                      className="btn-copy-pass"
                      onClick={() => {
                        navigator.clipboard?.writeText(generatedPass);
                        alert(`Đã sao chép mật khẩu: ${generatedPass}`);
                      }}
                    >
                      Sao chép
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-confirm-fullwidth"
                onClick={() => {
                  alert(
                    resetPassMethod === "email"
                      ? `Đã gửi liên kết khôi phục mật khẩu đến email ${selectedResetUser?.email || "staff_b@pcstore.vn"}`
                      : `Đã đặt lại mật khẩu thành công: ${generatedPass}`
                  );
                  setResetPassModalOpen(false);
                }}
              >
                Xác nhận đặt lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: CẤU HÌNH KÊNH CẢNH BÁO SỰ CỐ TỰ ĐỘNG (ALERTS) (Image 5)
          ========================================================================= */}
      {alertModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setAlertModalOpen(false)}
        >
          <div className="admin-modal-box is-medium-width" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <small className="modal-kicker">PCSTORE Admin · Cấu hình cảnh báo</small>
                <h2>Cấu hình Kênh Cảnh báo Sự cố Tự động (Alerts)</h2>
                <small className="modal-sub-label">
                  Thông báo ngay lập tức khi phát hiện quá tải CPU, cạn bộ nhớ, lỗi kết nối DB hoặc mã lỗi 5xx.
                </small>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setAlertModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body">
              {/* Section 1: Kênh nhận thông báo */}
              <div className="form-section-title">Kênh nhận thông báo cảnh báo</div>
              <div className="alert-channels-list">
                <div className="channel-box">
                  <label className="channel-checkbox-label">
                    <input
                      type="checkbox"
                      checked={alertChannels.telegram}
                      onChange={(e) => setAlertChannels({ ...alertChannels, telegram: e.target.checked })}
                    />
                    <strong>Telegram Bot (Khuyến nghị)</strong>
                  </label>
                  {alertChannels.telegram && (
                    <input
                      type="text"
                      className="channel-input"
                      placeholder="Chat ID / Bot Token (@pcstore_ops_bot / -1001928374)"
                      value={alertChannels.telegramBot}
                      onChange={(e) => setAlertChannels({ ...alertChannels, telegramBot: e.target.value })}
                    />
                  )}
                </div>

                <div className="channel-box">
                  <label className="channel-checkbox-label">
                    <input
                      type="checkbox"
                      checked={alertChannels.email}
                      onChange={(e) => setAlertChannels({ ...alertChannels, email: e.target.checked })}
                    />
                    <strong>Email khẩn cấp (Emergency Email)</strong>
                  </label>
                  {alertChannels.email && (
                    <input
                      type="text"
                      className="channel-input"
                      placeholder="devops-alerts@pcstore.vn, cto@pcstore.vn"
                      value={alertChannels.emailList}
                      onChange={(e) => setAlertChannels({ ...alertChannels, emailList: e.target.value })}
                    />
                  )}
                </div>

                <div className="channel-box">
                  <label className="channel-checkbox-label">
                    <input
                      type="checkbox"
                      checked={alertChannels.discord}
                      onChange={(e) => setAlertChannels({ ...alertChannels, discord: e.target.checked })}
                    />
                    <strong>Discord Webhook</strong>
                  </label>
                  {alertChannels.discord && (
                    <input
                      type="text"
                      className="channel-input"
                      placeholder="https://discord.com/api/webhooks/..."
                      value={alertChannels.discordWebhook}
                      onChange={(e) => setAlertChannels({ ...alertChannels, discordWebhook: e.target.value })}
                    />
                  )}
                </div>
              </div>

              {/* Section 2: Ngưỡng kích hoạt cảnh báo */}
              <div className="form-section-title">Ngưỡng kích hoạt cảnh báo (Trigger Thresholds)</div>
              <div className="alert-triggers-list">
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={alertTriggers.cpuRam}
                    onChange={(e) => setAlertTriggers({ ...alertTriggers, cpuRam: e.target.checked })}
                  />
                  <span>CPU hoặc RAM vượt ngưỡng <strong>85%</strong> liên tục trong 5 phút</span>
                </label>
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={alertTriggers.api5xx}
                    onChange={(e) => setAlertTriggers({ ...alertTriggers, api5xx: e.target.checked })}
                  />
                  <span>Tỷ lệ lỗi API (5xx) vượt quá <strong>5%</strong> tổng số request</span>
                </label>
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={alertTriggers.diskLow}
                    onChange={(e) => setAlertTriggers({ ...alertTriggers, diskLow: e.target.checked })}
                  />
                  <span>Dung lượng ổ đĩa SSD khả dụng còn dưới <strong>15%</strong></span>
                </label>
                <label className="perm-checkbox-item">
                  <input
                    type="checkbox"
                    checked={alertTriggers.dbPool}
                    onChange={(e) => setAlertTriggers({ ...alertTriggers, dbPool: e.target.checked })}
                  />
                  <span>Database Connection Pool chạm mức <strong>90%</strong> giới hạn tối đa</span>
                </label>
              </div>

              {/* Section 3: Tần suất gửi lại */}
              <div className="form-section-title">Tần suất gửi cảnh báo lại (Cooldown)</div>
              <select
                className="cooldown-select"
                value={alertCooldown}
                onChange={(e) => setAlertCooldown(e.target.value)}
              >
                <option value="5m">5 phút</option>
                <option value="15m">15 phút (tránh spam thông báo liên tục)</option>
                <option value="30m">30 phút</option>
                <option value="1h">1 giờ</option>
              </select>
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-cancel-modal"
                onClick={() => setAlertModalOpen(false)}
              >
                Đóng
              </button>
              <button
                type="button"
                className="btn-test-alert"
                onClick={() => alert("🔔 Đã gửi cảnh báo thử nghiệm (Test Alert) đến Telegram & Email thành công!")}
              >
                🔔 Gửi cảnh báo thử nghiệm (Test Alert)
              </button>
              <button
                type="button"
                className="btn-confirm-save"
                onClick={() => {
                  alert("Đã lưu cấu hình kênh cảnh báo sự cố tự động.");
                  setAlertModalOpen(false);
                }}
              >
                Lưu cấu hình cảnh báo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
