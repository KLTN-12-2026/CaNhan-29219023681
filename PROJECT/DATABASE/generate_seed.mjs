import fs from "fs";

const esc = (v) => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

const lines = [
  "-- ==========================================================================",
  "-- PCSTORE: Full Realistic Hardware Catalog Seed (300 Components in VNĐ)",
  "-- Idempotent: uses ON CONFLICT (model_name) DO NOTHING.",
  "-- Relies on BEFORE INSERT triggers (auto_sync_hardware_triggers.sql) to",
  "-- atomically create products + product_specifications and link product_id.",
  "-- ==========================================================================",
  "BEGIN;",
  "",
];

// 1. 50 RAMs (DDR4 & DDR5, 16GB / 32GB / 64GB)
const ramSpecs = [
  // [brand, series, ram_type, total_gb, sticks, speed, cl, timings, volt, profile, rgb, color, year, price_vnd]
  ["Corsair", "Vengeance LPX", "DDR4", 16, 2, 3200, 16, "16-20-20-38", 1.35, "XMP 2.0", false, "Black", 2022, 1050000],
  ["Corsair", "Vengeance LPX", "DDR4", 32, 2, 3200, 16, "16-20-20-38", 1.35, "XMP 2.0", false, "Black", 2022, 1890000],
  ["Corsair", "Vengeance LPX", "DDR4", 32, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", false, "Black", 2022, 2090000],
  ["Corsair", "Vengeance RGB Pro SL", "DDR4", 16, 2, 3200, 16, "16-20-20-38", 1.35, "XMP 2.0", true, "Black", 2022, 1290000],
  ["Corsair", "Vengeance RGB Pro SL", "DDR4", 32, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", true, "White", 2022, 2390000],
  ["Corsair", "Vengeance", "DDR5", 32, 2, 5200, 40, "40-40-40-77", 1.25, "XMP 3.0", false, "Black", 2023, 2590000],
  ["Corsair", "Vengeance", "DDR5", 32, 2, 5600, 36, "36-36-36-76", 1.25, "XMP 3.0", false, "Black", 2023, 2790000],
  ["Corsair", "Vengeance", "DDR5", 32, 2, 6000, 36, "36-44-44-96", 1.35, "EXPO / XMP 3.0", false, "Gray", 2024, 2990000],
  ["Corsair", "Vengeance RGB", "DDR5", 32, 2, 6000, 30, "30-36-36-76", 1.40, "EXPO / XMP 3.0", true, "Black", 2024, 3390000],
  ["Corsair", "Vengeance RGB", "DDR5", 32, 2, 6400, 32, "32-40-40-84", 1.40, "XMP 3.0", true, "White", 2024, 3590000],
  ["Corsair", "Vengeance RGB", "DDR5", 64, 2, 6000, 30, "30-36-36-76", 1.40, "EXPO / XMP 3.0", true, "Black", 2024, 6290000],
  ["Corsair", "Dominator Titanium RGB", "DDR5", 32, 2, 6000, 30, "30-36-36-76", 1.40, "EXPO / XMP 3.0", true, "White", 2024, 4690000],
  ["Corsair", "Dominator Titanium RGB", "DDR5", 64, 2, 6400, 32, "32-40-40-84", 1.40, "XMP 3.0", true, "Black", 2024, 7990000],
  ["G.Skill", "Ripjaws V", "DDR4", 16, 2, 3200, 16, "16-18-18-38", 1.35, "XMP 2.0", false, "Black", 2021, 990000],
  ["G.Skill", "Ripjaws V", "DDR4", 32, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", false, "Black", 2022, 1850000],
  ["G.Skill", "Trident Z RGB", "DDR4", 16, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", true, "Black", 2022, 1390000],
  ["G.Skill", "Trident Z Neo RGB", "DDR4", 32, 2, 3600, 16, "16-19-19-39", 1.35, "XMP 2.0", true, "Silver", 2022, 2590000],
  ["G.Skill", "Ripjaws S5", "DDR5", 32, 2, 5600, 36, "36-36-36-89", 1.25, "XMP 3.0", false, "Black", 2023, 2690000],
  ["G.Skill", "Ripjaws S5", "DDR5", 32, 2, 6000, 30, "30-40-40-96", 1.35, "XMP 3.0", false, "White", 2024, 3090000],
  ["G.Skill", "Flare X5", "DDR5", 32, 2, 6000, 30, "30-38-38-96", 1.35, "AMD EXPO", false, "Black", 2024, 3050000],
  ["G.Skill", "Trident Z5 RGB", "DDR5", 32, 2, 6000, 36, "36-36-36-96", 1.35, "XMP 3.0", true, "Black", 2023, 3290000],
  ["G.Skill", "Trident Z5 RGB", "DDR5", 32, 2, 6400, 32, "32-39-39-102", 1.40, "XMP 3.0", true, "Silver", 2024, 3690000],
  ["G.Skill", "Trident Z5 Neo RGB", "DDR5", 32, 2, 6000, 30, "30-38-38-96", 1.35, "AMD EXPO", true, "Black", 2024, 3490000],
  ["G.Skill", "Trident Z5 Neo RGB", "DDR5", 64, 2, 6000, 30, "30-40-40-96", 1.40, "AMD EXPO", true, "White", 2024, 6490000],
  ["G.Skill", "Trident Z5 Royal", "DDR5", 32, 2, 6400, 32, "32-39-39-102", 1.40, "XMP 3.0", true, "Gold", 2024, 4890000],
  ["Kingston", "FURY Beast", "DDR4", 16, 1, 3200, 16, "16-18-18-38", 1.35, "XMP 2.0", false, "Black", 2022, 890000],
  ["Kingston", "FURY Beast", "DDR4", 16, 2, 3200, 16, "16-18-18-38", 1.35, "XMP 2.0", false, "Black", 2022, 1020000],
  ["Kingston", "FURY Beast RGB", "DDR4", 16, 2, 3200, 16, "16-18-18-38", 1.35, "XMP 2.0", true, "Black", 2022, 1190000],
  ["Kingston", "FURY Beast", "DDR4", 32, 2, 3200, 16, "16-18-18-38", 1.35, "XMP 2.0", false, "Black", 2022, 1790000],
  ["Kingston", "FURY Renegade RGB", "DDR4", 32, 2, 3600, 16, "16-20-20-39", 1.35, "XMP 2.0", true, "Black", 2023, 2490000],
  ["Kingston", "FURY Beast", "DDR5", 16, 1, 5200, 40, "40-40-40-80", 1.25, "XMP 3.0", false, "Black", 2023, 1290000],
  ["Kingston", "FURY Beast", "DDR5", 16, 1, 5600, 36, "36-38-38-80", 1.25, "EXPO / XMP 3.0", false, "Black", 2023, 1390000],
  ["Kingston", "FURY Beast", "DDR5", 32, 2, 5600, 36, "36-38-38-80", 1.25, "EXPO / XMP 3.0", false, "Black", 2023, 2690000],
  ["Kingston", "FURY Beast RGB", "DDR5", 32, 2, 5600, 36, "36-38-38-80", 1.25, "EXPO / XMP 3.0", true, "Black", 2023, 2890000],
  ["Kingston", "FURY Beast RGB", "DDR5", 32, 2, 6000, 30, "30-36-36-80", 1.40, "EXPO / XMP 3.0", true, "White", 2024, 3290000],
  ["Kingston", "FURY Beast", "DDR5", 64, 2, 5600, 36, "36-38-38-80", 1.25, "EXPO / XMP 3.0", false, "Black", 2024, 5490000],
  ["Kingston", "FURY Renegade RGB", "DDR5", 32, 2, 6400, 32, "32-39-39-80", 1.40, "XMP 3.0", true, "Silver", 2024, 3650000],
  ["Kingston", "FURY Renegade RGB", "DDR5", 64, 2, 6000, 32, "32-38-38-80", 1.35, "XMP 3.0", true, "Black", 2024, 6390000],
  ["TeamGroup", "T-Force Vulcan Z", "DDR4", 16, 2, 3200, 16, "16-20-20-40", 1.35, "XMP 2.0", false, "Gray", 2022, 950000],
  ["TeamGroup", "T-Force Vulcan Z", "DDR4", 32, 2, 3200, 16, "16-20-20-40", 1.35, "XMP 2.0", false, "Red", 2022, 1690000],
  ["TeamGroup", "T-Force Delta RGB", "DDR4", 16, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", true, "White", 2022, 1250000],
  ["TeamGroup", "T-Force Delta RGB", "DDR4", 32, 2, 3600, 18, "18-22-22-42", 1.35, "XMP 2.0", true, "Black", 2022, 2150000],
  ["TeamGroup", "T-Force Vulcan", "DDR5", 32, 2, 5600, 36, "36-36-36-76", 1.25, "XMP 3.0", false, "Black", 2023, 2490000],
  ["TeamGroup", "T-Force Vulcan Alpha", "DDR5", 32, 2, 6000, 38, "38-38-38-78", 1.25, "AMD EXPO", false, "Black", 2023, 2650000],
  ["TeamGroup", "T-Force Delta RGB", "DDR5", 32, 2, 6000, 30, "30-36-36-76", 1.35, "EXPO / XMP 3.0", true, "White", 2024, 3190000],
  ["TeamGroup", "T-Force Delta RGB", "DDR5", 32, 2, 6400, 32, "32-39-39-84", 1.35, "XMP 3.0", true, "Black", 2024, 3390000],
  ["TeamGroup", "T-Create Expert", "DDR5", 32, 2, 6000, 30, "30-36-36-76", 1.35, "EXPO / XMP 3.0", false, "Black", 2024, 2990000],
  ["TeamGroup", "T-Create Expert", "DDR5", 64, 2, 6000, 34, "34-44-44-96", 1.35, "EXPO / XMP 3.0", false, "White", 2024, 5790000],
  ["ADATA XPG", "Lancer Blade RGB", "DDR5", 32, 2, 6000, 30, "30-40-40-76", 1.35, "EXPO / XMP 3.0", true, "Black", 2024, 3090000],
  ["ADATA XPG", "Lancer RGB", "DDR5", 64, 2, 6000, 30, "30-40-40-76", 1.35, "EXPO / XMP 3.0", true, "White", 2024, 5990000],
];

lines.push("-- 1. RAMs (50 items)");
for (const r of ramSpecs) {
  const [brand, series, type, total, sticks, speed, cl, timings, volt, prof, rgb, color, year, price] = r;
  const perStick = total / sticks;
  const model = `${brand} ${series} ${total}GB (${sticks}x${perStick}GB) ${type} ${speed}MHz CL${cl} ${color}`;
  lines.push(
    `INSERT INTO rams (model_name, brand, series, ram_type, form_factor, total_capacity_gb, stick_count, capacity_per_stick_gb, speed_mhz, cas_latency, timings, voltage, overclock_profile, ecc_support, has_heatsink, has_rgb, color, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(series)}, ${esc(type)}, 'DIMM', ${total}, ${sticks}, ${perStick}, ${speed}, ${cl}, ${esc(timings)}, ${volt}, ${esc(prof)}, FALSE, TRUE, ${esc(rgb)}, ${esc(color)}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 2. 50 GPUs (NVIDIA RTX 30/40/50 + AMD RX 6000/7000)
const gpuSpecs = [
  // [model, chipset_brand, partner, chipset, arch, cores, base, boost, vram, vram_type, bus, pcie, outputs, tdp, psu, conn, len, slots, cool, year, price_vnd]
  ["ASUS Dual GeForce RTX 3060 OC V2 12GB", "NVIDIA", "ASUS", "RTX 3060", "Ampere", 3584, 1320, 1867, 12, "GDDR6", 192, "PCIe 4.0 x16", "1x HDMI 2.1, 3x DP 1.4a", 170, 550, "1x 8-pin", 200, 2.0, "Dual Fan", 2022, 7490000],
  ["MSI GeForce RTX 3060 Ventus 2X 12G OC", "NVIDIA", "MSI", "RTX 3060", "Ampere", 3584, 1320, 1807, 12, "GDDR6", 192, "PCIe 4.0 x16", "1x HDMI 2.1, 3x DP 1.4a", 170, 550, "1x 8-pin", 235, 2.0, "Dual Fan", 2022, 7290000],
  ["Gigabyte GeForce RTX 3060 Windforce OC 12G", "NVIDIA", "Gigabyte", "RTX 3060", "Ampere", 3584, 1320, 1792, 12, "GDDR6", 192, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 1.4a", 170, 550, "1x 8-pin", 198, 2.0, "Dual Fan", 2022, 7390000],
  ["ASUS Dual GeForce RTX 4060 OC 8GB", "NVIDIA", "ASUS", "RTX 4060", "Ada Lovelace", 3072, 1830, 2535, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 115, 550, "1x 8-pin", 227, 2.5, "Dual Fan", 2023, 8290000],
  ["ASUS Dual GeForce RTX 4060 White OC 8GB", "NVIDIA", "ASUS", "RTX 4060", "Ada Lovelace", 3072, 1830, 2535, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 115, 550, "1x 8-pin", 227, 2.5, "Dual Fan", 2023, 8590000],
  ["MSI GeForce RTX 4060 Ventus 2X Black 8G OC", "NVIDIA", "MSI", "RTX 4060", "Ada Lovelace", 3072, 1830, 2505, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 115, 550, "1x 8-pin", 199, 2.0, "Dual Fan", 2023, 7990000],
  ["MSI GeForce RTX 4060 Gaming X 8G", "NVIDIA", "MSI", "RTX 4060", "Ada Lovelace", 3072, 1830, 2610, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 115, 550, "1x 8-pin", 247, 2.0, "Dual Fan", 2023, 8890000],
  ["Gigabyte GeForce RTX 4060 Windforce OC 8G", "NVIDIA", "Gigabyte", "RTX 4060", "Ada Lovelace", 3072, 1830, 2475, 8, "GDDR6", 128, "PCIe 4.0 x8", "2x HDMI 2.1a, 2x DP 1.4a", 115, 550, "1x 8-pin", 192, 2.0, "Dual Fan", 2023, 8090000],
  ["Gigabyte GeForce RTX 4060 AERO OC 8G White", "NVIDIA", "Gigabyte", "RTX 4060", "Ada Lovelace", 3072, 1830, 2550, 8, "GDDR6", 128, "PCIe 4.0 x8", "2x HDMI 2.1a, 2x DP 1.4a", 115, 550, "1x 8-pin", 281, 2.0, "Triple Fan", 2023, 9190000],
  ["ZOTAC Gaming GeForce RTX 4060 Twin Edge 8GB", "NVIDIA", "ZOTAC", "RTX 4060", "Ada Lovelace", 3072, 1830, 2460, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 115, 550, "1x 8-pin", 221, 2.0, "Dual Fan", 2023, 7890000],
  ["ASUS Dual GeForce RTX 4060 Ti OC 8GB", "NVIDIA", "ASUS", "RTX 4060 Ti", "Ada Lovelace", 4352, 2310, 2595, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 160, 650, "1x 8-pin", 227, 2.5, "Dual Fan", 2023, 10890000],
  ["MSI GeForce RTX 4060 Ti Ventus 2X Black 8G OC", "NVIDIA", "MSI", "RTX 4060 Ti", "Ada Lovelace", 4352, 2310, 2580, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 160, 650, "1x 8-pin", 199, 2.0, "Dual Fan", 2023, 10490000],
  ["MSI GeForce RTX 4060 Ti Gaming X Slim 16G", "NVIDIA", "MSI", "RTX 4060 Ti", "Ada Lovelace", 4352, 2310, 2685, 16, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 165, 650, "1x 8-pin", 307, 2.2, "Triple Fan", 2023, 13490000],
  ["Gigabyte GeForce RTX 4060 Ti EAGLE OC 8G", "NVIDIA", "Gigabyte", "RTX 4060 Ti", "Ada Lovelace", 4352, 2310, 2550, 8, "GDDR6", 128, "PCIe 4.0 x8", "2x HDMI 2.1a, 2x DP 1.4a", 160, 650, "1x 8-pin", 272, 2.0, "Triple Fan", 2023, 11190000],
  ["ASUS ProArt GeForce RTX 4060 Ti OC 16GB", "NVIDIA", "ASUS", "RTX 4060 Ti", "Ada Lovelace", 4352, 2310, 2685, 16, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1a, 3x DP 1.4a", 165, 650, "1x 8-pin", 300, 2.5, "Triple Fan", 2023, 13990000],
  ["ASUS Dual GeForce RTX 4070 SUPER OC 12GB", "NVIDIA", "ASUS", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2550, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 220, 650, "1x 16-pin 12VHPWR", 267, 2.5, "Dual Fan", 2024, 17490000],
  ["ASUS TUF Gaming GeForce RTX 4070 SUPER OC 12GB", "NVIDIA", "ASUS", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2595, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 220, 750, "1x 16-pin 12VHPWR", 301, 3.1, "Triple Fan", 2024, 18990000],
  ["MSI GeForce RTX 4070 SUPER Ventus 2X OC 12G", "NVIDIA", "MSI", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2520, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 220, 650, "1x 16-pin 12VHPWR", 242, 2.2, "Dual Fan", 2024, 16990000],
  ["MSI GeForce RTX 4070 SUPER Gaming X Slim 12G", "NVIDIA", "MSI", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2655, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 245, 650, "1x 16-pin 12VHPWR", 307, 2.3, "Triple Fan", 2024, 18490000],
  ["Gigabyte GeForce RTX 4070 SUPER Windforce OC 12G", "NVIDIA", "Gigabyte", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2505, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 220, 700, "1x 16-pin 12VHPWR", 261, 2.5, "Triple Fan", 2024, 17290000],
  ["Gigabyte GeForce RTX 4070 SUPER AERO OC 12G White", "NVIDIA", "Gigabyte", "RTX 4070 SUPER", "Ada Lovelace", 7168, 1980, 2565, 12, "GDDR6X", 192, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 220, 700, "1x 16-pin 12VHPWR", 300, 2.8, "Triple Fan", 2024, 18790000],
  ["ASUS TUF Gaming GeForce RTX 4070 Ti SUPER OC 16GB", "NVIDIA", "ASUS", "RTX 4070 Ti SUPER", "Ada Lovelace", 8448, 2340, 2670, 16, "GDDR6X", 256, "PCIe 4.0 x16", "2x HDMI 2.1a, 3x DP 1.4a", 285, 750, "1x 16-pin 12VHPWR", 305, 3.2, "Triple Fan", 2024, 24990000],
  ["MSI GeForce RTX 4070 Ti SUPER Ventus 3X OC 16G", "NVIDIA", "MSI", "RTX 4070 Ti SUPER", "Ada Lovelace", 8448, 2340, 2640, 16, "GDDR6X", 256, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 285, 750, "1x 16-pin 12VHPWR", 308, 2.5, "Triple Fan", 2024, 23490000],
  ["MSI GeForce RTX 4070 Ti SUPER Gaming X Slim 16G", "NVIDIA", "MSI", "RTX 4070 Ti SUPER", "Ada Lovelace", 8448, 2340, 2685, 16, "GDDR6X", 256, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 285, 750, "1x 16-pin 12VHPWR", 307, 2.5, "Triple Fan", 2024, 24490000],
  ["Gigabyte GeForce RTX 4070 Ti SUPER Gaming OC 16G", "NVIDIA", "Gigabyte", "RTX 4070 Ti SUPER", "Ada Lovelace", 8448, 2340, 2655, 16, "GDDR6X", 256, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 285, 750, "1x 16-pin 12VHPWR", 300, 2.9, "Triple Fan", 2024, 23990000],
  ["ASUS ROG Strix GeForce RTX 4080 SUPER OC 16GB", "NVIDIA", "ASUS", "RTX 4080 SUPER", "Ada Lovelace", 10240, 2295, 2670, 16, "GDDR6X", 256, "PCIe 4.0 x16", "2x HDMI 2.1a, 3x DP 1.4a", 320, 850, "1x 16-pin 12VHPWR", 358, 3.5, "Triple Fan", 2024, 34990000],
  ["MSI GeForce RTX 4080 SUPER Suprim X 16G", "NVIDIA", "MSI", "RTX 4080 SUPER", "Ada Lovelace", 10240, 2295, 2655, 16, "GDDR6X", 256, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 320, 850, "1x 16-pin 12VHPWR", 336, 3.5, "Triple Fan", 2024, 33490000],
  ["Gigabyte GeForce RTX 4080 SUPER Windforce V2 16G", "NVIDIA", "Gigabyte", "RTX 4080 SUPER", "Ada Lovelace", 10240, 2295, 2550, 16, "GDDR6X", 256, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 320, 850, "1x 16-pin 12VHPWR", 330, 3.0, "Triple Fan", 2024, 29990000],
  ["ASUS TUF Gaming GeForce RTX 4090 OC 24GB", "NVIDIA", "ASUS", "RTX 4090", "Ada Lovelace", 16384, 2235, 2595, 24, "GDDR6X", 384, "PCIe 4.0 x16", "2x HDMI 2.1a, 3x DP 1.4a", 450, 1000, "1x 16-pin 12VHPWR", 348, 3.6, "Triple Fan", 2023, 52990000],
  ["MSI GeForce RTX 4090 Gaming X Trio 24G", "NVIDIA", "MSI", "RTX 4090", "Ada Lovelace", 16384, 2235, 2610, 24, "GDDR6X", 384, "PCIe 4.0 x16", "1x HDMI 2.1a, 3x DP 1.4a", 450, 1000, "1x 16-pin 12VHPWR", 337, 3.7, "Triple Fan", 2023, 51990000],
  ["ASUS Prime GeForce RTX 5070 OC 12GB", "NVIDIA", "ASUS", "RTX 5070", "Blackwell", 6144, 2160, 2587, 12, "GDDR7", 192, "PCIe 5.0 x16", "1x HDMI 2.1b, 3x DP 2.1b", 250, 750, "1x 16-pin 12V-2x6", 304, 2.5, "Triple Fan", 2025, 19990000],
  ["MSI GeForce RTX 5070 Ventus 3X OC 12G", "NVIDIA", "MSI", "RTX 5070", "Blackwell", 6144, 2160, 2557, 12, "GDDR7", 192, "PCIe 5.0 x16", "1x HDMI 2.1b, 3x DP 2.1b", 250, 750, "1x 16-pin 12V-2x6", 306, 2.5, "Triple Fan", 2025, 19490000],
  ["Gigabyte GeForce RTX 5070 Ti Gaming OC 16G", "NVIDIA", "Gigabyte", "RTX 5070 Ti", "Blackwell", 8960, 2300, 2588, 16, "GDDR7", 256, "PCIe 5.0 x16", "1x HDMI 2.1b, 3x DP 2.1b", 300, 750, "1x 16-pin 12V-2x6", 340, 3.0, "Triple Fan", 2025, 26990000],
  ["ASUS TUF Gaming GeForce RTX 5070 Ti OC 16GB", "NVIDIA", "ASUS", "RTX 5070 Ti", "Blackwell", 8960, 2300, 2610, 16, "GDDR7", 256, "PCIe 5.0 x16", "2x HDMI 2.1b, 3x DP 2.1b", 300, 850, "1x 16-pin 12V-2x6", 329, 3.1, "Triple Fan", 2025, 28490000],
  ["MSI GeForce RTX 5080 Vanguard SOC 16G", "NVIDIA", "MSI", "RTX 5080", "Blackwell", 10752, 2300, 2730, 16, "GDDR7", 256, "PCIe 5.0 x16", "1x HDMI 2.1b, 3x DP 2.1b", 360, 850, "1x 16-pin 12V-2x6", 357, 3.3, "Triple Fan", 2025, 36990000],
  ["ASUS ROG Astral GeForce RTX 5080 OC 16GB", "NVIDIA", "ASUS", "RTX 5080", "Blackwell", 10752, 2300, 2790, 16, "GDDR7", 256, "PCIe 5.0 x16", "2x HDMI 2.1b, 3x DP 2.1b", 360, 850, "1x 16-pin 12V-2x6", 358, 3.8, "Quad Fan", 2025, 41990000],
  ["Gigabyte AORUS Master GeForce RTX 5090 32G", "NVIDIA", "Gigabyte", "RTX 5090", "Blackwell", 21760, 2010, 2655, 32, "GDDR7", 512, "PCIe 5.0 x16", "1x HDMI 2.1b, 3x DP 2.1b", 575, 1000, "1x 16-pin 12V-2x6", 360, 3.8, "Triple Fan", 2025, 74990000],
  ["ASUS ROG Astral GeForce RTX 5090 OC 32GB", "NVIDIA", "ASUS", "RTX 5090", "Blackwell", 21760, 2010, 2610, 32, "GDDR7", 512, "PCIe 5.0 x16", "2x HDMI 2.1b, 3x DP 2.1b", 575, 1200, "1x 16-pin 12V-2x6", 358, 3.8, "Quad Fan", 2025, 79990000],
  ["ASUS Dual Radeon RX 6600 V2 8GB", "AMD", "ASUS", "RX 6600", "RDNA 2", 1792, 1626, 2491, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1, 3x DP 1.4", 132, 500, "1x 8-pin", 243, 2.0, "Dual Fan", 2022, 5190000],
  ["Sapphire PULSE Radeon RX 6600 8GB", "AMD", "Sapphire", "RX 6600", "RDNA 2", 1792, 1626, 2491, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1, 3x DP 1.4", 132, 500, "1x 8-pin", 193, 2.0, "Dual Fan", 2022, 4990000],
  ["Sapphire PULSE Radeon RX 7600 8GB", "AMD", "Sapphire", "RX 7600", "RDNA 3", 2048, 1720, 2755, 8, "GDDR6", 128, "PCIe 4.0 x8", "1x HDMI 2.1, 3x DP 1.4", 165, 550, "1x 8-pin", 240, 2.0, "Dual Fan", 2023, 6890000],
  ["Gigabyte Radeon RX 7600 Gaming OC 8G", "AMD", "Gigabyte", "RX 7600", "RDNA 3", 2048, 1720, 2755, 8, "GDDR6", 128, "PCIe 4.0 x8", "2x HDMI 2.1, 2x DP 1.4", 165, 550, "1x 8-pin", 282, 2.5, "Triple Fan", 2023, 7290000],
  ["Sapphire PULSE Radeon RX 7700 XT 12GB", "AMD", "Sapphire", "RX 7700 XT", "RDNA 3", 3456, 1700, 2544, 12, "GDDR6", 192, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 2.1", 245, 700, "2x 8-pin", 280, 2.5, "Dual Fan", 2023, 11490000],
  ["Gigabyte Radeon RX 7700 XT Gaming OC 12G", "AMD", "Gigabyte", "RX 7700 XT", "RDNA 3", 3456, 1700, 2599, 12, "GDDR6", 192, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 2.1", 245, 700, "2x 8-pin", 302, 2.8, "Triple Fan", 2023, 11990000],
  ["Sapphire NITRO+ Radeon RX 7800 XT 16GB", "AMD", "Sapphire", "RX 7800 XT", "RDNA 3", 3840, 1800, 2565, 16, "GDDR6", 256, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 2.1", 263, 750, "2x 8-pin", 320, 3.0, "Triple Fan", 2023, 14490000],
  ["ASUS TUF Gaming Radeon RX 7800 XT OC 16GB", "AMD", "ASUS", "RX 7800 XT", "RDNA 3", 3840, 1800, 2565, 16, "GDDR6", 256, "PCIe 4.0 x16", "1x HDMI 2.1, 3x DP 2.1", 263, 750, "2x 8-pin", 320, 3.0, "Triple Fan", 2023, 14990000],
  ["PowerColor Hellhound Radeon RX 7800 XT 16GB", "AMD", "PowerColor", "RX 7800 XT", "RDNA 3", 3840, 1800, 2520, 16, "GDDR6", 256, "PCIe 4.0 x16", "1x HDMI 2.1, 3x DP 2.1", 263, 750, "2x 8-pin", 322, 2.5, "Triple Fan", 2023, 13990000],
  ["Sapphire PULSE Radeon RX 7900 GRE 16GB", "AMD", "Sapphire", "RX 7900 GRE", "RDNA 3", 5120, 1880, 2293, 16, "GDDR6", 256, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 2.1", 260, 750, "2x 8-pin", 320, 2.7, "Triple Fan", 2024, 15990000],
  ["Sapphire NITRO+ Radeon RX 7900 XTX Vapor-X 24GB", "AMD", "Sapphire", "RX 7900 XTX", "RDNA 3", 6144, 2300, 2680, 24, "GDDR6", 384, "PCIe 4.0 x16", "2x HDMI 2.1, 2x DP 2.1", 355, 850, "3x 8-pin", 320, 3.5, "Triple Fan", 2023, 27990000],
  ["ASUS TUF Gaming Radeon RX 7900 XTX OC 24GB", "AMD", "ASUS", "RX 7900 XTX", "RDNA 3", 6144, 2300, 2615, 24, "GDDR6", 384, "PCIe 4.0 x16", "1x HDMI 2.1, 3x DP 2.1", 355, 850, "3x 8-pin", 353, 3.6, "Triple Fan", 2023, 28990000],
];

lines.push("", "-- 2. GPUs (50 items)");
for (const g of gpuSpecs) {
  const [model, cbrand, partner, chipset, arch, cores, base, boost, vram, vtype, bus, pcie, out, tdp, psu, conn, len, sw, cool, year, price] = g;
  lines.push(
    `INSERT INTO gpus (model_name, chipset_brand, board_partner, chipset, architecture, cores_count, base_clock_mhz, boost_clock_mhz, vram_gb, vram_type, memory_bus_bit, pcie_interface, display_outputs, tdp_watts, recommended_psu_watts, power_connectors, length_mm, slot_width, cooling_type, release_year, price_vnd) VALUES (${esc(model)}, ${esc(cbrand)}, ${esc(partner)}, ${esc(chipset)}, ${esc(arch)}, ${cores}, ${base}, ${boost}, ${vram}, ${esc(vtype)}, ${bus}, ${esc(pcie)}, ${esc(out)}, ${tdp}, ${psu}, ${esc(conn)}, ${len}, ${sw}, ${esc(cool)}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 3. 40 SSDs + 10 HDDs = 50 Storage Drives
const ssdSpecs = [
  // [brand, series, cap_gb, ff, iface, proto, nand, dram, read, write, tbw, hs, year, price_vnd]
  ["Samsung", "980 PRO", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.3c", "V-NAND TLC", true, 6900, 5000, 300, false, 2022, 1690000],
  ["Samsung", "980 PRO", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.3c", "V-NAND TLC", true, 7000, 5000, 600, false, 2022, 2490000],
  ["Samsung", "980 PRO", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.3c", "V-NAND TLC", true, 7000, 5100, 1200, false, 2022, 4390000],
  ["Samsung", "990 EVO", 1000, "M.2 2280", "PCIe 4.0 x4 / 5.0 x2", "NVMe 2.0", "V-NAND TLC", false, 5000, 4200, 600, false, 2024, 2190000],
  ["Samsung", "990 EVO Plus", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", false, 7150, 6300, 600, false, 2024, 2390000],
  ["Samsung", "990 EVO Plus", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", false, 7250, 6300, 1200, false, 2024, 4190000],
  ["Samsung", "990 PRO", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", true, 7450, 6900, 600, false, 2023, 2790000],
  ["Samsung", "990 PRO Heatsink", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", true, 7450, 6900, 600, true, 2023, 3090000],
  ["Samsung", "990 PRO", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", true, 7450, 6900, 1200, false, 2023, 4790000],
  ["Samsung", "990 PRO", 4000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "V-NAND TLC", true, 7450, 6900, 2400, false, 2024, 8890000],
  ["WD Black", "SN770", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 5000, 4000, 300, false, 2022, 1290000],
  ["WD Black", "SN770", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 5150, 4900, 600, false, 2022, 1990000],
  ["WD Black", "SN770", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 5150, 4850, 1200, false, 2022, 3590000],
  ["WD Black", "SN850X", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 6300, 600, false, 2023, 2590000],
  ["WD Black", "SN850X Heatsink", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 6300, 600, true, 2023, 2890000],
  ["WD Black", "SN850X", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 6600, 1200, false, 2023, 4490000],
  ["WD Black", "SN850X", 4000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 6600, 2400, false, 2023, 8290000],
  ["WD Blue", "SN580", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 4000, 3600, 300, false, 2023, 1090000],
  ["WD Blue", "SN580", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 4150, 4150, 600, false, 2023, 1690000],
  ["WD Blue", "SN580", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", false, 4150, 4150, 900, false, 2023, 3190000],
  ["Kingston", "NV2", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D NAND", false, 3500, 2100, 160, false, 2022, 950000],
  ["Kingston", "NV2", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D NAND", false, 3500, 2100, 320, false, 2022, 1490000],
  ["Kingston", "NV3", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "3D NAND", false, 5000, 3000, 160, false, 2024, 1050000],
  ["Kingston", "NV3", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "3D NAND", false, 6000, 4000, 320, false, 2024, 1590000],
  ["Kingston", "NV3", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "3D NAND", false, 6000, 5000, 640, false, 2024, 2990000],
  ["Kingston", "KC3000", 512, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7000, 3900, 400, false, 2022, 1490000],
  ["Kingston", "KC3000", 1024, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7000, 6000, 800, false, 2022, 2350000],
  ["Kingston", "KC3000", 2048, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7000, 7000, 1600, false, 2022, 4190000],
  ["Kingston", "FURY Renegade", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 6000, 1000, false, 2023, 2550000],
  ["Kingston", "FURY Renegade", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D TLC", true, 7300, 7000, 2000, false, 2023, 4490000],
  ["Crucial", "P3 Plus", 500, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D QLC", false, 4700, 1900, 110, false, 2022, 1020000],
  ["Crucial", "P3 Plus", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D QLC", false, 5000, 3600, 220, false, 2022, 1650000],
  ["Crucial", "P3 Plus", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 1.4", "3D QLC", false, 5000, 4200, 440, false, 2022, 3190000],
  ["Crucial", "T500", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "232-Layer TLC", true, 7300, 6800, 600, false, 2024, 2490000],
  ["Crucial", "T500", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "232-Layer TLC", true, 7400, 7000, 1200, false, 2024, 4390000],
  ["Crucial", "T700 Gen5", 1000, "M.2 2280", "PCIe 5.0 x4", "NVMe 2.0", "232-Layer TLC", true, 11700, 9500, 600, true, 2024, 4690000],
  ["Crucial", "T700 Gen5", 2000, "M.2 2280", "PCIe 5.0 x4", "NVMe 2.0", "232-Layer TLC", true, 12400, 11800, 1200, true, 2024, 7990000],
  ["Crucial", "T705 Gen5", 2000, "M.2 2280", "PCIe 5.0 x4", "NVMe 2.0", "232-Layer TLC", true, 14500, 12700, 1200, true, 2024, 8990000],
  ["Lexar", "NM790", 1000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "3D TLC", false, 7400, 6500, 1000, false, 2023, 1990000],
  ["Lexar", "NM790", 2000, "M.2 2280", "PCIe 4.0 x4", "NVMe 2.0", "3D TLC", false, 7400, 6500, 1500, false, 2023, 3590000],
];

lines.push("", "-- 3A. SSDs (40 items)");
for (const s of ssdSpecs) {
  const [brand, series, cap, ff, iface, proto, nand, dram, r, w, tbw, hs, year, price] = s;
  const capLabel = cap >= 1000 ? `${Math.round(cap / 1000)}TB` : `${cap}GB`;
  const model = `SSD ${brand} ${series} ${capLabel} NVMe ${iface.includes("5.0") ? "PCIe Gen5" : "PCIe Gen4"}`;
  lines.push(
    `INSERT INTO ssds (model_name, brand, series, capacity_gb, form_factor, interface, protocol, nand_type, has_dram, read_speed_mbps, write_speed_mbps, tbw, has_heatsink, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(series)}, ${cap}, ${esc(ff)}, ${esc(iface)}, ${esc(proto)}, ${esc(nand)}, ${esc(dram)}, ${r}, ${w}, ${tbw}, ${esc(hs)}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

const hddSpecs = [
  ["Seagate", "BarraCuda", 1, "3.5 inch", "SATA III", 7200, 64, "CMR", 210, "Desktop", 55, 2022, 1190000],
  ["Seagate", "BarraCuda", 2, "3.5 inch", "SATA III", 7200, 256, "SMR", 220, "Desktop", 55, 2022, 1590000],
  ["Seagate", "BarraCuda", 4, "3.5 inch", "SATA III", 5400, 256, "SMR", 190, "Desktop", 55, 2022, 2390000],
  ["Seagate", "IronWolf", 4, "3.5 inch", "SATA III", 5400, 256, "CMR", 202, "NAS", 180, 2023, 3090000],
  ["Seagate", "IronWolf", 8, "3.5 inch", "SATA III", 7200, 256, "CMR", 210, "NAS", 180, 2023, 5490000],
  ["WD", "Blue", 1, "3.5 inch", "SATA III", 7200, 64, "CMR", 150, "Desktop", 55, 2022, 1150000],
  ["WD", "Blue", 2, "3.5 inch", "SATA III", 7200, 256, "SMR", 215, "Desktop", 55, 2022, 1550000],
  ["WD", "Blue", 4, "3.5 inch", "SATA III", 5400, 256, "CMR", 175, "Desktop", 55, 2023, 2450000],
  ["WD", "Red Plus", 4, "3.5 inch", "SATA III", 5400, 256, "CMR", 180, "NAS", 180, 2023, 3190000],
  ["WD", "Black", 4, "3.5 inch", "SATA III", 7200, 256, "CMR", 250, "Performance", 180, 2023, 4290000],
];

lines.push("", "-- 3B. HDDs (10 items -> Total 50 Storage Drives)");
for (const h of hddSpecs) {
  const [brand, series, tb, ff, iface, rpm, cache, rec, rate, use, wl, year, price] = h;
  const model = `HDD ${brand} ${series} ${tb}TB ${rpm}RPM 3.5" SATA III`;
  lines.push(
    `INSERT INTO hdds (model_name, brand, series, capacity_tb, form_factor, interface, rpm, cache_mb, recording_tech, max_transfer_rate_mbps, use_case, workload_rate_tb_per_year, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(series)}, ${tb}, ${esc(ff)}, ${esc(iface)}, ${rpm}, ${cache}, ${esc(rec)}, ${rate}, ${esc(use)}, ${wl}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 4. 50 PSUs (550W to 1200W, 80+ Bronze/Gold/Platinum, ATX 3.0/3.1)
const psuSpecs = [
  // [brand, series, watt, eff, mod, ff, atx, vhpwr, pcie8, eps, sata, fan, len, war, year, price_vnd]
  ["Corsair", "CX550", 550, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 5, 120, 125, 5, 2023, 1290000],
  ["Corsair", "CX650", 650, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 6, 120, 125, 5, 2023, 1490000],
  ["Corsair", "CX750", 750, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 3, 2, 6, 120, 125, 5, 2023, 1790000],
  ["Corsair", "RM650", 650, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", false, 3, 2, 6, 120, 140, 7, 2023, 2290000],
  ["Corsair", "RM750e", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 7, 120, 140, 7, 2023, 2690000],
  ["Corsair", "RM850e", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 7, 120, 140, 7, 2023, 3190000],
  ["Corsair", "RM850x Shift", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 12, 140, 160, 10, 2024, 3990000],
  ["Corsair", "RM1000e", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 7, 120, 140, 7, 2023, 4190000],
  ["Corsair", "RM1000x", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.1", true, 4, 2, 10, 140, 160, 10, 2024, 4990000],
  ["Corsair", "HX1000i", 1000, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 140, 200, 10, 2023, 5990000],
  ["Corsair", "HX1200i", 1200, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.1", true, 6, 2, 8, 140, 200, 10, 2024, 7290000],
  ["Corsair", "SF850", 850, "80+ Platinum", "Full-Modular", "SFX", "ATX 3.1", true, 3, 2, 8, 92, 100, 7, 2024, 4990000],
  ["MSI", "MAG A550BN", 550, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 5, 120, 140, 5, 2022, 1090000],
  ["MSI", "MAG A650BN", 650, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 5, 120, 140, 5, 2022, 1350000],
  ["MSI", "MAG A750BN", 750, "80+ Bronze", "Non-Modular", "ATX", "ATX 3.0", true, 2, 2, 5, 120, 140, 5, 2023, 1690000],
  ["MSI", "MAG A750GL", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 8, 120, 140, 7, 2023, 2590000],
  ["MSI", "MAG A850GL", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 120, 140, 7, 2023, 2990000],
  ["MSI", "MAG A850GL White", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 120, 140, 7, 2024, 3190000],
  ["MSI", "MPG A850G", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 135, 150, 10, 2023, 3590000],
  ["MSI", "MPG A1000G", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 12, 135, 150, 10, 2023, 4490000],
  ["MSI", "MEG Ai1000P", 1000, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 12, 120, 160, 10, 2023, 6490000],
  ["MSI", "MAG A1250GL", 1250, "80+ Gold", "Full-Modular", "ATX", "ATX 3.1", true, 4, 2, 12, 135, 150, 10, 2024, 5590000],
  ["ASUS", "TUF Gaming 550B", 550, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 5, 135, 150, 6, 2022, 1450000],
  ["ASUS", "TUF Gaming 650B", 650, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 4, 1, 5, 135, 150, 6, 2022, 1690000],
  ["ASUS", "TUF Gaming 750G", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 5, 135, 150, 10, 2023, 2990000],
  ["ASUS", "TUF Gaming 850G", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 5, 135, 150, 10, 2023, 3490000],
  ["ASUS", "TUF Gaming 1000G", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 5, 135, 150, 10, 2023, 4590000],
  ["ASUS", "Prime 750W Gold", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 5, 135, 150, 8, 2024, 2690000],
  ["ASUS", "Prime 850W Gold", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 5, 135, 150, 8, 2024, 3190000],
  ["ASUS", "ROG Strix 850G Aura", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 5, 135, 180, 10, 2023, 4790000],
  ["ASUS", "ROG Strix 1000G Aura", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 5, 135, 180, 10, 2023, 5690000],
  ["ASUS", "ROG Thor 1200P2", 1200, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.0", true, 6, 2, 12, 135, 190, 10, 2023, 8990000],
  ["Seasonic", "G12 GC-650", 650, "80+ Gold", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 6, 120, 140, 5, 2022, 1790000],
  ["Seasonic", "G12 GC-750", 750, "80+ Gold", "Non-Modular", "ATX", "ATX 2.4", false, 3, 2, 6, 120, 140, 5, 2022, 2090000],
  ["Seasonic", "Focus GX-750", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 10, 135, 140, 10, 2023, 3090000],
  ["Seasonic", "Focus GX-850", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 10, 135, 140, 10, 2023, 3590000],
  ["Seasonic", "Focus GX-1000", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.1", true, 4, 2, 10, 135, 140, 10, 2024, 4690000],
  ["Seasonic", "Vertex GX-850", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 16, 135, 160, 12, 2023, 4190000],
  ["Seasonic", "Vertex GX-1000", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 16, 135, 160, 12, 2023, 5290000],
  ["Seasonic", "Vertex PX-1200", 1200, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 16, 135, 160, 12, 2023, 7490000],
  ["Super Flower", "Leadex III Gold 650W", 650, "80+ Gold", "Full-Modular", "ATX", "ATX 2.4", false, 4, 2, 6, 130, 160, 7, 2022, 2190000],
  ["Super Flower", "Leadex III Gold 750W", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.1", true, 4, 2, 6, 140, 150, 10, 2024, 2790000],
  ["Super Flower", "Leadex III Gold 850W", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.1", true, 4, 2, 9, 140, 150, 10, 2024, 3290000],
  ["Super Flower", "Leadex VII XG 850W", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 140, 150, 10, 2023, 3690000],
  ["Super Flower", "Leadex VII XG 1000W", 1000, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 140, 150, 10, 2023, 4590000],
  ["Super Flower", "Leadex VII PRO 1200W", 1200, "80+ Platinum", "Full-Modular", "ATX", "ATX 3.1", true, 6, 2, 12, 140, 150, 10, 2024, 6790000],
  ["Cooler Master", "MWE Bronze 650 V2", 650, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.52", false, 4, 1, 6, 120, 140, 5, 2022, 1390000],
  ["Cooler Master", "MWE Gold 750 V2", 750, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 4, 2, 8, 120, 160, 5, 2023, 2490000],
  ["DeepCool", "PK650D", 650, "80+ Bronze", "Non-Modular", "ATX", "ATX 2.4", false, 2, 1, 6, 120, 140, 5, 2023, 1250000],
  ["DeepCool", "PX850G", 850, "80+ Gold", "Full-Modular", "ATX", "ATX 3.0", true, 3, 2, 8, 135, 160, 10, 2023, 3090000],
];

lines.push("", "-- 4. PSUs (50 items)");
for (const p of psuSpecs) {
  const [brand, series, watt, eff, mod, ff, atx, vhpwr, pcie8, eps, sata, fan, len, war, year, price] = p;
  const model = `Nguồn ${brand} ${series} ${watt}W ${eff} ${atx}`;
  lines.push(
    `INSERT INTO psus (model_name, brand, series, wattage, efficiency_rating, modular_type, form_factor, atx_standard, has_12vhpwr, pcie_8pin_connectors, cpu_eps_connectors, sata_connectors, fan_size_mm, length_mm, warranty_years, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(series)}, ${watt}, ${esc(eff)}, ${esc(mod)}, ${esc(ff)}, ${esc(atx)}, ${esc(vhpwr)}, ${pcie8}, ${eps}, ${sata}, ${fan}, ${len}, ${war}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 5. 50 Cases (ATX, Micro-ATX, Mini-ITX, E-ATX)
const caseSpecs = [
  // [brand, name, type, mobo, psu, max_gpu, max_cool, max_psu, slots, b35, b25, fans, rad, front, side, usbc, color, year, price_vnd]
  ["NZXT", "H5 Flow 2024", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 410, 170, 200, 7, 1, 2, 2, 360, "Mesh", "Tempered Glass", true, "Black", 2024, 2290000],
  ["NZXT", "H5 Flow 2024 White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 410, 170, 200, 7, 1, 2, 2, 360, "Mesh", "Tempered Glass", true, "White", 2024, 2390000],
  ["NZXT", "H5 Flow RGB", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 365, 165, 200, 7, 1, 2, 4, 280, "Mesh", "Tempered Glass", true, "Black", 2023, 2790000],
  ["NZXT", "H6 Flow", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 365, 163, 200, 7, 1, 2, 3, 360, "Glass", "Tempered Glass", true, "Black", 2024, 2890000],
  ["NZXT", "H6 Flow RGB White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 365, 163, 200, 7, 1, 2, 3, 360, "Glass", "Tempered Glass", true, "White", 2024, 3390000],
  ["NZXT", "H7 Flow 2024", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 410, 185, 200, 7, 2, 4, 3, 420, "Mesh", "Tempered Glass", true, "Black", 2024, 3290000],
  ["NZXT", "H7 Flow RGB 2024 White", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 410, 185, 200, 7, 2, 4, 3, 420, "Mesh", "Tempered Glass", true, "White", 2024, 3890000],
  ["NZXT", "H9 Flow", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 435, 165, 200, 7, 2, 4, 4, 360, "Glass", "Tempered Glass", true, "Black", 2023, 4090000],
  ["NZXT", "H9 Elite White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 435, 165, 200, 7, 2, 4, 4, 360, "Glass", "Tempered Glass", true, "White", 2023, 5590000],
  ["NZXT", "H210i Mini-ITX", "Mini-ITX", "Mini-ITX", "ATX, SFX", 325, 165, 311, 2, 1, 3, 2, 240, "Solid", "Tempered Glass", true, "Black", 2022, 2490000],
  ["Lian Li", "LANCOOL 216", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 392, 180, 220, 7, 2, 6, 3, 360, "Mesh", "Tempered Glass", true, "Black", 2023, 2390000],
  ["Lian Li", "LANCOOL 216 RGB White", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 392, 180, 220, 7, 2, 6, 3, 360, "Mesh", "Tempered Glass", true, "White", 2023, 2690000],
  ["Lian Li", "LANCOOL 207", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 375, 180, 160, 7, 2, 2, 4, 360, "Mesh", "Tempered Glass", true, "Black", 2024, 2190000],
  ["Lian Li", "O11 Dynamic EVO", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 426, 167, 220, 8, 4, 6, 0, 360, "Glass", "Tempered Glass", true, "Black", 2023, 4190000],
  ["Lian Li", "O11 Dynamic EVO RGB White", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 455, 167, 220, 7, 2, 4, 0, 420, "Glass", "Tempered Glass", true, "White", 2024, 4490000],
  ["Lian Li", "O11 Vision", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 455, 167, 220, 7, 2, 3, 0, 360, "Glass", "Tempered Glass", true, "Black", 2024, 3790000],
  ["Lian Li", "O11 Vision Compact White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 408, 164, 220, 7, 2, 2, 0, 360, "Glass", "Tempered Glass", true, "White", 2024, 3390000],
  ["Lian Li", "A3-mATX", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX, SFX", 415, 165, 220, 4, 1, 2, 0, 360, "Mesh", "Mesh", true, "Black", 2024, 1790000],
  ["Lian Li", "A3-mATX Wood Edition", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX, SFX", 415, 165, 220, 4, 1, 2, 0, 360, "Wood Mesh", "Mesh", true, "Black", 2024, 2090000],
  ["Lian Li", "DAN A4-H2O", "Mini-ITX", "Mini-ITX", "SFX", 322, 55, 130, 3, 0, 1, 0, 240, "Aluminum", "Mesh", true, "Silver", 2023, 3590000],
  ["Montech", "AIR 100 ARGB", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 330, 161, 160, 4, 2, 2, 4, 280, "Mesh", "Tempered Glass", false, "Black", 2022, 1390000],
  ["Montech", "AIR 100 ARGB White", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 330, 161, 160, 4, 2, 2, 4, 280, "Mesh", "Tempered Glass", false, "White", 2022, 1450000],
  ["Montech", "AIR 903 BASE", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 400, 180, 240, 7, 2, 5, 3, 360, "Mesh", "Tempered Glass", true, "Black", 2023, 1590000],
  ["Montech", "AIR 903 MAX", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 400, 180, 240, 7, 2, 5, 4, 360, "Mesh", "Tempered Glass", true, "Black", 2023, 1890000],
  ["Montech", "AIR 903 MAX White", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 400, 180, 240, 7, 2, 5, 4, 360, "Mesh", "Tempered Glass", true, "White", 2023, 1990000],
  ["Montech", "SKY TWO", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 400, 168, 210, 7, 2, 3, 4, 360, "Glass", "Tempered Glass", true, "Black", 2023, 2190000],
  ["Montech", "SKY TWO GX", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 400, 168, 210, 7, 2, 4, 3, 360, "Mesh", "Tempered Glass", true, "White", 2024, 2290000],
  ["Montech", "KING 95", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 420, 175, 190, 7, 5, 8, 0, 360, "Curved Glass", "Tempered Glass", true, "Black", 2024, 2990000],
  ["Montech", "KING 95 PRO White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 420, 175, 190, 7, 5, 8, 6, 360, "Curved Glass", "Tempered Glass", true, "White", 2024, 3690000],
  ["Montech", "XR", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 420, 175, 230, 7, 2, 2, 3, 360, "Glass", "Tempered Glass", true, "Black", 2024, 1590000],
  ["DeepCool", "CC560 V2", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 370, 165, 170, 7, 2, 2, 4, 360, "Mesh", "Tempered Glass", false, "Black", 2024, 1290000],
  ["DeepCool", "CH370", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 320, 165, 160, 4, 2, 2, 1, 360, "Mesh", "Tempered Glass", false, "Black", 2023, 1390000],
  ["DeepCool", "CH370 White", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 320, 165, 160, 4, 2, 2, 1, 360, "Mesh", "Tempered Glass", false, "White", 2023, 1450000],
  ["DeepCool", "CH560", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 380, 175, 170, 7, 2, 2, 4, 360, "Mesh", "Tempered Glass", true, "Black", 2023, 2190000],
  ["DeepCool", "CH560 Digital White", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 380, 175, 170, 7, 2, 2, 4, 360, "Mesh", "Tempered Glass", true, "White", 2024, 2690000],
  ["DeepCool", "CH160 Mini-ITX", "Mini-ITX", "Mini-ITX", "ATX, SFX", 305, 172, 140, 3, 1, 1, 0, 120, "Mesh", "Tempered Glass", true, "Black", 2024, 1590000],
  ["DeepCool", "CG580", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 410, 176, 210, 7, 2, 2, 0, 360, "Glass", "Tempered Glass", true, "Black", 2024, 1790000],
  ["DeepCool", "MORPHEUS", "Full Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 480, 195, 180, 9, 2, 2, 2, 420, "Mesh", "Tempered Glass", true, "Black", 2024, 4490000],
  ["Xigmatek", "NYX 3F", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 280, 160, 165, 4, 1, 1, 3, 240, "Glass", "Tempered Glass", false, "Black", 2022, 690000],
  ["Xigmatek", "Gaming X 3F", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 320, 160, 165, 7, 2, 2, 3, 360, "Mesh", "Tempered Glass", false, "Black", 2022, 890000],
  ["Xigmatek", "Pano M Nano 3GF", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 330, 158, 165, 4, 1, 1, 3, 240, "Glass", "Tempered Glass", false, "Black", 2024, 990000],
  ["Xigmatek", "Pano M Nano 3GF Arctic", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 330, 158, 165, 4, 1, 1, 3, 240, "Glass", "Tempered Glass", false, "White", 2024, 1050000],
  ["Xigmatek", "Aqua Ultra Air", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 410, 165, 200, 7, 2, 2, 3, 360, "Mesh", "Tempered Glass", true, "Black", 2024, 1490000],
  ["Xigmatek", "Cubi M", "Mini Tower", "Micro-ATX, Mini-ITX", "ATX", 358, 165, 165, 5, 1, 1, 0, 280, "Glass", "Tempered Glass", true, "White", 2024, 1190000],
  ["Xigmatek", "Endorphin Ultra", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 420, 175, 200, 7, 2, 2, 4, 360, "Glass", "Tempered Glass", true, "Black", 2024, 1690000],
  ["Corsair", "4000D Airflow", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 360, 170, 220, 7, 2, 2, 2, 360, "Mesh", "Tempered Glass", true, "Black", 2022, 2290000],
  ["Corsair", "4000D Airflow White", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 360, 170, 220, 7, 2, 2, 2, 360, "Mesh", "Tempered Glass", true, "White", 2022, 2390000],
  ["Corsair", "3500X ARGB", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 410, 170, 180, 7, 2, 2, 3, 360, "Glass", "Tempered Glass", true, "Black", 2024, 2790000],
  ["Corsair", "5000D Airflow", "Mid Tower", "E-ATX, ATX, Micro-ATX, Mini-ITX", "ATX", 420, 170, 225, 7, 2, 4, 2, 360, "Mesh", "Tempered Glass", true, "Black", 2022, 3690000],
  ["Fractal Design", "North Charcoal Black", "Mid Tower", "ATX, Micro-ATX, Mini-ITX", "ATX", 355, 170, 255, 7, 2, 2, 2, 360, "Wood Mesh", "Tempered Glass", true, "Black", 2023, 3990000],
];

lines.push("", "-- 5. Cases (50 items)");
for (const c of caseSpecs) {
  const [brand, name, ctype, mobo, psu, gpuLen, coolH, psuLen, slots, b35, b25, fans, rad, front, side, usbc, color, year, price] = c;
  const model = `Vỏ Case ${brand} ${name}`;
  lines.push(
    `INSERT INTO cases (model_name, brand, case_type, supported_mobo_form_factors, supported_psu_form_factors, max_gpu_length_mm, max_cpu_cooler_height_mm, max_psu_length_mm, expansion_slots, drive_bays_35, drive_bays_25, preinstalled_fans, max_radiator_size_mm, front_panel_type, side_panel, has_usb_c, color, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(ctype)}, ${esc(mobo)}, ${esc(psu)}, ${gpuLen}, ${coolH}, ${psuLen}, ${slots}, ${b35}, ${b25}, ${fans}, ${rad}, ${esc(front)}, ${esc(side)}, ${esc(usbc)}, ${esc(color)}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 6. 50 CPU Coolers (25 Air + 25 AIO Liquid 240/360mm)
const ALL_SOCKETS = "LGA1700, LGA1851, AM5, AM4";
const coolerSpecs = [
  // Air Coolers (25): [brand, name, 'Air', sockets, tdp, height, tower, pipes, rad, fans, fsize, rpm, noise, rgb, color, year, price_vnd]
  ["Thermalright", "Assassin X 120 Refined SE", "Air", ALL_SOCKETS, 225, 148, "Single Tower", 4, null, 1, 120, 1550, 25.6, false, "Black", 2023, 450000],
  ["Thermalright", "Assassin X 120 Refined SE ARGB", "Air", ALL_SOCKETS, 225, 148, "Single Tower", 4, null, 1, 120, 1550, 25.6, true, "Black", 2023, 490000],
  ["Thermalright", "Burst Assassin 120 EVO Dark", "Air", ALL_SOCKETS, 245, 156, "Single Tower", 6, null, 2, 120, 1500, 25.6, false, "Black", 2024, 690000],
  ["Thermalright", "Peerless Assassin 120 SE", "Air", ALL_SOCKETS, 265, 155, "Dual Tower", 6, null, 2, 120, 1550, 25.6, false, "Silver", 2023, 850000],
  ["Thermalright", "Peerless Assassin 120 SE ARGB White", "Air", ALL_SOCKETS, 265, 155, "Dual Tower", 6, null, 2, 120, 1550, 25.6, true, "White", 2023, 950000],
  ["Thermalright", "Phantom Spirit 120 SE", "Air", ALL_SOCKETS, 280, 154, "Dual Tower", 7, null, 2, 120, 1500, 25.6, false, "Black", 2024, 990000],
  ["Thermalright", "Phantom Spirit 120 EVO", "Air", ALL_SOCKETS, 280, 157, "Dual Tower", 7, null, 2, 120, 2150, 27.0, true, "Black", 2024, 1290000],
  ["Thermalright", "Frost Commander 140 Black", "Air", ALL_SOCKETS, 285, 160, "Dual Tower", 5, null, 2, 140, 1800, 26.8, false, "Black", 2023, 1390000],
  ["DeepCool", "AG400", "Air", ALL_SOCKETS, 220, 150, "Single Tower", 4, null, 1, 120, 2000, 31.6, false, "Silver", 2023, 490000],
  ["DeepCool", "AG400 ARGB White", "Air", ALL_SOCKETS, 220, 150, "Single Tower", 4, null, 1, 120, 2000, 31.6, true, "White", 2023, 590000],
  ["DeepCool", "AK400 Zero Dark", "Air", ALL_SOCKETS, 220, 155, "Single Tower", 4, null, 1, 120, 1850, 29.0, false, "Black", 2023, 790000],
  ["DeepCool", "AK400 Digital", "Air", ALL_SOCKETS, 220, 156, "Single Tower", 4, null, 1, 120, 1850, 28.0, true, "Black", 2023, 990000],
  ["DeepCool", "AG620 ARGB", "Air", ALL_SOCKETS, 260, 157, "Dual Tower", 6, null, 2, 120, 1850, 29.4, true, "Black", 2023, 1190000],
  ["DeepCool", "AK620 Zero Dark", "Air", ALL_SOCKETS, 260, 160, "Dual Tower", 6, null, 2, 120, 1850, 28.0, false, "Black", 2023, 1590000],
  ["DeepCool", "AK620 Digital White", "Air", ALL_SOCKETS, 260, 162, "Dual Tower", 6, null, 2, 120, 1850, 28.0, true, "White", 2024, 1890000],
  ["DeepCool", "ASSASSIN IV", "Air", ALL_SOCKETS, 280, 164, "Dual Tower", 7, null, 2, 140, 1700, 29.3, false, "Black", 2024, 2290000],
  ["ID-Cooling", "SE-214-XT ARGB", "Air", ALL_SOCKETS, 180, 150, "Single Tower", 4, null, 1, 120, 1500, 26.6, true, "Black", 2022, 390000],
  ["ID-Cooling", "SE-224-XTS Black", "Air", ALL_SOCKETS, 220, 151, "Single Tower", 4, null, 1, 120, 1500, 28.9, false, "Black", 2023, 550000],
  ["ID-Cooling", "FROZN A410 Black", "Air", ALL_SOCKETS, 220, 152, "Single Tower", 4, null, 1, 120, 2000, 29.9, false, "Black", 2024, 650000],
  ["ID-Cooling", "FROZN A620 PRO SE", "Air", ALL_SOCKETS, 260, 157, "Dual Tower", 6, null, 2, 120, 2000, 27.2, false, "Black", 2024, 890000],
  ["Noctua", "NH-U12S Redux", "Air", ALL_SOCKETS, 190, 158, "Single Tower", 4, null, 1, 120, 1700, 25.1, false, "Gray", 2022, 1390000],
  ["Noctua", "NH-U12A chromax.black", "Air", ALL_SOCKETS, 240, 158, "Single Tower", 7, null, 2, 120, 2000, 22.6, false, "Black", 2023, 3090000],
  ["Noctua", "NH-D15 chromax.black", "Air", ALL_SOCKETS, 280, 165, "Dual Tower", 6, null, 2, 140, 1500, 24.6, false, "Black", 2023, 2890000],
  ["Noctua", "NH-D15 G2", "Air", ALL_SOCKETS, 300, 168, "Dual Tower", 8, null, 2, 140, 1500, 24.8, false, "Brown", 2024, 3890000],
  ["Cooler Master", "Hyper 212 Halo Black", "Air", ALL_SOCKETS, 200, 154, "Single Tower", 4, null, 1, 120, 2050, 27.0, true, "Black", 2023, 890000],
  // AIO Liquid Coolers (25)
  ["Thermalright", "Frozen Notte 240 Black ARGB", "AIO Liquid", ALL_SOCKETS, 280, null, null, 0, 240, 2, 120, 2000, 27.7, true, "Black", 2023, 1390000],
  ["Thermalright", "Frozen Notte 360 White ARGB", "AIO Liquid", ALL_SOCKETS, 320, null, null, 0, 360, 3, 120, 2000, 27.7, true, "White", 2023, 1790000],
  ["Thermalright", "Frozen Prism 360 Black ARGB", "AIO Liquid", ALL_SOCKETS, 320, null, null, 0, 360, 3, 120, 1850, 27.0, true, "Black", 2024, 1690000],
  ["Thermalright", "Frozen Warframe 360 LCD Black", "AIO Liquid", ALL_SOCKETS, 330, null, null, 0, 360, 3, 120, 2000, 22.1, true, "Black", 2024, 2490000],
  ["DeepCool", "LE520 240mm ARGB", "AIO Liquid", ALL_SOCKETS, 260, null, null, 0, 240, 2, 120, 2250, 32.9, true, "Black", 2023, 1590000],
  ["DeepCool", "LS520 SE 240mm ARGB", "AIO Liquid", ALL_SOCKETS, 280, null, null, 0, 240, 2, 120, 2250, 32.9, true, "Black", 2023, 1990000],
  ["DeepCool", "LS720 SE 360mm ARGB White", "AIO Liquid", ALL_SOCKETS, 320, null, null, 0, 360, 3, 120, 2250, 32.9, true, "White", 2023, 2590000],
  ["DeepCool", "LT720 360mm", "AIO Liquid", ALL_SOCKETS, 330, null, null, 0, 360, 3, 120, 2250, 32.9, true, "Black", 2023, 2990000],
  ["DeepCool", "MYSTIQUE 360 LCD", "AIO Liquid", ALL_SOCKETS, 340, null, null, 0, 360, 3, 120, 2150, 36.5, true, "Black", 2024, 3890000],
  ["ID-Cooling", "FX240 INF ARGB", "AIO Liquid", ALL_SOCKETS, 270, null, null, 0, 240, 2, 120, 2000, 27.2, true, "Black", 2024, 1490000],
  ["ID-Cooling", "FX360 PRO", "AIO Liquid", ALL_SOCKETS, 320, null, null, 0, 360, 3, 120, 1800, 27.2, false, "Black", 2024, 1690000],
  ["ID-Cooling", "SL360 LCD White", "AIO Liquid", ALL_SOCKETS, 330, null, null, 0, 360, 3, 120, 2000, 29.8, true, "White", 2024, 2990000],
  ["Arctic", "Liquid Freezer III 240", "AIO Liquid", ALL_SOCKETS, 290, null, null, 0, 240, 2, 120, 1800, 23.5, false, "Black", 2024, 2290000],
  ["Arctic", "Liquid Freezer III 360", "AIO Liquid", ALL_SOCKETS, 350, null, null, 0, 360, 3, 120, 1800, 23.5, false, "Black", 2024, 2790000],
  ["Arctic", "Liquid Freezer III 360 A-RGB White", "AIO Liquid", ALL_SOCKETS, 350, null, null, 0, 360, 3, 120, 2000, 24.5, true, "White", 2024, 3290000],
  ["NZXT", "Kraken 240 RGB", "AIO Liquid", ALL_SOCKETS, 280, null, null, 0, 240, 2, 120, 1800, 33.8, true, "Black", 2023, 3990000],
  ["NZXT", "Kraken 360 RGB White", "AIO Liquid", ALL_SOCKETS, 330, null, null, 0, 360, 3, 120, 1800, 33.8, true, "White", 2023, 4990000],
  ["NZXT", "Kraken Elite 360 RGB 2024", "AIO Liquid", ALL_SOCKETS, 350, null, null, 0, 360, 3, 120, 2400, 30.0, true, "Black", 2024, 7290000],
  ["Corsair", "iCUE H100i RGB ELITE 240mm", "AIO Liquid", ALL_SOCKETS, 280, null, null, 0, 240, 2, 120, 1850, 34.1, true, "Black", 2023, 3290000],
  ["Corsair", "iCUE LINK H150i RGB 360mm", "AIO Liquid", ALL_SOCKETS, 340, null, null, 0, 360, 3, 120, 2400, 37.0, true, "Black", 2023, 5290000],
  ["Corsair", "iCUE LINK TITAN 360 RX RGB White", "AIO Liquid", ALL_SOCKETS, 350, null, null, 0, 360, 3, 120, 2100, 36.0, true, "White", 2024, 5490000],
  ["Lian Li", "Galahad II Trinity 240 ARGB", "AIO Liquid", ALL_SOCKETS, 290, null, null, 0, 240, 2, 120, 2450, 35.4, true, "Black", 2023, 3190000],
  ["Lian Li", "Galahad II Trinity Performance 360", "AIO Liquid", ALL_SOCKETS, 360, null, null, 0, 360, 3, 120, 3000, 39.9, false, "Black", 2023, 4290000],
  ["Lian Li", "HydroShift LCD 360R White", "AIO Liquid", ALL_SOCKETS, 350, null, null, 0, 360, 3, 120, 2400, 38.7, true, "White", 2024, 5190000],
  ["ASUS", "ROG Ryujin III 360 ARGB Extreme", "AIO Liquid", ALL_SOCKETS, 360, null, null, 0, 360, 3, 120, 2800, 36.0, true, "Black", 2024, 8990000],
];

lines.push("", "-- 6. CPU Coolers (50 items: 25 Air + 25 AIO Liquid)");
for (const cl of coolerSpecs) {
  const [brand, name, ctype, sockets, tdp, h, tower, pipes, rad, fans, fsize, rpm, noise, rgb, color, year, price] = cl;
  const model = `Tản nhiệt ${brand} ${name}`;
  lines.push(
    `INSERT INTO cpu_coolers (model_name, brand, cooler_type, supported_sockets, max_tdp_watts, height_mm, tower_type, heatpipes_count, radiator_size_mm, fan_count, fan_size_mm, max_rpm, max_noise_dba, has_rgb, color, release_year, price_vnd) VALUES (${esc(model)}, ${esc(brand)}, ${esc(ctype)}, ${esc(sockets)}, ${tdp}, ${esc(h)}, ${esc(tower)}, ${pipes}, ${esc(rad)}, ${fans}, ${fsize}, ${rpm}, ${noise}, ${esc(rgb)}, ${esc(color)}, ${year}, ${price}) ON CONFLICT (model_name) DO NOTHING;`
  );
}

// 7. Vary stock_quantity realistically (5..50) for newly auto-created products & sync product_embeddings
lines.push(
  "",
  "-- 7. Assign realistic stock_quantity (5..50) for newly seeded hardware products",
  `UPDATE products
   SET stock_quantity = 5 + (abs(hashtext(slug)) % 46),
       updated_at = NOW()
   WHERE stock_quantity = 15
     AND (slug LIKE 'cpu-db-%' OR slug LIKE 'mb-db-%' OR slug LIKE 'ram-db-%' OR slug LIKE 'gpu-db-%' OR slug LIKE 'ssd-db-%' OR slug LIKE 'hdd-db-%' OR slug LIKE 'psu-db-%' OR slug LIKE 'case-db-%' OR slug LIKE 'cool-db-%');`,
  "",
  "-- 8. Sync product_embeddings for all products missing vector chunks",
  `INSERT INTO product_embeddings (id, product_id, content_chunk, embedding)
   SELECT
       gen_random_uuid(),
       p.id,
       format('%s | Danh mục: %s | SKU: %s | Giá: %s VNĐ | Tồn kho: %s | %s',
           p.name,
           COALESCE(c.name, ''),
           p.sku,
           p.price::bigint,
           p.stock_quantity,
           COALESCE(ps.specs->>'description', '')),
       ARRAY(SELECT ((abs(hashtext(p.slug || '-' || g::text)) % 2000) - 1000)::real / 1000.0 FROM generate_series(1, 16) AS g)
   FROM products p
   LEFT JOIN categories c ON c.id = p.category_id
   LEFT JOIN product_specifications ps ON ps.product_id = p.id
   WHERE NOT EXISTS (SELECT 1 FROM product_embeddings pe WHERE pe.product_id = p.id);`,
  "",
  "COMMIT;"
);

fs.writeFileSync(new URL("./seed_full_hardware_catalog.sql", import.meta.url), lines.join("\n"), "utf8");
console.log(`Generated DATABASE/seed_full_hardware_catalog.sql (${lines.length} lines)`);
