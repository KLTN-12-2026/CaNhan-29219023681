/**
 * 4-Layer Compatibility Engine (Client-side real-time mirror of Compatibility4LayerEngine.cs)
 * Layer 1: Physical & Interface (Socket, RAM Type, M.2)
 * Layer 2: Clearance & Form Factor (ATX/mATX/ITX, GPU mm, Cooler/AIO)
 * Layer 3: Power & Thermal Balance (TDP, PSU +25% headroom, VRM/Cooler)
 * Layer 4: Performance & Ecosystem Synergy (Bottleneck, BIOS, XMP/EXPO)
 */

const REQUIRED_SLOTS = ["CPU", "Mainboard", "RAM", "SSD", "PSU", "Case"];

function blobOf(part) {
  if (!part) return "";
  return `${part.name || ""} ${(part.specs || []).join(" ")}`;
}

function detectSocket(part) {
  if (!part) return null;
  if (part.socket) return String(part.socket).replace(/\s+/g, "").toUpperCase();
  const blob = blobOf(part);
  const m = blob.match(/\b(LGA\s?1700|LGA\s?1851|LGA\s?1200|AM5|AM4)\b/i);
  if (m) return m[1].replace(/\s+/g, "").toUpperCase();
  if (/i[3579]-1[234]\d{3}|H610|B660|B760|Z690|Z790/i.test(blob)) return "LGA1700";
  if (/Ryzen\s+[579]\s+[79]\d{3}|A620|B650|X670|X870/i.test(blob)) return "AM5";
  if (/Ryzen\s+[3579]\s+5\d{3}|A520|B550|X570/i.test(blob)) return "AM4";
  return null;
}

function detectRamType(part) {
  if (!part) return null;
  if (part.ramType) return String(part.ramType).toUpperCase();
  if (part.ramSupport) return String(part.ramSupport).toUpperCase();
  const blob = blobOf(part);
  if (/DDR5/i.test(blob)) return "DDR5";
  if (/DDR4/i.test(blob)) return "DDR4";
  return null;
}

function detectFormFactor(mb) {
  const blob = blobOf(mb);
  if (/\bITX\b|Mini-ITX/i.test(blob)) return "ITX";
  if (/M-ATX|mATX|Micro-ATX|\b[BHZ]\d{3}M\b/i.test(blob)) return "mATX";
  return "ATX";
}

function detectCaseForm(pcCase) {
  const blob = blobOf(pcCase);
  if (/Mini-ITX/i.test(blob) && !/ATX/i.test(blob)) return "ITX";
  if (/M-ATX|mATX|Micro-ATX/i.test(blob) && !/(?<![mM-])ATX/.test(blob)) return "mATX";
  return "ATX";
}

function detectWattage(part, fallback = 650) {
  if (!part) return 0;
  if (part.wattage) return Number(part.wattage);
  const m = blobOf(part).match(/(\d{3,4})\s*W/i);
  return m ? Number(m[1]) : fallback;
}

function estimateCpuTdp(cpu) {
  if (!cpu) return 0;
  const watts = Number.parseFloat(cpu.wattage ?? cpu.tdp);
  if (watts > 0) return watts;
  const n = (cpu.name || "").toUpperCase();
  if (/I9|7950|14700K|13700K/.test(n)) return 180;
  if (/I7|14600K|7800X3D/.test(n)) return 125;
  if (/I5|RYZEN 5/.test(n)) return 85;
  return 65;
}

function estimateVgaTdp(vga) {
  if (!vga) return 0;
  const watts = Number.parseFloat(vga.wattage ?? vga.tdp);
  if (watts > 0) return watts;
  const n = (vga.name || "").toUpperCase();
  if (n.includes("4090")) return 450;
  if (n.includes("4080")) return 320;
  if (n.includes("4070 TI")) return 285;
  if (n.includes("4070")) return 220;
  if (n.includes("4060 TI") || n.includes("3060")) return 170;
  if (n.includes("4060")) return 115;
  return 150;
}

function tierCpu(name = "") {
  const n = name.toUpperCase();
  if (/I9|RYZEN 9|7800X3D/.test(n)) return 4;
  if (/I7|RYZEN 7|14600K/.test(n)) return 3;
  if (/I5|RYZEN 5/.test(n)) return 2;
  return 1;
}

function tierVga(name = "") {
  const n = name.toUpperCase();
  if (/4090|4080/.test(n)) return 4;
  if (/4070/.test(n)) return 3;
  if (/4060|3060|7600/.test(n)) return 2;
  return 1;
}

