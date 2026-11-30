import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { buildParts, products as demoProducts } from "@catalog/products.js";
import { useCart } from "@store/context/CartContext.jsx";
import { formatPrice, writeStorage } from "@store/utils/format.js";
import { fetchProducts, isApiConfigured, requestBuildSuggestion } from "@store/services/api.js";

import { evaluate4LayerCompatibility } from "./compatibility4Layer.js";
import "./ai-builder.css";

const budgets = [20000000, 30000000, 45000000, 60000000];
const DEFAULT_SELECTED_SLOTS = ["CPU", "Mainboard", "RAM", "VGA", "SSD", "PSU", "Case"];
const useCases = [
  { value: "gaming", title: "Gaming", detail: "Ưu tiên card đồ họa, FPS cao", icon: "◈" },
  { value: "creator", title: "Đồ họa & Render", detail: "CPU đa nhân, RAM dư dả", icon: "✧" },
  { value: "office", title: "Văn phòng", detail: "Êm ái, đa nhiệm, tiết kiệm", icon: "▤" },
];

function getBuilderSlot(product) {
  const raw = `${product?.type || ""} ${product?.category || ""}`.toLowerCase();
  if (raw.includes("card màn hình") || raw.includes("vga") || raw.includes("gpu")) return "VGA";
  if (raw.includes("màn hình") || raw.includes("monitor") || raw.includes("screen")) return "Monitor";
  if (raw.includes("cpu") && !raw.includes("tản")) return "CPU";
  if (raw.includes("main")) return "Mainboard";
  if (raw.includes("ram")) return "RAM";
  if (raw.includes("ssd") || raw.includes("hdd") || raw.includes("ổ cứng")) return "SSD";
  if (raw.includes("psu") || raw.includes("nguồn")) return "PSU";
  if (raw.includes("case") || raw.includes("vỏ")) return "Case";
  if (raw.includes("cool") || raw.includes("tản")) return "Cooling";
  return product?.type || product?.category || "";
}

function getRequirementSlots(requirements) {
  const slots = [];
  const hasCpuVendor = /\b(cpu|vi\s*xử\s*lý|processor)\b.*\b(intel|amd|ryzen)\b|\b(intel|amd|ryzen)\b.*\b(cpu|vi\s*xử\s*lý|processor)\b/i.test(requirements);
  const hasVramRequirement = /(?:\d{1,3}\s*(?:gb|g)\s*(?:vram|bộ\s*nhớ\s*đồ\s*họa)|(?:vram|bộ\s*nhớ\s*đồ\s*họa)\s*(?:>=|tối\s*thiểu|ít\s*nhất)?\s*\d{1,3}\s*(?:gb|g))/i.test(requirements);
  if (hasCpuVendor) slots.push("CPU");
  if (hasVramRequirement) slots.push("VGA");
  return slots;
}

