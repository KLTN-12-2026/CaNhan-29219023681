// Labels are also the keys in the catalog's human-readable specification list.
const socket = { label: "Socket", key: "socket", suggestions: ["LGA1700", "LGA1851", "AM4", "AM5"] };
const ram = { label: "Chuẩn RAM", key: "ramType", suggestions: ["DDR4", "DDR5", "DDR4 / DDR5"] };
const power = label => ({ label, key: "wattage", numeric: true });
const field = (label, hint) => ({ label, hint });
const storage = field("Dung lượng", "1 TB");
const pc = [
  field("CPU", "Intel Core i5-14400F"), field("Mainboard", "B760M"), field("VGA", "RTX 4060 8 GB"),
  field("RAM", "32 GB DDR5"), field("SSD", "1 TB NVMe"), field("Nguồn", "650 W"),
  field("Case", "Mid tower"), field("Tản nhiệt", "Tản khí"),
];

const forms = {
  CPU: [socket,field("Số nhân","14"),field("Số luồng","20"),field("Xung cơ bản","3,5 GHz"),field("Xung tối đa","5,3 GHz"),field("Bộ nhớ đệm","24 MB"),field("Đồ họa tích hợp","Intel UHD 770"),power("TDP (W)")],
  Mainboard: [socket,field("Chipset","B760"),ram,field("Số khe RAM","4"),field("RAM tối đa","128 GB"),field("Form Factor","Micro-ATX"),field("Khe M.2","2"),field("Kết nối mạng","LAN 2.5G, Wi-Fi 6")],
  RAM: [ram,storage,field("Số thanh","2 × 16 GB"),field("Bus","5600 MHz"),field("Độ trễ","CL36"),field("Điện áp","1,25 V")],
  VGA: [field("GPU","RTX 4060"),field("VRAM","8 GB GDDR6"),field("Bus bộ nhớ","128 bit"),field("Chiều dài","270 mm"),field("Cổng xuất hình","HDMI, DisplayPort"),power("TDP (W)")],
  SSD: [storage,field("Chuẩn kết nối","NVMe PCIe 4.0"),field("Kích thước","M.2 2280"),field("Tốc độ đọc","7000 MB/s"),field("Tốc độ ghi","6000 MB/s"),field("Độ bền","600 TBW")],
  HDD: [storage,field("Giao tiếp","SATA III"),field("Kích thước","3,5 inch"),field("Tốc độ vòng quay","7200 RPM"),field("Bộ nhớ đệm","256 MB")],
  PSU: [power("Công suất (W)"),field("Chứng nhận","80 Plus Gold"),field("Chuẩn nguồn","ATX 3.1"),field("Kiểu cáp","Full modular"),field("Đầu cấp GPU","12V-2x6")],
  Case: [field("Kiểu vỏ","Mid tower"),field("Mainboard hỗ trợ","ATX, Micro-ATX"),field("Chiều dài VGA tối đa","350 mm"),field("Chiều cao tản tối đa","165 mm"),field("Vị trí quạt","3 × 120 mm phía trước")],
  Cooling: [field("Loại tản","Tản khí / AIO"),field("Socket hỗ trợ","AM5, LGA1700"),field("Kích thước quạt","120 mm"),field("Chiều cao","155 mm"),field("TDP hỗ trợ","180 W")],
  Monitor: [field("Kích thước","27 inch"),field("Tấm nền","IPS"),field("Độ phân giải","2560 × 1440"),field("Tần số quét","180 Hz"),field("Thời gian phản hồi","1 ms"),field("Cổng kết nối","HDMI, DisplayPort")],
  PC: pc,
  "Mini PC": [field("CPU","Ryzen 7"),field("RAM","16 GB"),field("SSD","512 GB"),field("GPU","Radeon 780M"),field("Cổng kết nối","USB4, HDMI")],
  "Chuột": [field("Kết nối","USB / Bluetooth"),field("Độ phân giải","26000 DPI"),field("Trọng lượng","60 g"),field("Cảm biến","Quang học")],
  "Bàn phím": [field("Bố cục","75%"),field("Số phím","84 phím"),field("Kết nối","USB-C"),field("Switch","Linear"),field("Đèn","RGB")],
  Laptop: [field("CPU","Core Ultra 7"),field("GPU","Intel Arc"),field("RAM","16 GB"),field("Ổ lưu trữ","512 GB SSD"),field("Màn hình","14 inch IPS"),field("Pin","60 Wh"),field("Trọng lượng","1,4 kg")],
  "Gaming Gear": [field("Loại thiết bị","Chuột / bàn phím / tai nghe"),field("Kết nối","USB / Bluetooth"),field("Tính năng","Ví dụ: hot-swap")],
  "Linh kiện PC": [field("Loại linh kiện","Card mở rộng"),field("Giao tiếp","PCIe"),field("Tương thích","Chuẩn thiết bị hỗ trợ")],
};
const types = { "Card màn hình":"VGA", "Nguồn":"PSU", "Tản nhiệt CPU":"Cooling", "Màn hình":"Monitor", "Vỏ Case":"Case", "PC Gaming":"PC", "PC văn phòng":"PC", "PC Đồ họa - Workstation":"PC" };

export function specForm(category) {
  const type = types[category] || category || "Linh kiện PC";
  return { type, fields: forms[type] || forms["Linh kiện PC"] };
}

export function readSpecForm(fields, product = {}) {
  const values = {};
  const extra = [];
  for (const spec of product.specs || []) {
    const colon = spec.indexOf(":");
    const key = spec.slice(0, colon).trim().toLowerCase();
    const field = colon < 0 ? null : fields.find(f => f.label.toLowerCase() === key);
    if (field && !(field.label in values)) values[field.label] = spec.slice(colon + 1).trim();
    else extra.push(spec);
  }
  for (const field of fields) {
    if (field.key && product[field.key] != null && product[field.key] !== "") values[field.label] = String(product[field.key]);
  }
  return { values, extra };
}

export function writeSpecForm(fields, values, extra) {
  const result = { socket: null, ramType: "", wattage: 0, specs: [] };
  for (const field of fields) {
    const value = (values[field.label] || "").trim();
    if (!value) continue;
    if (field.key) result[field.key] = field.numeric ? Number(value) : value;
    result.specs.push(`${field.label}: ${value}`);
  }
  result.specs.push(...extra.map(s => s.trim()).filter(Boolean));
  return result;
}
