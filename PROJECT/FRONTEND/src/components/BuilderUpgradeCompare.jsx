import { useEffect } from "react";
import { Link } from "react-router-dom";
import { evaluate4LayerCompatibility } from "@ai/compatibility4Layer.js";
import { formatPrice } from "../utils/format.js";
import "./BuilderUpgradeCompare.css";

const SLOT_LABELS = {
  CPU: "CPU",
  Mainboard: "Mainboard",
  RAM: "RAM",
  VGA: "Card đồ họa (VGA)",
  SSD: "Ổ cứng (SSD/HDD)",
  PSU: "Nguồn (PSU)",
  Case: "Vỏ Case",
  Cooling: "Tản nhiệt",
  Monitor: "Màn hình",
};

function matchesSlot(product, slot) {
  const pType = (product.type || "").toLowerCase();
  const pCat = (product.category || "").toLowerCase();
  const q = slot.toLowerCase();
  if (slot === "CPU") return pType === "cpu" || pCat === "cpu";
  if (slot === "SSD") return ["ssd", "hdd"].includes(pType) || ["ssd", "hdd"].includes(pCat);
  if (slot === "Monitor") {
    if (pType === "vga" || pCat.includes("card màn hình")) return false;
    return pType.includes("màn hình") || pType.includes("monitor") || pCat.includes("màn hình") || pCat.includes("monitor");
  }
  if (slot === "VGA") return pType.includes("vga") || pCat.includes("card màn hình") || pCat.includes("vga");
  if (slot === "PSU") return pType.includes("psu") || pCat.includes("nguồn");
  if (slot === "Cooling") return pType.includes("cool") || pCat.includes("tản nhiệt");
  return pType.includes(q) || pCat.includes(q);
}

function getFullText(p) {
  return `${p?.name || ""} ${(p?.specs || []).join(" ")} ${p?.socket || ""} ${p?.ramType || p?.ramSupport || ""}`;
}

function parseMaxNumber(text, regex) {
  const matches = [...text.matchAll(regex)];
  if (!matches.length) return 0;
  return Math.max(...matches.map((m) => Number(m[1]) || 0));
}