export function AiBuilderPage() {
  const [budget, setBudget] = useState(30000000);
  const [purpose, setPurpose] = useState("gaming");
  const [selectedSlots, setSelectedSlots] = useState(DEFAULT_SELECTED_SLOTS);
  const [requirements, setRequirements] = useState("");
  const [response, setResult] = useState(null);
  const requestKey = JSON.stringify([budget, purpose, selectedSlots, requirements]);
  const result = response?.requestKey === requestKey ? response : null;
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { addItem, items: cartItems } = useCart();
  const apiEnabled = isApiConfigured();
  const [products, setProducts] = useState(apiEnabled ? [] : demoProducts);

  useEffect(() => {
    if (!apiEnabled) return;
    let active = true;
    fetchProducts().then(({ items }) => {
      if (active) setProducts(items.filter((item) => item.inStock > 0));
    }).catch(() => {
      // The server recommendation remains usable without the optional replacement list.
    });
    return () => { active = false; };
  }, [apiEnabled]);

  const report = result?.report ?? (result ? evaluate4LayerCompatibility(result.build) : null);
  const currentTotal = useMemo(
    () => result ? Object.values(result.build).reduce((sum, item) => sum + item.price, 0) : 0,
    [result],
  );
  const requirementSlots = useMemo(() => getRequirementSlots(requirements), [requirements]);
  const effectiveSelectedSlots = useMemo(
    () => [...new Set([...selectedSlots, ...requirementSlots])],
    [selectedSlots, requirementSlots],
  );
  const canAdd = result && currentTotal <= budget && report.overallStatus !== "ERROR"
    && Object.keys(result.build).length > 0;

  function toggleSlot(slot) {
    setSelectedSlots((current) => current.includes(slot)
      ? current.filter((item) => item !== slot)
      : [...current, slot]);
  }

  async function generateBuild(event) {
    event.preventDefault();
    setMessage("");
    setResult(null);
    setIsLoading(true);
    if (apiEnabled) {
      try {
        const suggestion = await requestBuildSuggestion({
          budget,
          purpose,
          selectedSlots: effectiveSelectedSlots,
          requirements,
        });
        const selected = Object.fromEntries(suggestion.items.map((item) => [getBuilderSlot(item), item]));
        setResult({ requestKey, build: selected, report: suggestion.report, explanation: suggestion.explanation });
        return;
      } catch (error) {
        console.error("Không thể tải gợi ý cấu hình.", error);
        setResult(null);
        setMessage(error.message);
        return;
      } finally {
        setIsLoading(false);
      }
    }

    if (requirements.trim()) {
      setMessage("Hãy kết nối máy chủ NOVA PC để lọc yêu cầu riêng theo kho thực tế.");
      setIsLoading(false);
      return;
    }

    const weights = purpose === "office"
      ? { CPU: 0.3, Mainboard: 0.22, RAM: 0.14, SSD: 0.12, PSU: 0.11, Case: 0.11, Cooling: 0.06, Monitor: 0.18, VGA: 0.2 }
      : { CPU: 0.22, Mainboard: 0.13, RAM: 0.09, VGA: 0.39, SSD: 0.07, PSU: 0.05, Case: 0.05, Cooling: 0.06, Monitor: 0.18 };
    const selectedWeight = effectiveSelectedSlots.reduce((sum, slot) => sum + (weights[slot] || 0.1), 0);
    const build = {};
    for (const slot of ["CPU", "Mainboard", "RAM", "VGA", "SSD", "PSU", "Case", "Cooling", "Monitor"]) {
      if (!effectiveSelectedSlots.includes(slot)) continue;
      const pool = products.filter((item) => getBuilderSlot(item) === slot);
      const cpu = build.CPU;
      const board = build.Mainboard;
      const compatible = pool.filter((item) => {
        if (slot === "Mainboard" && cpu?.socket && item.socket && cpu.socket !== item.socket) return false;
        if (slot === "RAM" && board?.ramType && item.ramType && board.ramType !== item.ramType) return false;
        return true;
      });
      if (compatible.length === 0) continue;
      const targetPrice = budget * (weights[slot] || 0.1) / selectedWeight;
      const withinAllocation = compatible.filter((item) => Number(item.price) <= targetPrice);
      const choices = withinAllocation.length ? withinAllocation : compatible;
      const part = choices.reduce((best, item) => {
        if (!best) return item;
        if (!withinAllocation.length) return Number(item.price) < Number(best.price) ? item : best;
        return Number(item.price) > Number(best.price) ? item : best;
      }, null);
      build[slot] = part;
    }

    if (effectiveSelectedSlots.some((slot) => !build[slot])) {
      setMessage("Chưa tìm được đủ sản phẩm cho những nhóm đã chọn trong danh mục demo.");
      setIsLoading(false);
      return;
    }
    const total = Object.values(build).reduce((sum, item) => sum + Number(item.price || 0), 0);
    if (total > budget) {
      setResult(null);
      setMessage("Các linh kiện đã chọn vượt ngân sách. Hãy tăng ngân sách hoặc chọn ít nhóm linh kiện hơn.");
      setIsLoading(false);
      return;
    }
    setResult({ requestKey, build });
    setIsLoading(false);
  }

  function replacePart(type, productId) {
    const replacement = products.find((item) => item.id === productId && getBuilderSlot(item) === type);
    if (!replacement || !result) return;

    const nextBuild = {
      ...result.build,
      [type]: replacement,
    };

    const total = Object.values(nextBuild).reduce((sum, item) => sum + item.price, 0);
    if (total > budget && total >= currentTotal) {
      setMessage(`Linh kiện này làm tổng cấu hình vượt ngân sách ${formatPrice(budget)}.`);
      return;
    }

    setResult({ requestKey, build: nextBuild });
    setMessage(`Đã thay ${buildParts.find((part) => part.type === type)?.label.toLowerCase()} trong cấu hình.`);
  }

  function addSuggestedBuild() {
    if (!canAdd) return;
    const selected = Object.values(result.build);
    const unavailable = selected.find((product) => {
      const inCart = cartItems.find((item) => item.product.id === product.id)?.quantity || 0;
      return inCart >= Math.min(99, product.inStock ?? 99);
    });
    if (unavailable) {
      setMessage(`${unavailable.name} không còn đủ số lượng để thêm vào giỏ.`);
      return;
    }
    if (selected.every((product) => addItem(product))) setMessage("Đã thêm cấu hình gợi ý vào giỏ hàng.");
  }

  function continueInBuilder() {
    if (result) writeStorage("pcstore-builder-parts", result.build);
  }

  return (
    <div className="p6-page ai-builder-page">
      <div className="p1-container">
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span className="is-current">PC AI Builder</span>
        </nav>
        <header className="p6-header-card ai-builder-header">
          <div className="p6-header-left">
            <div className="p6-header-title">
              <span className="p1-title-bar" />
              <h1>PC AI BUILDER</h1>
              <span className="ai-header-badge">✦ AI</span>
            </div>
            <p className="p6-header-sub">
              Gợi ý cấu hình theo ngân sách, nhu cầu và linh kiện đang có trong kho.
            </p>
          </div>
          <div className="ai-header-orb" aria-hidden="true">✦</div>
        </header>
        <div className="ai-layout">
        <form className="ai-form checkout-card" onSubmit={generateBuild}>
          <div className="ai-form-title"><span>01</span><div><h2>Ngân sách dự kiến</h2><p>Ngân sách dành cho những linh kiện bạn chọn mua</p></div></div>
          <div className="budget-options">{budgets.map((amount) => <button key={amount} className={budget === amount ? "active" : ""} type="button" onClick={() => setBudget(amount)}>{amount / 1000000} triệu</button>)}</div>
          <label className="budget-range">Ngân sách của bạn <strong>{formatPrice(budget)}</strong><input type="range" min="15000000" max="80000000" step="1000000" value={budget} onChange={(event) => setBudget(Number(event.target.value))} /><span><small>15 triệu</small><small>80 triệu</small></span></label>
          <div className="ai-form-title"><span>02</span><div><h2>Mục đích sử dụng</h2><p>Để AI cân đối linh kiện hợp lý hơn</p></div></div>
          <div className="purpose-options">{useCases.map((item) => <button key={item.value} type="button" className={purpose === item.value ? "active" : ""} onClick={() => setPurpose(item.value)}><span>{item.icon}</span><strong>{item.title}</strong><small>{item.detail}</small></button>)}</div>
          <div className="ai-form-title"><span>03</span><div><h2>Linh kiện muốn mua</h2><p>Bỏ chọn những món bạn đã có sẵn</p></div></div>
          <div className="ai-slot-options" aria-label="Chọn nhóm linh kiện cần mua">
            {buildParts.map((part) => (
              <button
                type="button"
                key={part.type}
                className={`ai-slot-option ${selectedSlots.includes(part.type) ? "is-selected" : ""}`}
                aria-pressed={selectedSlots.includes(part.type)}
                onClick={() => toggleSlot(part.type)}
              >
                <span aria-hidden="true">{part.icon}</span>
                <strong>{part.label}</strong>
                {selectedSlots.includes(part.type) && <small>✓</small>}
              </button>
            ))}
          </div>
          <p className="ai-slot-hint">
            {effectiveSelectedSlots.length
              ? `Đang chọn ${effectiveSelectedSlots.length} nhóm. Các nhóm còn lại được xem là linh kiện bạn đã có.`
              : "Chọn ít nhất một nhóm linh kiện cần mua."}
          </p>
          <label className="ai-requirements">
            <span>Yêu cầu riêng</span>
            <textarea
              value={requirements}
              onChange={(event) => setRequirements(event.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Ví dụ: CPU Intel, VGA tối thiểu 24GB VRAM, RAM DDR5..."
            />
            <small>
              {requirementSlots.length > 0
                ? `Tự thêm nhóm ${requirementSlots.map((slot) => buildParts.find((part) => part.type === slot)?.label || slot).join(", ")} theo yêu cầu. `
                : ""}
              Điều kiện cụ thể sẽ được lọc theo thông số sản phẩm.
            </small>
          </label>
          <button type="submit" className="button-primary ai-submit" disabled={isLoading || (!effectiveSelectedSlots.length && !requirements.trim())}>{isLoading ? "Đang phân tích..." : "✦ Gợi ý linh kiện cần mua"}</button>
          <div className="ai-disclaimer">AI chỉ đề xuất các nhóm đã chọn; tương thích với linh kiện bạn đã có cần được xác nhận theo thông số thực tế.</div>
        </form>
        <section className="ai-results">
          {!result ? (
            <div className="ai-placeholder">
              <span aria-hidden="true">✦</span>
              <h2>Cấu hình phù hợp đang chờ bạn</h2>
              <p>Chọn ngân sách và nhu cầu sử dụng để xem linh kiện đề xuất.</p>
              {message && <div className="compatibility-alert" role="alert">{message}</div>}
            </div>
          ) : (
            <div className="ai-result-card">
              <div className="ai-result-heading">
                <h2>Linh kiện đề xuất để mua</h2>
                <p>{apiEnabled ? "Linh kiện đang có trong kho NOVA PC" : "Linh kiện từ danh mục demo"}</p>
              </div>
              {result.explanation && <p>{result.explanation}</p>}
              <div className="ai-parts">
                {buildParts.map(({ type, label }) => {
                  const product = result.build[type];
                  if (!product) return null;
                  const options = [
                    product,
                    ...products.filter((item) => getBuilderSlot(item) === type && item.id !== product.id),
                  ];
                  return (
                    <div className="ai-part-row" key={type}>
                      <div className="ai-part-category">
                        <span>{buildParts.find((part) => part.type === type)?.icon}</span>
                        <strong>{label}</strong>
                      </div>
                      <div className="ai-part-content">
                        <img src={product.image || "/images/catalog-placeholder.svg"} alt="" />
                        <div className="ai-part-info">
                          <strong>{product.name}</strong>
                          <small>{product.sku || product.id}</small>
                          {options.length > 1 && !requirements.trim() && (
                            <select
                              aria-label={`Thay ${label}`}
                              value={product.id}
                              onChange={(event) => replacePart(type, event.target.value)}
                            >
                              {options.map((option) => (
                                <option value={option.id} key={option.id}>{option.name}</option>
                              ))}
                            </select>
                          )}
                        </div>
                        <b>{formatPrice(product.price)}</b>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="ai-total"><span>Tổng cấu hình</span><strong>{formatPrice(currentTotal)}</strong></div>
              <div className={`ai-fit ${canAdd ? "" : "ai-fit-warning"}`}>
                {currentTotal <= budget ? `Trong ngân sách ${formatPrice(budget)}` : `Vượt ngân sách ${formatPrice(budget)}`}
              </div>
              {report.layers.flatMap((layer) => layer.findings.filter((finding) => finding.severity !== "PASS" && finding.severity !== "INFO"))
                .map((finding, index) => <p className="compatibility-alert" key={index}>{finding.message}</p>)}
              <p className="ai-result-note">
                Chỉ gồm {Object.keys(result.build).length} nhóm bạn chọn hoặc được tự thêm theo yêu cầu riêng. Các linh kiện khác không được thêm vào giỏ.
              </p>
              {message && <div className="ai-message" role="status">{message}</div>}
              <button className="button-primary summary-checkout" type="button" disabled={!canAdd} onClick={addSuggestedBuild}>Thêm linh kiện đã chọn vào giỏ</button>
              <Link className="ai-build-link" to="/pc-builder" onClick={continueInBuilder}>Mở trong PC Builder để kiểm tra / tùy chỉnh →</Link>
            </div>
          )}
        </section>
      </div>
    </div>
    </div>
  );
}
