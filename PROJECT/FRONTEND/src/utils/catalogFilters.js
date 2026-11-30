export function searchText(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

export function catalogMatches(product, terms) {
  const text = searchText([product.name, product.sku, product.brand, product.category, product.type].join(" "));
  return terms.every(term => text.includes(term));
}

// One product can support multiple sockets, memory standards or board sizes.
const unique = (values) => [...new Set(values.filter(Boolean))];
const socket = (text) => unique(text.toUpperCase().match(/\b(?:LGA\s*\d{3,4}|AM[45])\b/g)?.map(v => v.replace(/\s/g, "")) || []);
const memory = (text) => unique(text.toUpperCase().match(/\bDDR[345]\b/g) || []);
const boards = (text) => unique((text.match(/\b(?:micro[- ]?atx|m[- ]?atx|mini[- ]?itx|e[- ]?atx|atx)\b/gi) || []).map(v => {
  const key = v.toUpperCase().replace(/[- ]/g, "");
  return ({ MICROATX: "Micro-ATX", MATX: "Micro-ATX", MINIITX: "Mini-ITX", EATX: "E-ATX" })[key] || "ATX";
}));

const first = (pattern, suffix = "") => text => {
  const match = text.match(pattern);
  return match ? match[1].toUpperCase() + suffix : "";
};
const capacity = (text) => {
  const match = text.match(/\b(\d+(?:\.\d+)?)\s*(TB|GB)\b/i);
  return match ? Number(match[1]) + " " + match[2].toUpperCase() : "";
};
const cpuFamily = first(/\b(Core Ultra [579]|i[3579]|Ryzen [3579])\b/i);
const graphics = first(/\b((?:RTX|GTX|RX)\s*\d{3,4}(?:\s*(?:Ti SUPER|Ti|SUPER|XTX|XT|GRE))?)\b/i);
const ramCapacity = first(/\b(?:RAM\s+)?(\d+)\s*GB\s+DDR[345]/i, " GB");
const refresh = first(/\b(\d{2,3})\s*Hz\b/i, " Hz");

const definitions = {
  CPU: {"Socket": socket, "Dòng CPU": cpuFamily, "Số nhân": first(/\b(\d+)\s*(?:C\b|nhân)/i, " nhân"), "TDP": first(/TDP\s*(\d+)\s*W/i, " W")},
  Mainboard: {"Socket": socket, "Chipset": first(/\bchipset\s+([A-Z]\d{3}[A-Z]?)/i), "Loại RAM": memory, "Kích thước bo mạch": boards},
  RAM: {"Dung lượng bộ RAM": capacity, "Loại RAM": memory, "Tốc độ RAM": first(/\b(\d{4,5})\s*(?:MHz|MT\/s)/i, " MHz"), "Độ trễ CAS": first(/\b(CL\d+)\b/i)},
  VGA: {"Chip đồ họa": graphics, "Dung lượng VRAM": capacity, "Loại VRAM": first(/\b(GDDR\dX?)\b/i)},
  SSD: {"Dung lượng": capacity, "Chuẩn giao tiếp": text => {
    const gen = text.match(/(?:PCIe\s*(?:Gen)?\s*|\bGen\s*)([345])/i);
    return gen ? "PCIe Gen " + gen[1] : text.match(/\b(SATA|NVMe)\b/i)?.[0].toUpperCase();
  }, "Tốc độ đọc": first(/đọc\s*(\d+)\s*MB\/s/i, " MB/s")},
  HDD: {"Dung lượng": capacity, "Tốc độ quay": first(/\b(\d+)\s*RPM/i, " RPM"), "Giao tiếp": first(/\b(SATA\s+III|SAS)\b/i)},
  PSU: {"Công suất nguồn": first(/\b(\d{3,4})\s*W\b/i, " W"), "Chứng nhận hiệu suất": first(/80\s*(?:\+|Plus)\s*(Bronze|Silver|Gold|Platinum|Titanium)/i), "Chuẩn ATX": first(/\b(ATX\s*\d\.\d)\b/i), "Loại dây": first(/\b((?:Full|Semi|Non)[- ]Modular)\b/i)},
  Case: {"Cỡ thùng máy": first(/\b((?:mid|mini|full)[- ]tower)\b/i), "Bo mạch hỗ trợ": boards, "Chiều dài VGA tối đa": first(/(?:max VGA|VGA max)\s*(\d+)\s*mm/i, " mm")},
  Cooling: {"Kiểu tản nhiệt": text => /AIO|tản nhiệt nước/i.test(text) ? "Tản nước AIO" : /\bair\b|tản nhiệt khí/i.test(text) ? "Tản khí" : "", "Socket hỗ trợ": socket, "TDP hỗ trợ": first(/(?:max )?TDP\s*(\d+)\s*W/i, " W")},
  "Màn hình": {"Kích thước": first(/\b(\d+(?:\.\d+)?)\s*(?:inch|")/i, " inch"), "Tần số quét": refresh, "Độ phân giải": first(/\b(QHD|FHD|UHD|4K)\b/i)},
  "Gaming Gear": {"Loại thiết bị": text => text.match(/Bàn phím|Chuột|Tai nghe/i)?.[0], "Kết nối": text => /wireless|lightspeed|không dây/i.test(text) ? "Không dây" : /có dây|wired/i.test(text) ? "Có dây" : ""},
  Laptop: {"Dòng CPU": cpuFamily, "Chip đồ họa": graphics, "Dung lượng RAM": ramCapacity, "Tần số quét": refresh},
  PC: {"Dòng CPU": cpuFamily, "Chip đồ họa": graphics, "Dung lượng RAM": text => ramCapacity(text) || first(/RAM\s*(\d+)\s*GB/i, " GB")(text)},
};

export function productFacets(product) {
  const text = [...(product.specs || []), product.name, product.socket, product.ramType].filter(Boolean).join(" | ");
  return Object.fromEntries(Object.entries(definitions[product.type] || {}).map(([label, extract]) => {
    const values = extract(text);
    return [label, Array.isArray(values) ? values : values ? [values] : []];
  }));
}
