import { products } from "@catalog/products.js";
import { readStorage, writeStorage } from "../../utils/format.js";

const KEY = "pcstore-ops-v1";

export const ROLES = [
  { id: "staff", label: "Nhân viên" },
  { id: "manager", label: "Quản lý" },
  { id: "super", label: "Super Admin" },
];

export function canAccess(role, section) {
  const map = {
    dashboard: ["staff", "manager", "super"],
    inventory: ["staff", "manager", "super"],
    orders: ["staff", "manager", "super"],
    support: ["staff", "manager", "super"],
    products: ["manager", "super"],
    ai: ["manager", "super"],
    reports: ["manager", "super"],
    users: ["super"],
    system: ["super"],
  };
  return (map[section] || []).includes(role);
}

function seed() {
  return {
    products: products.map((product) => ({
      ...product,
      listPrice: product.oldPrice,
      salePrice: product.price,
      warrantyMonths: 36,
      lowStockAt: 5,
      status: product.inStock === 0 ? "hidden" : product.inStock < 5 ? "low" : "active",
      specsText: (product.specs || []).join("\n"),
    })),
    orders: [
      {
        id: "ORD-2026-101",
        customerName: "Nguyen Van A",
        phone: "098xxxxxxx",
        email: "user@example.com",
        address: "Số 123 Đường XYZ, Phường 5, Quận 1, TP.HCM",
        note: "Giao trong giờ hành chính, gọi trước 15p",
        createdAt: "2026-11-06T10:30:00",
        total: 28500000,
        shippingFee: 0,
        payment: "VietQR",
        paid: true,
        status: "Chờ duyệt",
        carrier: "Giao Hàng Nhanh (GHN) / Hỏa tốc",
        trackingCode: "VN-GHN-889922",
        shipState: "waiting",
        channel: "Online",
        items: [
          { sku: "SKU-INTEL-14700K", name: "CPU Core i7", qty: 1, stock: 15, location: "Kệ A-02", state: "ok" },
          { sku: "SKU-VGA-4070TI", name: "VGA RTX 4070 Ti", qty: 1, stock: 3, location: "Kệ C-05", state: "ok" },
          { sku: "SKU-PSU-750W", name: "Nguồn 750W Gold", qty: 1, stock: 0, location: "Hàng đang về", state: "out" },
        ],
        history: [
          { time: "10:30", text: "Khách tạo đơn" },
          { time: "10:32", text: "Hệ thống ghi nhận thanh toán" },
          { time: "10:45", text: "NV Kho kiểm tồn kho" },
        ],
      },
      {
        id: "ORD-2026-102",
        customerName: "Le Thi C",
        phone: "091xxxxxxx",
        email: "le.c@example.com",
        address: "Quận 7, TP.HCM",
        note: "",
        createdAt: "2026-11-06T11:15:00",
        total: 15200000,
        shippingFee: 45000,
        payment: "COD",
        paid: false,
        status: "Chờ duyệt",
        carrier: "GHN Express",
        trackingCode: "",
        shipState: "waiting",
        channel: "Online",
        items: [
          { sku: "RAM-KGS-32D5", name: "RAM DDR5 32GB", qty: 2, stock: 0, location: "Hết hàng", state: "out" },
        ],
        history: [{ time: "11:15", text: "Khách tạo đơn COD" }],
      },
      {
        id: "ORD-2026-098",
        customerName: "Tran Van D",
        phone: "090xxxxxxx",
        email: "tran.d@example.com",
        address: "Thủ Đức, TP.HCM",
        note: "",
        createdAt: "2026-11-06T09:00:00",
        total: 42000000,
        shippingFee: 0,
        payment: "VNPAY",
        paid: true,
        status: "Đang đóng gói",
        carrier: "Giao Hàng Nhanh (GHN) / Hỏa tốc",
        trackingCode: "VN123456",
        shipState: "packing",
        channel: "Online",
        items: [
          { sku: "PC-NOVA-G54060", name: "Bộ PC Gaming G5", qty: 1, stock: 4, location: "Kệ B-01", state: "ok" },
        ],
        history: [
          { time: "09:00", text: "Thanh toán VNPAY thành công" },
          { time: "09:40", text: "Kho bắt đầu đóng gói" },
        ],
      },
    ],
    tickets: [
      {
        id: "TK-2026-108",
        name: "Nguyen Van A",
        topic: "Khách hàng thân thiết",
        preview: "Nhờ tư vấn RAM DDR5...",
        tag: "Tư vấn kỹ thuật",
        status: "Đang xử lý",
        age: "2m ago",
        unread: 1,
        orderId: "ORD-2026-101",
        messages: [
          { from: "customer", at: "09:40", text: "Chào shop, mình mua Main B760M của shop tuần trước thì lắp được thanh RAM 6000MHz này không?" },
          { from: "staff", at: "09:42", text: "Chào anh A, em kiểm tra thấy Mainboard của anh hỗ trợ tới 7200MHz (OC), nên lắp hoàn toàn tương thích ạ." },
        ],
      },
      {
        id: "TK-2026-107",
        name: "Tran Thi B",
        topic: "Khiếu nại",
        preview: "VGA nhận về bị móp hộp...",
        tag: "Khiếu nại / Đổi trả",
        status: "Đang xử lý",
        age: "10m ago",
        unread: 0,
        orderId: "ORD-2026-092",
        messages: [{ from: "customer", at: "09:10", text: "VGA nhận về bị móp hộp, card không lên hình." }],
      },
      {
        id: "TK-2026-106",
        name: "Le C",
        topic: "Đơn hàng",
        preview: "Đơn của mình giao tới đâu rồi?",
        tag: "Hỏi tiến độ đơn",
        status: "Đang xử lý",
        age: "25m ago",
        unread: 0,
        orderId: "ORD-2026-098",
        messages: [{ from: "customer", at: "08:50", text: "Đơn của mình giao tới đâu rồi ạ?" }],
      },
    ],
    rmas: [
      {
        id: "RMA-2026-088",
        orderId: "ORD-2026-092",
        customer: "Tran Thi B",
        boughtAt: "01/11/2026",
        product: "Card đồ họa VGA RTX Series",
        serial: "SN8892110",
        warranty: "Còn hạn bảo hành 36 tháng",
        reason: "Sản phẩm lỗi không lên hình, trầy xước góc quạt tản nhiệt khi bóc seal",
        status: "PENDING REVIEW",
        verdict: "",
        solution: "",
        note: "",
      },
    ],
    users: [
      { id: "u1", name: "Nguyen Van A", email: "user_a@example.com", phone: "098xxxxxxx", role: "Customer", joined: "10/01/2026", lastLogin: "1 giờ trước", status: "active", branch: "Khách hàng" },
      { id: "u2", name: "Tran Thi B", email: "staff_b@pcstore.vn", phone: "091xxxxxxx", role: "Staff", joined: "15/03/2026", lastLogin: "10 phút trước", status: "active", branch: "Kỹ thuật", perms: ["orders"] },
      { id: "u3", name: "Le Van C", email: "spamer@example.com", phone: "090xxxxxxx", role: "Customer", joined: "02/05/2026", lastLogin: "3 ngày trước", status: "blocked", branch: "Khách hàng" },
    ],
    userLogs: {
      u2: [
        { time: "10:45:12", date: "06/11/2026", ip: "14.161.x.x", text: "Đăng nhập thành công", level: "info" },
        { time: "10:48:30", date: "06/11/2026", ip: "", module: "Đơn hàng", text: "Duyệt đơn hàng #ORD-101", level: "info" },
        { time: "11:05:00", date: "06/11/2026", ip: "", module: "Kho hàng", text: "Cập nhật tồn kho SKU-VGA-4070", level: "info" },
        { time: "11:15:22", date: "06/11/2026", ip: "", text: "3 lần thử truy cập trang Phân quyền bị từ chối (403 Forbidden)", level: "warn" },
      ],
    },
    prompt: "Bạn là trợ lý tư vấn cấu hình PC chuyên nghiệp của PCSTORE. Luôn ưu tiên độ tương thích socket, công suất nguồn PSU và ngân sách khách hàng...",
    temperature: 0.3,
    maxTokens: 2048,
    topP: 0.9,
    model: "GPT-4o",
    rules: [
      { id: "socket", name: "Socket Match", detail: "CPU.socket == Mainboard.socket", enabled: true },
      { id: "ram", name: "RAM Type Match", detail: "RAM.type in Mainboard.ram_support", enabled: true },
      { id: "psu", name: "PSU Wattage Safety", detail: "PSU.wattage >= Total_TDP * 1.25", enabled: true },
    ],
    vectors: 12450,
    synced: true,
    alerts: {
      telegram: true,
      telegramUrl: "",
      email: true,
      emailTo: "admin-alert@pcstore.vn",
      discord: false,
      discordUrl: "",
      cpu: 85,
      errorRate: 5,
      disk: 15,
      db: 90,
    },
    backups: [
      { name: "backup_full_20261105.dump", at: "02:00 05/11/2026", size: "2.4 GB", type: "Full Auto", status: "Hoàn tất" },
      { name: "backup_manual_pre_release.dump", at: "18:30 04/11/2026", size: "2.3 GB", type: "Manual", status: "Hoàn tất" },
    ],
    systemLogs: [
      { time: "10:45:12 06/11", level: "INFO", service: "Backend API", ip: "14.161.x.x", message: "POST /api/v1/orders/create · 201 Created" },
      { time: "10:48:02 06/11", level: "WARN", service: "pgvector DB", ip: "Localhost", message: "Slow Query: Vector similarity search > 450ms" },
      { time: "11:02:15 06/11", level: "ERROR", service: "Payment Gateway", ip: "118.69.x.x", message: "VietQR Webhook timeout after 3 retries" },
      { time: "11:15:49 06/11", level: "AUDIT", service: "Auth Service", ip: "27.72.x.x", message: "Admin superadmin modified RBAC permissions for User #88" },
    ],
    notes: {
      "TK-2026-108": "Khách hỏi nâng cấp RAM, đã hướng dẫn bật XMP trong BIOS...",
    },
  };
}

export function loadOps() {
  const saved = readStorage(KEY, null);
  if (!saved?.orders || !saved?.products) return seed();
  return { ...seed(), ...saved, products: saved.products?.length ? saved.products : seed().products };
}

export function saveOps(value) {
  writeStorage(KEY, value);
}