function extractMetrics(slot, product) {
  const raw = getFullText(product);
  const text = raw.toLowerCase();

  if (slot === "CPU") {
    const cores = parseMaxNumber(text, /(\d+)\s*(?:nhân|cores?|c\b)/g);
    const threads = parseMaxNumber(text, /(\d+)\s*(?:luồng|threads?|t\b)/g);
    const boost = parseMaxNumber(text, /(\d+(?:\.\d+)?)\s*ghz/g);
    let tier = 30;
    if (/i9|ryzen\s*9|ultra\s*9/.test(text)) tier = 95;
    else if (/i7|ryzen\s*7|ultra\s*7/.test(text)) tier = 78;
    else if (/i5|ryzen\s*5|ultra\s*5/.test(text)) tier = 58;
    else if (/i3|ryzen\s*3/.test(text)) tier = 38;
    if (/x3d/.test(text)) tier += 18;
    if (/\b(?:14\d{3}|9\d{3})\b/.test(text)) tier += 8;
    else if (/\b(?:13\d{3}|7\d{3})\b/.test(text)) tier += 5;
    const score = tier + cores * 2.2 + threads * 0.6 + boost * 4;
    return {
      score,
      metrics: [
        { key: "cores", label: "Nhân / Luồng", value: cores ? `${cores}C / ${threads || cores * 2}T` : "—", num: cores * 10 + threads },
        { key: "boost", label: "Xung nhịp tối đa", value: boost ? `${boost} GHz` : "—", num: boost },
        { key: "socket", label: "Socket", value: product.socket || (raw.match(/LGA\s*\d+|AM[45]/i)?.[0] || "—"), num: 0 },
      ],
    };
  }

  if (slot === "VGA") {
    const vram = parseMaxNumber(text, /(\d+)\s*gb/g);
    let tier = 40;
    const gpuTiers = [
      [/5090/, 140], [/4090/, 130], [/5080/, 120], [/4080\s*super/, 114], [/4080/, 110],
      [/7900\s*xtx/, 112], [/5070\s*ti/, 106], [/4070\s*ti\s*super/, 102], [/4070\s*ti/, 96],
      [/7900\s*xt/, 98], [/5070/, 94], [/9070\s*xt/, 100], [/9070/, 90],
      [/4070\s*super/, 90], [/4070/, 82], [/7800\s*xt/, 85], [/7700\s*xt/, 76],
      [/5060\s*ti/, 74], [/4060\s*ti/, 70], [/5060/, 66], [/4060/, 60],
      [/7600\s*xt/, 62], [/7600/, 55], [/3060\s*ti/, 60], [/3060/, 52], [/3050/, 38],
    ];
    for (const [re, val] of gpuTiers) {
      if (re.test(text)) { tier = val; break; }
    }
    const fans = /3\s*quạt|triple|3x|gaming\s*oc|tuf|strix|aorus|suprim/.test(text) ? 3 : 2;
    const score = tier + vram * 1.8 + (fans === 3 ? 4 : 0);
    return {
      score,
      metrics: [
        { key: "vram", label: "Bộ nhớ VRAM", value: vram ? `${vram} GB` : "—", num: vram },
        { key: "tier", label: "Phân khúc GPU", value: `Hạng ${Math.round(tier)}/140`, num: tier },
        { key: "cool", label: "Tản nhiệt", value: fans === 3 ? "3 quạt (Mát hơn)" : "2 quạt", num: fans },
      ],
    };
  }

  if (slot === "RAM") {
    const cap = parseMaxNumber(text, /(\d+)\s*gb/g);
    const bus = parseMaxNumber(text, /(\d{4})\s*mhz/g);
    const isDdr5 = /ddr5/.test(text);
    const score = (isDdr5 ? 35 : 18) + cap * 1.5 + bus / 150;
    return {
      score,
      metrics: [
        { key: "cap", label: "Dung lượng", value: cap ? `${cap} GB` : "—", num: cap },
        { key: "bus", label: "Tốc độ Bus", value: bus ? `${bus} MHz` : "—", num: bus },
        { key: "gen", label: "Chuẩn RAM", value: isDdr5 ? "DDR5" : /ddr4/.test(text) ? "DDR4" : "—", num: isDdr5 ? 5 : 4 },
      ],
    };
  }

  if (slot === "Mainboard") {
    let chipScore = 40;
    if (/z890|z790|x870|x670/.test(text)) chipScore = 92;
    else if (/b860|b850|b760|b650/.test(text)) chipScore = 68;
    else if (/b660|b550/.test(text)) chipScore = 54;
    else if (/h610|a620|a520/.test(text)) chipScore = 36;
    const hasWifi = /wifi|wi-fi/.test(text);
    const isDdr5 = /ddr5/.test(text);
    const isAtx = /\batx\b/.test(text) && !/m-atx|micro-atx|matx/.test(text);
    const score = chipScore + (hasWifi ? 10 : 0) + (isDdr5 ? 10 : 0) + (isAtx ? 6 : 0);
    return {
      score,
      metrics: [
        { key: "chip", label: "Phân khúc Chipset", value: raw.match(/[ZBXHA]\d{3}M?/i)?.[0]?.toUpperCase() || "—", num: chipScore },
        { key: "wifi", label: "Kết nối không dây", value: hasWifi ? "Có Wi-Fi / BT" : "LAN có dây", num: hasWifi ? 1 : 0 },
        { key: "ram", label: "Hỗ trợ RAM", value: isDdr5 ? "DDR5" : /ddr4/.test(text) ? "DDR4" : "—", num: isDdr5 ? 5 : 4 },
      ],
    };
  }

  if (slot === "SSD") {
    const tb = parseMaxNumber(text, /(\d+(?:\.\d+)?)\s*tb/g);
    const gb = tb > 0 ? tb * 1000 : parseMaxNumber(text, /(\d+)\s*gb/g);
    const gen = /gen\s*5|pcie\s*5/.test(text) ? 5 : /gen\s*4|pcie\s*4/.test(text) ? 4 : /nvme|gen\s*3|pcie\s*3/.test(text) ? 3 : 2;
    const speed = parseMaxNumber(text, /(\d{4,5})\s*mb/g);
    const score = gb / 40 + gen * 15 + speed / 300;
    return {
      score,
      metrics: [
        { key: "cap", label: "Dung lượng", value: gb >= 1000 ? `${(gb / 1000).toFixed(gb % 1000 === 0 ? 0 : 1)} TB` : gb ? `${gb} GB` : "—", num: gb },
        { key: "gen", label: "Giao tiếp", value: gen >= 3 ? `NVMe PCIe Gen ${gen}` : "SATA", num: gen },
        { key: "speed", label: "Tốc độ đọc", value: speed ? `${speed} MB/s` : "—", num: speed },
      ],
    };
  }

  if (slot === "PSU") {
    const watt = Number(product.wattage) || parseMaxNumber(text, /(\d{3,4})\s*w\b/g);
    const eff = /titanium/.test(text) ? 5 : /platinum/.test(text) ? 4 : /gold/.test(text) ? 3 : /bronze/.test(text) ? 2 : 1;
    const effLabel = ["Chuẩn thường", "80 Plus White", "80 Plus Bronze", "80 Plus Gold", "80 Plus Platinum", "80 Plus Titanium"][eff];
    const modular = /full\s*modular/.test(text) ? 2 : /semi\s*modular/.test(text) ? 1 : 0;
    const atx3 = /atx\s*3|pcie\s*5/.test(text);
    const score = watt / 12 + eff * 14 + modular * 6 + (atx3 ? 8 : 0);
    return {
      score,
      metrics: [
        { key: "watt", label: "Công suất", value: watt ? `${watt}W` : "—", num: watt },
        { key: "eff", label: "Hiệu suất", value: effLabel, num: eff },
        { key: "mod", label: "Chuẩn dây / ATX", value: `${modular === 2 ? "Full Modular" : modular === 1 ? "Semi Modular" : "Non-Modular"}${atx3 ? " · ATX 3.x" : ""}`, num: modular * 2 + (atx3 ? 2 : 0) },
      ],
    };
  }

  if (slot === "Cooling") {
    const rad = parseMaxNumber(text, /(360|280|240|120)\s*(?:mm)?/g);
    const isAio = /aio|nước|liquid|water/.test(text);
    const isDual = /dual|2\s*tháp|peerless|phantom|d15|ak620|assassin/.test(text);
    const score = isAio ? 50 + rad / 8 : isDual ? 58 : 34;
    return {
      score,
      metrics: [
        { key: "type", label: "Loại tản nhiệt", value: isAio ? `Tản nước AIO ${rad || 240}mm` : isDual ? "Tản khí Tháp đôi" : "Tản khí Tháp đơn", num: score },
        { key: "rgb", label: "Thẩm mỹ", value: /lcd|màn hình/.test(text) ? "Màn hình LCD + ARGB" : /argb|rgb/.test(text) ? "LED ARGB" : "Tối giản", num: /lcd/.test(text) ? 3 : /rgb/.test(text) ? 2 : 1 },
      ],
    };
  }

  if (slot === "Monitor") {
    const hz = parseMaxNumber(text, /(\d{2,3})\s*hz/g);
    const inch = parseMaxNumber(text, /(\d{2}(?:\.\d)?)\s*(?:inch|")/g);
    const res = /4k|3840|uhd/.test(text) ? 4 : /2k|qhd|2560|1440/.test(text) ? 3 : 2;
    const panel = /oled/.test(text) ? 4 : /ips/.test(text) ? 3 : /va/.test(text) ? 2 : 1;
    const score = hz / 4 + res * 22 + panel * 12 + inch;
    return {
      score,
      metrics: [
        { key: "hz", label: "Tần số quét", value: hz ? `${hz} Hz` : "—", num: hz },
        { key: "res", label: "Độ phân giải", value: res === 4 ? "4K UHD" : res === 3 ? "2K QHD" : "Full HD", num: res },
        { key: "panel", label: "Tấm nền", value: panel === 4 ? "OLED" : panel === 3 ? "IPS" : panel === 2 ? "VA" : "—", num: panel },
      ],
    };
  }

  const hasMesh = /mesh|airflow|flow|lưới/.test(text);
  const fans = parseMaxNumber(text, /(\d)\s*(?:fan|quạt)/g);
  const isAtx = /\batx\b/.test(text) && !/m-atx|matx/.test(text);
  const score = 30 + (hasMesh ? 15 : 0) + (isAtx ? 12 : 0) + fans * 4;
  return {
    score,
    metrics: [
      { key: "airflow", label: "Luồng gió", value: hasMesh ? "Mặt lưới thoáng khí (Mesh)" : "Tiêu chuẩn", num: hasMesh ? 2 : 1 },
      { key: "size", label: "Hỗ trợ Main", value: isAtx ? "ATX / M-ATX" : "M-ATX / ITX", num: isAtx ? 2 : 1 },
    ],
  };
}

function buildHighlights(curInfo, candInfo, current, cand) {
  const highlights = [];
  const priceDiff = (cand.price || 0) - (current.price || 0);

  if (priceDiff < 0) {
    highlights.push(`Tiết kiệm ${formatPrice(Math.abs(priceDiff))}`);
  }

  for (let i = 0; i < candInfo.metrics.length; i++) {
    const cm = curInfo.metrics[i];
    const nm = candInfo.metrics[i];
    if (nm && cm && nm.num > cm.num && nm.value !== "—") {
      highlights.push(`${nm.label}: ${nm.value}${cm.value !== "—" ? ` (hơn ${cm.value})` : ""}`);
    }
  }

  const curPP = curInfo.score / Math.max(1, (current.price || 1) / 1_000_000);
  const candPP = candInfo.score / Math.max(1, (cand.price || 1) / 1_000_000);
  if (candPP > curPP * 1.06) {
    const pct = Math.round(((candPP - curPP) / curPP) * 100);
    highlights.push(`Hiệu năng/Giá (P/P) cao hơn ~${pct}%`);
  }

  return highlights.slice(0, 3);
}

export function computeBuilderUpgrades(selectedParts, products) {
  const map = {};
  const entries = Object.entries(selectedParts || {}).filter(([, part]) => Boolean(part?.name));
  if (!entries.length || !products?.length) return map;

  const errorSetOf = (partsObj) =>
    evaluate4LayerCompatibility(partsObj, "1440p").layers
      .flatMap((l) => l.findings.filter((f) => f.severity === "ERROR").map((f) => f.message));

  for (const [slot, current] of entries) {
    if (!current?.price) continue;
    const baseParts = { ...selectedParts };
    delete baseParts[slot];
    const baseErrors = new Set(errorSetOf(baseParts));

    const curInfo = extractMetrics(slot, current);
    const curPP = curInfo.score / Math.max(0.5, current.price / 1_000_000);

    const pool = products.filter((p) => {
      if (!p || p.id === current.id || p.inStock === 0 || !p.price) return false;
      if (!matchesSlot(p, slot)) return false;
      const testErrors = errorSetOf({ ...baseParts, [slot]: p });
      if (testErrors.some((msg) => !baseErrors.has(msg))) return false;
      return true;
    });

    const scored = pool.map((cand) => {
      const candInfo = extractMetrics(slot, cand);
      const priceDiff = cand.price - current.price;
      const priceRatio = priceDiff / Math.max(1, current.price);
      const scoreGain = candInfo.score - curInfo.score;
      const scoreGainPct = curInfo.score > 0 ? scoreGain / curInfo.score : 0;
      const candPP = candInfo.score / Math.max(0.5, cand.price / 1_000_000);
      const ppGainPct = curPP > 0 ? (candPP - curPP) / curPP : 0;
      const highlights = buildHighlights(curInfo, candInfo, current, cand);
      return { cand, candInfo, priceDiff, priceRatio, scoreGain, scoreGainPct, candPP, ppGainPct, highlights };
    });

    const valuePick = scored
      .filter((x) =>
        x.priceRatio >= -0.35 &&
        x.priceRatio <= 0.15 &&
        ((x.scoreGain >= 3 && x.ppGainPct >= 0.02) || (x.scoreGain >= -1 && x.priceDiff <= -150000 && x.ppGainPct >= 0.08)) &&
        x.highlights.length > 0
      )
      .sort((a, b) => (b.ppGainPct * 100 + b.scoreGain) - (a.ppGainPct * 100 + a.scoreGain))[0];

    const upgradePick = scored
      .filter((x) =>
        x.cand.id !== valuePick?.cand.id &&
        x.priceDiff > 0 &&
        x.priceRatio <= 0.45 &&
        x.priceDiff <= 5_500_000 &&
        x.scoreGain >= 6 &&
        x.scoreGainPct >= 0.08 &&
        x.highlights.length > 0
      )
      .sort((a, b) => (b.scoreGainPct * 60 + b.ppGainPct * 40) - (a.scoreGainPct * 60 + a.ppGainPct * 40))[0];

    const picks = [];
    if (valuePick) {
      picks.push({
        ...valuePick,
        badgeType: valuePick.priceDiff <= 0 ? "value" : "same-tier",
        badgeLabel: valuePick.priceDiff <= 0 ? "Tối ưu P/P · Tiết kiệm hơn" : "Ngang tầm giá · Mạnh hơn",
      });
    }
    if (upgradePick) {
      picks.push({
        ...upgradePick,
        badgeType: "upgrade",
        badgeLabel: "Nâng cấp đáng giá",
      });
    }

    map[slot] = { slot, slotLabel: SLOT_LABELS[slot] || slot, current, curInfo, picks };
  }

  return map;
}

export function BuilderUpgradeModal({ slotGroup, currentPart, slot, onSelectPart, onClose }) {
  useEffect(() => {
    if (!slot) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slot, onClose]);

  if (!slot || !currentPart) return null;
  const slotLabel = slotGroup?.slotLabel || SLOT_LABELS[slot] || slot;
  const picks = slotGroup?.picks || [];
  const curInfo = slotGroup?.curInfo;

  return (
    <div
      className="buc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`So sánh và đề xuất ${slotLabel} tốt hơn`}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
      onClick={onClose}
    >
      <div className="buc-modal-box" onClick={(e) => e.stopPropagation()}>
        <header className="buc-modal-head">
          <div>
            <h3>So sánh &amp; Đề xuất {slotLabel} tốt hơn</h3>
            <p>
              Đang chọn: <strong>{currentPart.name}</strong> ({formatPrice(currentPart.price)}) · Tất cả gợi ý đều còn hàng &amp; tương thích 4 lớp
            </p>
          </div>
          <button type="button" className="buc-modal-close" onClick={onClose} aria-label="Đóng">
            ×
          </button>
        </header>

        <div className="buc-modal-body">
          {picks.length === 0 ? (
            <div className="buc-empty">
              <strong>Linh kiện bạn chọn đã rất tối ưu!</strong> Hiện chưa có sản phẩm tương thích nào trong cùng phân khúc vượt trội hơn rõ rệt so với <strong>{currentPart.name}</strong>.
            </div>
          ) : (
            <div className="buc-cards-grid">
              {picks.map((pick) => {
                const isCheaper = pick.priceDiff <= 0;
                return (
                  <article key={pick.cand.id} className="buc-card">
                    <div className="buc-card-top">
                      <span className={`buc-type-badge is-${pick.badgeType}`}>
                        {pick.badgeLabel}
                      </span>
                      <span className={`buc-price-delta ${isCheaper ? "is-save" : "is-plus"}`}>
                        {isCheaper
                          ? `Tiết kiệm ${formatPrice(Math.abs(pick.priceDiff))}`
                          : `+${formatPrice(pick.priceDiff)}`}
                      </span>
                    </div>

                    <div className="buc-versus">
                      <div className="buc-col is-current">
                        <span className="buc-col-kicker">Đang chọn</span>
                        <div className="buc-prod-head">
                          {currentPart.image && <img src={currentPart.image} alt={currentPart.name} />}
                          <div>
                            <div className="buc-prod-name">{currentPart.name}</div>
                            <div className="buc-prod-price">{formatPrice(currentPart.price)}</div>
                          </div>
                        </div>
                      </div>

                      <div className="buc-vs-arrow" aria-hidden="true">→</div>

                      <div className="buc-col is-suggested">
                        <span className="buc-col-kicker is-better">Đề xuất tốt hơn</span>
                        <div className="buc-prod-head">
                          {pick.cand.image && <img src={pick.cand.image} alt={pick.cand.name} />}
                          <div>
                            <Link
                              to={`/products/${pick.cand.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="buc-prod-name is-link"
                            >
                              {pick.cand.name}
                            </Link>
                            <div className="buc-prod-price is-accent">{formatPrice(pick.cand.price)}</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="buc-compare-table">
                      {pick.candInfo.metrics.map((nm, idx) => {
                        const cm = curInfo?.metrics?.[idx];
                        if (!cm && !nm) return null;
                        const isBetter = nm.num > (cm?.num ?? 0);
                        return (
                          <div key={nm.key} className="buc-metric-row">
                            <span className="buc-metric-label">{nm.label}</span>
                            <span className="buc-metric-cur">{cm?.value || "—"}</span>
                            <span className={`buc-metric-new ${isBetter ? "is-win" : ""}`}>
                              {isBetter && <span className="buc-win-dot">▲</span>}
                              {nm.value}
                            </span>
                          </div>
                        );
                      })}
                      <div className="buc-metric-row">
                        <span className="buc-metric-label">Tương thích</span>
                        <span className="buc-metric-cur">Đạt chuẩn</span>
                        <span className="buc-metric-new is-win">✓ Tương thích 4 lớp</span>
                      </div>
                    </div>

                    {pick.highlights.length > 0 && (
                      <div className="buc-highlights">
                        {pick.highlights.map((h, i) => (
                          <span key={i} className="buc-highlight-chip">✦ {h}</span>
                        ))}
                      </div>
                    )}

                    <div className="buc-card-actions">
                      <button
                        type="button"
                        className="buc-btn-swap"
                        onClick={() => {
                          onSelectPart(slot, pick.cand);
                          onClose();
                        }}
                      >
                        ⇄ Đổi sang linh kiện này
                      </button>
                      <Link
                        to={`/products/${pick.cand.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="buc-btn-detail"
                      >
                        Xem chi tiết
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