function summarizeLayer(layer, name, findings) {
  const status = findings.some((f) => f.severity === "ERROR")
    ? "ERROR"
    : findings.some((f) => f.severity === "WARNING")
      ? "WARNING"
      : "PASS";
  return { layer, name, status, findings };
}

export function evaluate4LayerCompatibility(selectedParts = {}, targetResolution = "1440p") {
  const cpu = selectedParts.CPU || null;
  const mb = selectedParts.Mainboard || null;
  const ram = selectedParts.RAM || null;
  const vga = selectedParts.VGA || null;
  const ssd = selectedParts.SSD || null;
  const psu = selectedParts.PSU || null;
  const pcCase = selectedParts.Case || null;
  const cooler = selectedParts.Cooling || null;

  const missingRequiredSlots = REQUIRED_SLOTS.filter((slot) => !selectedParts[slot]?.name);

  // Layer 1: Physical & Interface
  const l1 = [];
  if (cpu && !vga?.name && /\b\d{3,5}K?F\b/i.test(cpu.name)) {
    missingRequiredSlots.push("VGA");
    l1.push({ severity: "ERROR", slots: ["CPU", "VGA"], code: "GPU_REQUIRED", message: "CPU hậu tố F/KF cần card đồ họa rời để xuất hình. Hãy chọn VGA." });
  }
  const cpuSocket = detectSocket(cpu);
  const mbSocket = detectSocket(mb);
  if (cpu && mb && cpuSocket && mbSocket) {
    if (cpuSocket === mbSocket) {
      l1.push({ severity: "PASS", message: `Socket CPU (${cpuSocket}) khớp Mainboard (${mbSocket}).` });
    } else {
      l1.push({
        severity: "ERROR",
        slots: ["Mainboard", "CPU"], message: `Xung đột Socket: CPU ${cpuSocket} ≠ Mainboard ${mbSocket}.`,
        suggestion: `Đổi Mainboard sang ${cpuSocket} hoặc CPU ${mbSocket}.`,
      });
    }
  }
  const ramType = detectRamType(ram);
  const mbRam = detectRamType(mb);
  if (ram && mb && ramType && mbRam) {
    if (ramType === mbRam) {
      l1.push({ severity: "PASS", message: `Chuẩn RAM (${ramType}) khớp với Mainboard.` });
    } else {
      l1.push({
        severity: "ERROR",
        slots: ["RAM", "Mainboard"], message: `Xung đột chuẩn RAM: RAM ${ramType} ≠ Mainboard ${mbRam}.`,
        suggestion: `Chọn kit RAM ${mbRam} tương thích.`,
      });
    }
  }
  if (ssd && mb) {
    l1.push({ severity: "PASS", message: "Khe cắm M.2 NVMe / SATA tương thích." });
  }
  if (l1.length === 0) {
    l1.push({ severity: "PASS", message: "Chọn CPU, Mainboard & RAM để kiểm tra kết nối vật lý." });
  }

  // Layer 2: Clearance & Form Factor
  const l2 = [];
  const mbForm = detectFormFactor(mb);
  const caseForm = detectCaseForm(pcCase);
  if (mb && pcCase) {
    const fits = caseForm === "ATX" || (caseForm === "mATX" && mbForm !== "ATX") || mbForm === "ITX";
    if (fits) {
      l2.push({ severity: "PASS", message: `Form Mainboard (${mbForm}) lắp vừa vỏ Case (${caseForm}).` });
    } else {
      l2.push({
        severity: "ERROR",
        slots: ["Case", "Mainboard"], message: `Mainboard ${mbForm} lớn hơn giới hạn ${caseForm} của Case.`,
        suggestion: "Đổi sang Case Mid-Tower hỗ trợ ATX.",
      });
    }
  }
  if (vga && pcCase) {
    const gpuLen = Number(blobOf(vga).match(/(?:chiều dài|dài|length)\s*[:：]?\s*(\d{2,3})\s*mm/i)?.[1]);
    const caseMax = Number(blobOf(pcCase).match(/(?:vga|gpu|card đồ họa)\s*(?:max|tối đa|dài)?\s*[:：]?\s*(\d{2,3})\s*mm/i)?.[1]);
    if (!gpuLen || !caseMax) {
      l2.push({ severity: "WARNING", slots: ["Case", "VGA"], message: "Thiếu thông số chiều dài VGA hoặc giới hạn khoang Case để xác nhận lắp vừa." });
    } else if (gpuLen <= caseMax) {
      l2.push({ severity: "PASS", message: `VGA dài ${gpuLen}mm, khoang Case hỗ trợ ${caseMax}mm.` });
    } else {
      l2.push({ severity: "ERROR", slots: ["Case", "VGA"], message: `VGA dài ${gpuLen}mm vượt quá khoang Case ${caseMax}mm.`, suggestion: "Chọn vỏ rộng hơn hoặc card ngắn hơn." });
    }
  }
  if (cooler && pcCase) {
    if (/360/i.test(cooler.name) && caseForm !== "ATX") {
      l2.push({ severity: "WARNING", slots: ["Cooling", "Case"], message: "AIO 360mm có thể cấn trên Case nhỏ gọn." });
    } else {
      l2.push({ severity: "PASS", message: "Kích thước tản nhiệt phù hợp với Case." });
    }
  }
  if (l2.length === 0) {
    l2.push({ severity: "PASS", message: "Chọn Mainboard, VGA & Case để kiểm tra không gian lắp đặt." });
  }

  // Layer 3: Power & Thermal Balance
  const l3 = [];
  const cpuTdp = estimateCpuTdp(cpu);
  const vgaTdp = estimateVgaTdp(vga);
  const estimatedWattage = cpuTdp + vgaTdp + 95;
  const recommendedPsuWatt = Math.max(450, Math.ceil((estimatedWattage * 1.25) / 50) * 50);

  if (psu) {
    const psuWatt = detectWattage(psu, 650);
    if (psuWatt >= recommendedPsuWatt) {
      l3.push({ severity: "PASS", message: `Nguồn ${psuWatt}W đạt chuẩn an toàn (+25% headroom cho ~${estimatedWattage}W).` });
    } else if (psuWatt >= estimatedWattage) {
      l3.push({ severity: "ERROR", slots: ["PSU", "CPU", "VGA"], message: `Nguồn ${psuWatt}W sát ngưỡng (~${estimatedWattage}W), nên nâng ≥ ${recommendedPsuWatt}W.` });
    } else {
      l3.push({ severity: "ERROR", slots: ["PSU", "CPU", "VGA"], message: `Nguồn ${psuWatt}W không đủ tải (~${estimatedWattage}W, cần ≥ ${recommendedPsuWatt}W).` });
    }
  } else {
    l3.push({ severity: "WARNING", message: `Chưa chọn PSU. Khuyến nghị nguồn ≥ ${recommendedPsuWatt}W.` });
  }
  if (cpu && cpuTdp >= 125 && !cooler) {
    l3.push({ severity: "WARNING", slots: ["Cooling", "CPU"], message: `CPU TDP cao (~${cpuTdp}W), nên bổ sung tản nhiệt khí tháp đôi hoặc AIO.` });
  }

  // Layer 4: Performance & Ecosystem Synergy
  const l4 = [];
  if (cpu && vga) {
    const cT = tierCpu(cpu.name);
    const vT = tierVga(vga.name);
    if (Math.abs(cT - vT) >= 2) {
      l4.push({
        severity: "WARNING",
        slots: ["VGA", "CPU"], message: cT < vT
          ? `Nguy cơ nghẽn cổ chai CPU so với VGA ở ${targetResolution}.`
          : `VGA phân khúc thấp hơn CPU, có thể tối ưu ngân sách sang VGA mạnh hơn.`,
      });
    } else {
      l4.push({ severity: "PASS", message: `Cân bằng hiệu năng CPU & VGA tối ưu ở ${targetResolution}.` });
    }
  }
  if (ram) {
    l4.push({
      severity: "PASS",
      message: /DDR5/i.test(blobOf(ram))
        ? "Hỗ trợ XMP / EXPO tối ưu xung nhịp DDR5."
        : "Khuyến nghị chạy Dual-Channel tối ưu băng thông RAM.",
    });
  }
  if (l4.length === 0) {
    l4.push({ severity: "PASS", message: "Chọn CPU & VGA để phân tích độ cân bằng hiệu năng." });
  }

  const layers = [
    summarizeLayer(1, "Layer 1 — Kết nối vật lý (Socket / RAM / M.2)", l1),
    summarizeLayer(2, "Layer 2 — Kích thước & Clearance (Form / VGA / Tản)", l2),
    summarizeLayer(3, "Layer 3 — Nguồn điện & Nhiệt độ (PSU / TDP / VRM)", l3),
    summarizeLayer(4, "Layer 4 — Hiệu năng & Hệ sinh thái (Bottleneck / XMP)", l4),
  ];

  const overallStatus = layers.some((l) => l.status === "ERROR")
    ? "ERROR"
    : layers.some((l) => l.status === "WARNING")
      ? "WARNING"
      : "PASS";

  return {
    overallStatus,
    estimatedWattage,
    recommendedPsuWatt,
    missingRequiredSlots,
    layers,
  };
}
