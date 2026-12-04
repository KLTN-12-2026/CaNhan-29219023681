import demoProducts from "./catalog.json" with { type: "json" };

export const products = import.meta.env?.VITE_API_BASE_URL ? [] : demoProducts;

export const categories = [
  { name: "Laptop", slug: "Laptop", icon: "▱", detail: "Máy tính xách tay" },
  { name: "Mini PC", slug: "Mini PC", icon: "▣", detail: "Máy tính nhỏ gọn" },
  { name: "Chuột", slug: "Chuột", icon: "◉", detail: "Chuột máy tính" },
  { name: "Bàn phím", slug: "Bàn phím", icon: "⌨", detail: "Bàn phím máy tính" },
  {
    "name": "PC Gaming",
    "slug": "PC Gaming",
    "icon": "▣",
    "detail": "Máy tính chơi game"
  },
  {
    "name": "PC Đồ họa - Workstation",
    "slug": "PC Đồ họa - Workstation",
    "icon": "❖",
    "detail": "Render 3D, dựng phim"
  },
  {
    "name": "CPU",
    "slug": "CPU",
    "icon": "◉",
    "detail": "Intel, AMD chính hãng"
  },
  {
    "name": "Mainboard",
    "slug": "Mainboard",
    "icon": "▦",
    "detail": "Bo mạch chủ"
  },
  {
    "name": "RAM",
    "slug": "RAM",
    "icon": "▤",
    "detail": "DDR4 / DDR5 RGB"
  },
  {
    "name": "Card màn hình",
    "slug": "Card màn hình",
    "icon": "▣",
    "detail": "VGA RTX / Radeon"
  },
  {
    "name": "SSD",
    "slug": "SSD",
    "icon": "▭",
    "detail": "Ổ cứng NVMe Gen4"
  },
  {
    "name": "Nguồn",
    "slug": "Nguồn",
    "icon": "⚡",
    "detail": "PSU 80 Plus Bronze/Gold"
  },
  {
    "name": "Case",
    "slug": "Case",
    "icon": "▢",
    "detail": "Vỏ case bể cá, Airflow"
  },
  {
    "name": "Tản nhiệt CPU",
    "slug": "Tản nhiệt CPU",
    "icon": "❄",
    "detail": "Tản khí & AIO 240/360"
  },
  {
    "name": "Màn hình",
    "slug": "Màn hình",
    "icon": "▧",
    "detail": "Gaming & đồ họa"
  },
  {
    "name": "Gaming Gear",
    "slug": "Gaming Gear",
    "icon": "⌨",
    "detail": "Chuột, phím, tai nghe"
  }
];

export const buildParts = [
  {
    "type": "CPU",
    "label": "Bộ vi xử lý",
    "icon": "◉"
  },
  {
    "type": "Mainboard",
    "label": "Bo mạch chủ",
    "icon": "▥"
  },
  {
    "type": "RAM",
    "label": "Bộ nhớ RAM",
    "icon": "▤"
  },
  {
    "type": "VGA",
    "label": "Card màn hình",
    "icon": "▧"
  },
  {
    "type": "SSD",
    "label": "Ổ cứng SSD",
    "icon": "▱"
  },
  {
    "type": "PSU",
    "label": "Nguồn máy tính",
    "icon": "⚡"
  },
  {
    "type": "Case",
    "label": "Vỏ máy tính",
    "icon": "▢"
  },
  {
    "type": "Cooling",
    "label": "Tản nhiệt CPU",
    "icon": "❄"
  },
  {
    "type": "Monitor",
    "label": "Màn hình",
    "icon": "🖥"
  }
];
