import { CategoryIcon } from "../components/CategoryIcon.jsx";
import { Fragment, useRef, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { products as fallbackProducts } from "@catalog/products.js";
import { useCart } from "../context/CartContext.jsx";
import { downloadBuildFile, fetchProducts, isApiConfigured } from "../services/api.js";
import { searchText } from "../utils/catalogFilters.js";
import { evaluate4LayerCompatibility } from "@ai/compatibility4Layer.js";
import { CompatibilityDetails, PcBuilderInsightsPanel } from "@ai/PcBuilderInsightsPanel.jsx";
import { BuilderUpgradeModal, computeBuilderUpgrades } from "../components/BuilderUpgradeCompare.jsx";
import { BuilderPrintQuoteModal } from "../components/BuilderPrintQuoteModal.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";

const BUILDER_CATEGORIES = [
  { id: "CPU", shortLabel: "CPU", label: "Bộ vi xử lý (CPU)", defaultName: "Intel Core i5-13400F", defaultSocket: "LGA1700", defaultTdp: 125, defaultPrice: 5290000, defaultWarranty: "36 Tháng" },
  { id: "Mainboard", shortLabel: "Mainboard", label: "Bo mạch chủ (Mainboard)", defaultName: "ASUS PRIME B760M-A WIFI DDR5", defaultSocket: "LGA1700", defaultRam: "DDR5", defaultPrice: 3890000, defaultWarranty: "36 Tháng" },
  { id: "RAM", shortLabel: "RAM", label: "Bộ nhớ trong (RAM)", defaultName: "Corsair Vengeance 32GB (2x16GB) DDR5 5600MHz", defaultRam: "DDR5", defaultPrice: 2890000, defaultWarranty: "36 Tháng" },
  { id: "VGA", shortLabel: "VGA", label: "Card đồ họa (VGA)", defaultName: "Gigabyte GeForce RTX 4060 EAGLE OC 8GB", defaultTdp: 170, defaultPrice: 8590000, defaultWarranty: "36 Tháng" },
  { id: "SSD", shortLabel: "SSD/HDD", label: "Ổ cứng (SSD/HDD)", defaultName: "Kingston KC3000 1TB NVMe PCIe Gen4 M.2", defaultPrice: 2450000, defaultWarranty: "36 Tháng" },
  { id: "PSU", shortLabel: "Nguồn PSU", label: "Nguồn máy tính (PSU)", defaultName: "Deepcool PK650D 650W 80 Plus Bronze", defaultWattage: 650, defaultPrice: 1450000, defaultWarranty: "36 Tháng" },
  { id: "Case", shortLabel: "Vỏ Case", label: "Vỏ máy tính (Case)", defaultName: "NZXT H5 Flow All Black (Form ATX)", defaultPrice: 1950000, defaultWarranty: "24 Tháng" },
  { id: "Cooling", shortLabel: "Tản nhiệt", label: "Tản nhiệt (Cooling)", defaultName: "Thermalright Peerless Assassin 120 SE", defaultPrice: 890000, defaultWarranty: "24 Tháng" },
  { id: "Monitor", shortLabel: "Màn hình", label: "Màn hình", defaultName: "", defaultPrice: 0, defaultWarranty: "—" },
];

function matchesBuilderCategory(product, categoryId) {
  const type = (product.type || "").toLowerCase();
  const category = (product.category || "").toLowerCase();
  if (categoryId === "CPU") return type === "cpu" || category === "cpu";
  if (categoryId === "SSD") return ["ssd", "hdd"].includes(type) || ["ssd", "hdd"].includes(category);
  if (categoryId === "Monitor") {
    if (type === "vga" || category.includes("card màn hình")) return false;
    return type.includes("màn hình") || type.includes("monitor") || category.includes("màn hình") || category.includes("monitor");
  }
  if (categoryId === "VGA") return type.includes("vga") || category.includes("card màn hình") || category.includes("vga");
  if (categoryId === "PSU") return type.includes("psu") || category.includes("nguồn");
  if (categoryId === "Cooling") return type.includes("cool") || category.includes("tản nhiệt");
  const query = categoryId.toLowerCase();
  return type.includes(query) || category.includes(query);
}

function normalizeBuilderParts(parts) {
  if (!parts || typeof parts !== "object" || Array.isArray(parts)) return {};
  const normalized = { ...parts };
  if (!normalized.Monitor && normalized["Màn hình"]) {
    normalized.Monitor = normalized["Màn hình"];
  }
  delete normalized["Màn hình"];
  return normalized;
}

export function BuilderPage() {
  const { addItem, items: cartItems } = useCart();
  const navigate = useNavigate();
  const apiEnabled = isApiConfigured();
  const [products, setProducts] = useState(apiEnabled ? [] : fallbackProducts);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(apiEnabled);

  useEffect(() => {
    if (!apiEnabled) return undefined;
    let active = true;
    fetchProducts({ pageSize: 100 })
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setProducts(res.items);
          setCatalogLoading(false);
        }
      })
      .catch((error) => {
        if (active) {
          setCatalogError(error.message);
          setCatalogLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [apiEnabled]);

  // Selected build state
  const [selectedParts, setSelectedParts] = useState(() => {
    const saved = readStorage("pcstore-builder-parts", null);
    if (saved) return normalizeBuilderParts(saved);
    if (apiEnabled) return {};
    return {
      CPU: {
        id: "cpu-i5-14400f",
        sku: "CPU-INT-14400F",
        name: "Intel Core i5-14400F — 10 nhân 16 luồng",
        socket: "LGA1700",
        tdp: 125,
        specs: ["Socket LGA1700", "TDP 65W", "10 Cores / 16 Threads"],
        warranty: "36 Tháng",
        price: 4890000,
        quantity: 1,
        image: "https://images.unsplash.com/photo-1555617981-dac3880eac6e?auto=format&fit=crop&w=240&q=80",
      },
      Mainboard: {
        id: "mb-b760m",
        sku: "MB-MSI-B760MA",
        name: "MSI PRO B760M-A WIFI DDR5",
        socket: "LGA1700",
        ramSupport: "DDR5",
        specs: ["Socket LGA1700", "Hỗ trợ DDR5", "Form M-ATX"],
        warranty: "36 Tháng",
        price: 3890000,
        quantity: 1,
        image: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=240&q=80",
      },
      RAM: {
        id: "ram-demo",
        sku: "RAM-COR-32D5",
        name: "Corsair Vengeance 32GB DDR5 5600MHz",
        ramType: "DDR5",
        specs: ["Chuẩn DDR5 5600MHz", "32GB (2x16GB)"],
        warranty: "36 Tháng",
        price: 2890000,
        quantity: 1,
        image: "https://images.unsplash.com/photo-1547082299-de196ea013d6?auto=format&fit=crop&w=240&q=80",
      },
      VGA: {
        id: "vga-demo",
        sku: "VGA-GIG-4060E",
        name: "Gigabyte GeForce RTX 4060 EAGLE OC 8GB",
        tdp: 170,
        specs: ["Chiều dài: 272mm", "Công suất yêu cầu: 450W"],
        warranty: "36 Tháng",
        price: 8590000,
        quantity: 1,
        image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=240&q=80",
      },
    };
  });

  // Modal selector state
  const [activeCategoryModal, setActiveCategoryModal] = useState(null);
  const [activeUpgradeSlot, setActiveUpgradeSlot] = useState(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCompatibleOnly, setFilterCompatibleOnly] = useState(true);
  const [maxPriceFilter, setMaxPriceFilter] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [modalBrands, setModalBrands] = useState([]);
  const [modalSort, setModalSort] = useState("newest");
  const [notice, setNotice] = useState("");
  const [exportingFormat, setExportingFormat] = useState("");

  useEffect(() => {
    function handleAiSync() {
      const synced = readStorage("pcstore-builder-parts", null);
      if (synced && typeof synced === "object") {
        setSelectedParts(normalizeBuilderParts(synced));
        setNotice("Đã nạp toàn bộ cấu hình linh kiện từ Trợ lý AI vào PC Builder!");
      }
    }
    window.addEventListener("pcstore-builder-sync", handleAiSync);
    return () => window.removeEventListener("pcstore-builder-sync", handleAiSync);
  }, []);

  const fourLayerReport = useMemo(
    () => evaluate4LayerCompatibility(selectedParts, "1440p"),
    [selectedParts],
  );

  const upgradesBySlot = useMemo(
    () => computeBuilderUpgrades(selectedParts, products),
    [selectedParts, products],
  );

  const normalizedPartsList = useMemo(
    () =>
      Object.entries(selectedParts)
        .filter(([, part]) => Boolean(part?.name))
        .map(([slot, part]) => ({
          slot,
          id: part.id || null,
          sku: part.sku || part.id || null,
          name: part.name,
          price: Number(part.price) || 0,
          quantity: Number(part.quantity) || 1,
          warranty: part.warranty || "36 Tháng",
          socket: part.socket || null,
          ramType: part.ramType || part.ramSupport || null,
          wattage: Number(part.wattage || part.tdp) || null,
          specs: Array.isArray(part.specs) ? part.specs : [],
        })),
    [selectedParts],
  );

  async function handleDownloadExport(format) {
    if (normalizedPartsList.length === 0) return;
    setExportingFormat(format);
    try {
      const buildCode = `PC${Date.now().toString().slice(-6)}`;
      await downloadBuildFile(format, {
        parts: normalizedPartsList,
        buildCode,
        shareUrl: window.location.href,
        targetResolution: "1440p",
      });
      setNotice(`Đã tải xuống báo giá ${format === "excel" ? "Excel (.xlsx)" : "PDF (.pdf)"} thành công!`);
      setTimeout(() => setNotice(""), 2600);
    } catch (err) {
      setNotice(err?.message || "Không thể xuất file cấu hình. Hãy kiểm tra Backend API.");
      setTimeout(() => setNotice(""), 3200);
    } finally {
      setExportingFormat("");
    }
  }

  useEffect(() => {
    writeStorage("pcstore-builder-parts", selectedParts);
  }, [selectedParts]);

  const findings = fourLayerReport.layers.flatMap(layer => layer.findings);
  const conflicts = findings.filter(finding => finding.severity === "ERROR");
  const warnings = findings.filter(finding => finding.severity === "WARNING");
  const missing = fourLayerReport.missingRequiredSlots;

  const selectedCount = useMemo(
    () => BUILDER_CATEGORIES.filter((cat) => Boolean(selectedParts[cat.id]?.name)).length,
    [selectedParts],
  );

  // Cost calculation
  const totalCost = useMemo(() => {
    return Object.values(selectedParts).reduce((sum, item) => {
      if (!item) return sum;
      return sum + (item.price || 0) * (item.quantity || 1);
    }, 0);
  }, [selectedParts]);

  function openCategoryModal(categoryId) {
    setFiltersOpen(false);
    setMaxPriceFilter(null);
    setActiveCategoryModal(categoryId);
    setSearchQuery("");
    setModalBrands([]);
    setModalSort("newest");
  }

  const [recentChange, setRecentChange] = useState(null);
  const feedbackRef = useRef(null);

  useEffect(() => {
    if (recentChange) feedbackRef.current?.scrollIntoView({ block: "nearest" });
  }, [recentChange]);

  function handleSelectPart(categoryKey, part) {
    setRecentChange({ slot: categoryKey });
    setSelectedParts((prev) => ({
      ...prev,
      [categoryKey]: {
        ...part,
        quantity: prev[categoryKey]?.quantity || 1,
      },
    }));
    setActiveCategoryModal(null);
    setSearchQuery("");
    setNotice("");
  }

  function handleRemovePart(categoryKey) {
    setRecentChange({ slot: categoryKey });
    setSelectedParts((prev) => {
      const next = { ...prev };
      delete next[categoryKey];
      return next;
    });
  }

  function handleUpdateQuantity(categoryKey, delta) {
    setSelectedParts((prev) => {
      const current = prev[categoryKey];
      if (!current) return prev;
      const nextQty = Math.max(1, (current.quantity || 1) + delta);
      return {
        ...prev,
        [categoryKey]: { ...current, quantity: nextQty },
      };
    });
  }

  function handleResetBuild() {
    setRecentChange(null);
    setSelectedParts({});
    setNotice("Đã làm mới toàn bộ cấu hình.");
    setTimeout(() => setNotice(""), 2000);
  }

  function handleExportConfig() {
    if (normalizedPartsList.length === 0) {
      setNotice("Vui lòng chọn ít nhất 1 linh kiện trước khi xem & in báo giá.");
      setTimeout(() => setNotice(""), 2400);
      return;
    }
    setPrintPreviewOpen(true);
  }

  function handleTransferToCart() {
    if (conflicts.length) return;
    const build = Object.values(selectedParts).map((part) => ({
      product: products.find((product) => product.id === part.id) || (!apiEnabled ? part : null),
      name: part.name,
      quantity: part.quantity || 1,
    }));
    for (const { product, name, quantity } of build) {
      const inCart = cartItems.find((item) => item.product.id === product?.id)?.quantity || 0;
      if (!product || inCart + quantity > Math.min(99, product.inStock ?? 99)) {
        setNotice(`Không thể thêm ${name}. Vui lòng kiểm tra sản phẩm và tồn kho.`);
        return;
      }
    }
    if (build.length && build.every(({ product, quantity }) => addItem(product, quantity))) navigate("/cart");
  }

  // Raw pool for active category (for brand filter options)
  const rawModalPool = useMemo(() => {
    if (!activeCategoryModal) return [];
    const cat = BUILDER_CATEGORIES.find((c) => c.id === activeCategoryModal);
    let pool = products.filter((product) => matchesBuilderCategory(product, activeCategoryModal));

    if (!apiEnabled && pool.length < 3) {
      pool = [
        ...pool,
        {
          id: `${activeCategoryModal}-sample-1`,
          brand: "ASUS",
          name: `${cat?.shortLabel} ${activeCategoryModal} Pro Gaming Extreme`,
          sku: `SKU-${activeCategoryModal.toUpperCase()}-001`,
          price: cat?.defaultPrice || 3500000,
          socket: "LGA1700",
          ramSupport: "DDR5",
          warranty: cat?.defaultWarranty || "36 Tháng",
          inStock: 18,
          specs: ["Socket LGA1700", "Hỗ trợ DDR5", "Chính hãng 36 tháng"],
          image: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=240&q=80",
        },
        {
          id: `${activeCategoryModal}-sample-2`,
          brand: "MSI",
          name: `${cat?.shortLabel} ${activeCategoryModal} Elite WiFi White Edition`,
          sku: `SKU-${activeCategoryModal.toUpperCase()}-002`,
          price: (cat?.defaultPrice || 3500000) + 800000,
          socket: "LGA1700",
          ramSupport: "DDR5",
          warranty: cat?.defaultWarranty || "36 Tháng",
          inStock: 9,
          specs: ["Socket LGA1700", "Hỗ trợ DDR5", "Form ATX"],
          image: "https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=240&q=80",
        },
        {
          id: `${activeCategoryModal}-sample-3`,
          brand: "Gigabyte",
          name: `${cat?.shortLabel} ${activeCategoryModal} TUF Gaming Plus`,
          sku: `SKU-${activeCategoryModal.toUpperCase()}-003`,
          price: Math.max(1200000, (cat?.defaultPrice || 3500000) - 500000),
          socket: "LGA1700",
          ramSupport: "DDR5",
          warranty: cat?.defaultWarranty || "36 Tháng",
          inStock: 25,
          specs: ["Socket LGA1700", "Hỗ trợ DDR5", "Form M-ATX"],
          image: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=240&q=80",
        },
      ];
    }
    return pool;
  }, [activeCategoryModal, products, apiEnabled]);

  const priceCeiling = rawModalPool.reduce((highest, item) => Math.max(highest, Math.ceil(item.price / 500000) * 500000), 500000);

  const availableModalBrands = useMemo(() => {
    return Array.from(new Set(rawModalPool.map((p) => p.brand).filter(Boolean)));
  }, [rawModalPool]);

  const modalCandidates = useMemo(() => {
    const baseParts = { ...selectedParts };
    delete baseParts[activeCategoryModal];
    const errors = parts => evaluate4LayerCompatibility(parts).layers
      .flatMap(layer => layer.findings.filter(f => f.severity === "ERROR" && f.code !== "GPU_REQUIRED").map(f => f.message));
    const existing = new Set(filterCompatibleOnly ? errors(baseParts) : []);
    const terms = searchText(searchQuery).trim().split(/\s+/).filter(Boolean);
    let list = rawModalPool.filter((item) => {
      if (searchQuery) {
        const text = `${item.name} ${item.sku || ""} ${item.brand || ""} ${item.specs?.join(" ") || ""}`.toLowerCase();
        if (!terms.every(term => searchText(text).includes(term))) return false;
      }
      if (modalBrands.length > 0 && !modalBrands.includes(item.brand)) return false;
      if ((maxPriceFilter !== null && item.price > maxPriceFilter) || item.inStock === 0) return false;
      if (filterCompatibleOnly && errors({ ...baseParts, [activeCategoryModal]: item }).some(error => !existing.has(error))) return false;
      return true;
    });

    if (modalSort === "price-asc") list = [...list].sort((a, b) => a.price - b.price);
    if (modalSort === "price-desc") list = [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [rawModalPool, searchQuery, modalBrands, maxPriceFilter, modalSort, selectedParts, activeCategoryModal, filterCompatibleOnly]);

  const activeCategoryObj = BUILDER_CATEGORIES.find((c) => c.id === activeCategoryModal);

  return (
    <div className="p6-page">
      {catalogError && <p className="form-error" role="alert">{catalogError}</p>}
      <div className="p1-container">
        {/* 1. Breadcrumb */}
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span className="is-current">Xây dựng cấu hình PC</span>
        </nav>

        {/* Header Card */}
        <header className="p6-header-card">
          <div className="p6-header-left">
            <div className="p6-header-title">
              <span className="p1-title-bar" />
              <h1>XÂY DỰNG CẤU HÌNH MÁY TÍNH</h1>
            </div>
            <p className="p6-header-sub">
              Tự chọn từng linh kiện chính hãng, tự động kiểm tra tương thích Socket / RAM / nguồn PSU và báo giá tức thì.
            </p>
          </div>

          <div className="p6-header-actions">
            <button type="button" className="p6-btn-tool" onClick={handleResetBuild}>
              <span>↻</span> Làm mới
            </button>
            <button type="button" className="p6-btn-tool" onClick={handleExportConfig}>
              <span>🖨</span> Xem &amp; In báo giá
            </button>
          </div>
        </header>

        {/* 3. Main 12-Column Grid (9 Cols Parts Table + 3 Cols Sticky Summary) */}
        <div className="p6-main-grid">
          {/* Left Column (9 Cols): Component Selection Rows */}
          <section className="p6-parts-card" aria-label="Danh sách nhóm linh kiện">
            {BUILDER_CATEGORIES.map((cat, idx) => {
              const part = selectedParts[cat.id];
              const isSelected = Boolean(part && part.name);
              const lineTotal = isSelected ? (part.price || 0) * (part.quantity || 1) : 0;
              const isCatalogProduct = Boolean(part && products.some((p) => p.id === part.id));

              const availableCount = products.filter((product) => matchesBuilderCategory(product, cat.id) && product.inStock !== 0).length;

              return <Fragment key={cat.id}>
                <div
                  className={`p6-part-row ${isSelected ? "is-selected" : ""}`}
                >
                  {/* Category Name Column (~220px) */}
                  <div className="p6-part-cat-col">
                    <span className="p6-cat-num">{idx + 1}.</span>
                    <span className="p6-cat-icon"><CategoryIcon name={cat.id} /></span>
                    <strong>{cat.label}</strong>
                  </div>

                  {/* Part Content Column */}
                  <div className="p6-part-body-col">
                    {!isSelected ? (
                      <button
                        type="button"
                        className="p6-btn-select"
                        onClick={() => openCategoryModal(cat.id)}
                      >
                        <span>+</span> {catalogLoading ? "Đang tải linh kiện…" : `Chọn ${cat.shortLabel} · ${availableCount} sản phẩm`}
                      </button>
                    ) : (
                      <div className="p6-selected-item">
                        <div className="p6-item-thumb">
                          <img src={part.image} alt={part.name} />
                        </div>

                        <div className="p6-item-info">
                          {isCatalogProduct ? (
                            <Link
                              to={`/products/${part.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p6-item-name"
                            >
                              {part.name}
                            </Link>
                          ) : (
                            <span className="p6-item-name">{part.name}</span>
                          )}
                          <div className="p6-item-meta">
                            <span>Mã: {part.sku || part.id.toUpperCase()}</span>
                            <span>|</span>
                            <span>Bảo hành: {part.warranty || "36 Tháng"}</span>
                            <span>|</span>
                            <span className="p6-item-stock">● {part.inStock === 0 ? "Hết hàng" : part.inStock > 0 ? "Còn hàng" : "Kiểm tra tồn kho"}</span>
                          </div>
                        </div>

                        <div className="p6-item-right">
                          <div className="p6-qty-ctrl">
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(cat.id, -1)}
                              aria-label="Giảm số lượng"
                            >
                              −
                            </button>
                            <span>{part.quantity || 1}</span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(cat.id, 1)}
                              aria-label="Tăng số lượng"
                            >
                              +
                            </button>
                          </div>

                          <strong className="p6-item-total">{formatPrice(lineTotal)}</strong>

                          <div className="p6-item-actions">
                            {(() => {
                              const pickCount = upgradesBySlot[cat.id]?.picks?.length || 0;
                              return (
                                <button
                                  type="button"
                                  className={`p6-btn-upgrade ${pickCount > 0 ? "has-picks" : ""}`}
                                  onClick={() => setActiveUpgradeSlot(cat.id)}
                                  title={
                                    pickCount > 0
                                      ? `Có ${pickCount} đề xuất linh kiện tốt hơn — Bấm để so sánh`
                                      : "So sánh & tìm đề xuất linh kiện tốt hơn"
                                  }
                                  aria-label={`So sánh và đề xuất ${cat.shortLabel} tốt hơn`}
                                >
                                  <span>✦</span>
                                  {pickCount > 0 && <span className="p6-upgrade-count">{pickCount}</span>}
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              className="p6-btn-edit"
                              onClick={() => openCategoryModal(cat.id)}
                              title="Đổi linh kiện"
                            >
                              ✎ Đổi
                            </button>
                            <button
                              type="button"
                              className="p6-btn-remove"
                              onClick={() => handleRemovePart(cat.id)}
                              title="Xóa linh kiện"
                              aria-label="Xóa linh kiện"
                            >
                              🗑
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {cat.id === (recentChange?.slot ?? BUILDER_CATEGORIES[0].id) && (selectedCount > 0 || recentChange) && (
                  <div className={`p6-compat-box p6-row-feedback ${conflicts.length ? "is-error" : missing.length || warnings.length ? "is-warn" : "is-ok"}`}>
                    <div ref={feedbackRef} role="status">
                      <strong>Kiểm tra tương thích · {conflicts.length ? "Có xung đột" : !selectedCount ? "Chưa chọn linh kiện" : missing.length ? "Cấu hình chưa đủ" : warnings.length ? "Có lưu ý" : "Đạt chuẩn"}</strong>
                      {[...conflicts, ...warnings].map(finding => (
                        <p key={finding.message}>{finding.message} {finding.suggestion}</p>
                      ))}
                      {missing.length > 0 && <p>Còn thiếu {missing.join(", ")}.</p>}
                    </div>
                    <details>
                      <summary>Xem chi tiết 4 lớp kiểm tra</summary>
                      <CompatibilityDetails fourLayerReport={fourLayerReport} />
                    </details>
                  </div>
                )}
              </Fragment>;
            })}
          </section>

          {/* Right Column (3 Cols): Sticky Summary Card */}
          <aside className="p6-summary-col">
            <div className="p6-summary-card">
              <div className="p6-summary-kicker">TỔNG CHI PHÍ DỰ TÍNH</div>
              <div className="p6-summary-total">{formatPrice(totalCost)}</div>
              <div className="p6-summary-count">
                Đã chọn: <strong>{selectedCount}/{BUILDER_CATEGORIES.length}</strong> linh kiện
              </div>

              {/* Action CTAs */}
              <div className="p6-summary-ctas">
                <button
                  type="button"
                  className="p6-btn-cart-all"
                  onClick={handleTransferToCart}
                  disabled={totalCost === 0 || conflicts.length > 0}
                >
                  <span>🛒</span> THÊM VÀO GIỎ HÀNG
                </button>
                <div className="uc8-export-row">
                  <button
                    type="button"
                    className="uc8-btn-export"
                    onClick={() => handleDownloadExport("pdf")}
                    disabled={totalCost === 0 || Boolean(exportingFormat)}
                  >
                    {exportingFormat === "pdf" ? "Đang tạo…" : "📄 Xuất PDF"}
                  </button>
                  <button
                    type="button"
                    className="uc8-btn-export"
                    onClick={() => handleDownloadExport("excel")}
                    disabled={totalCost === 0 || Boolean(exportingFormat)}
                  >
                    {exportingFormat === "excel" ? "Đang tạo…" : "📊 Xuất Excel"}
                  </button>
                </div>
                <button
                  type="button"
                  className="p6-btn-quote"
                  onClick={handleExportConfig}
                  disabled={totalCost === 0}
                >
                  🖨 Xem &amp; In báo giá
                </button>
                <Link to="/ai-builder" className="p6-ai-shortcut">
                  ✦ Gợi ý cấu hình bằng AI →
                </Link>
              </div>
            </div>
          </aside>
        </div>

        {/* UC08: 4-Layer Compatibility Engine + Gemini API Advisor */}
        <PcBuilderInsightsPanel
          partsList={normalizedPartsList}
        />
      </div>

      {/* Modal Xem trước & In báo giá ngắn gọn (1 trang A4) */}
      <BuilderPrintQuoteModal
        open={printPreviewOpen}
        parts={normalizedPartsList}
        totalCost={totalCost}
        report={fourLayerReport}
        onClose={() => setPrintPreviewOpen(false)}
      />

      {/* Modal So sánh & Đề xuất linh kiện tốt hơn cho từng dòng */}
      {activeUpgradeSlot && selectedParts[activeUpgradeSlot] && (
        <BuilderUpgradeModal
          slot={activeUpgradeSlot}
          currentPart={selectedParts[activeUpgradeSlot]}
          slotGroup={upgradesBySlot[activeUpgradeSlot]}
          onSelectPart={handleSelectPart}
          onClose={() => setActiveUpgradeSlot(null)}
        />
      )}

      {/* 4. COMPONENT SELECTOR MODAL (max-w-1000px, 2-Column Body) */}
      {activeCategoryModal && (
        <div
          className="p6-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Chọn ${activeCategoryObj?.label}`}
          onKeyDown={event => { if (event.key === "Escape") setActiveCategoryModal(null); }}
          onClick={() => setActiveCategoryModal(null)}
        >
          <div className="p6-modal-box" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <header className="p6-modal-head">
              <h3>Chọn {activeCategoryObj?.label}</h3>
              <div className="p6-modal-search">
                <input
                  type="text"
                  autoFocus
                  placeholder={`Tìm nhanh ${activeCategoryObj?.shortLabel || "linh kiện"}, SKU...`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="p6-modal-close"
                onClick={() => setActiveCategoryModal(null)}
                aria-label="Đóng"
              >
                ×
              </button>
            </header>

            {/* Modal Body: 2 Columns */}
            <div className="p6-modal-body">
              {/* Left Filter Sidebar (~220px) */}
              <button className="p6-mobile-filters" type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
                {filtersOpen ? "Ẩn bộ lọc" : "Hiện bộ lọc linh kiện"}
              </button>
              <aside className={`p6-modal-filters ${filtersOpen ? "is-open" : ""}`}>
                <div className="p6-mf-group">
                  <strong>Tương thích</strong>
                  <label className="p5-check-row">
                    <input
                      type="checkbox"
                      checked={filterCompatibleOnly}
                      onChange={(e) => setFilterCompatibleOnly(e.target.checked)}
                    />
                    <span>Chỉ hiện linh kiện tương thích</span>
                  </label>
                </div>

                {availableModalBrands.length > 0 && (
                  <div className="p6-mf-group">
                    <strong>Hãng sản xuất</strong>
                    <div className="p6-mf-checks">
                      {availableModalBrands.map((brand) => (
                        <label key={brand} className="p5-check-row">
                          <input
                            type="checkbox"
                            checked={modalBrands.includes(brand)}
                            onChange={() =>
                              setModalBrands((prev) =>
                                prev.includes(brand)
                                  ? prev.filter((b) => b !== brand)
                                  : [...prev, brand],
                              )
                            }
                          />
                          <span>{brand}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p6-mf-group">
                  <strong>Mức giá tối đa</strong>
                  <div className="p6-mf-price-val">≤ {formatPrice(maxPriceFilter ?? priceCeiling)}</div>
                  <input
                    type="range"
                    className="p6-price-range"
                    aria-label="Giá linh kiện tối đa"
                    min={0}
                    max={priceCeiling}
                    step={500000}
                    value={maxPriceFilter ?? priceCeiling}
                    onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                  />
                  <div className="p6-mf-range-labels">
                    <span>0 ₫</span>
                    <span>{formatPrice(priceCeiling)}</span>
                  </div>
                </div>
              </aside>

              {/* Right Candidates List */}
              <div className="p6-modal-list-col">
                <div className="p6-modal-sortbar">
                  <span className="p6-modal-count">
                    Tìm thấy <strong>{modalCandidates.length}</strong> linh kiện
                  </span>
                  <div className="p6-modal-sorts">
                    {[
                      ["newest", "Mới nhất"],
                      ["price-asc", "Giá tăng dần"],
                      ["price-desc", "Giá giảm dần"],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={modalSort === key ? "is-active" : ""}
                        onClick={() => setModalSort(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p6-modal-list">
                  {modalCandidates.length > 0 ? (
                    modalCandidates.map((cand) => (
                      <article className="p6-cand-row" key={cand.id}>
                        <div className="p6-cand-img">
                          <img src={cand.image} alt={cand.name} />
                        </div>
                        <div className="p6-cand-info">
                          <h4>{cand.name}</h4>
                          <div className="p6-cand-tags">
                            {cand.brand && <span>{cand.brand}</span>}
                            {cand.socket && <span>{cand.socket}</span>}
                            {cand.ramSupport && <span>{cand.ramSupport}</span>}
                            {(cand.specs || []).slice(0, 2).map((s, idx) => (
                              <span key={idx}>{s}</span>
                            ))}
                          </div>
                        </div>
                        <div className="p6-cand-right">
                          <strong className="p6-cand-price">{formatPrice(cand.price)}</strong>
                          <button
                            type="button"
                            className="p6-cand-pick-btn"
                            onClick={() => handleSelectPart(activeCategoryModal, cand)}
                          >
                            Chọn
                          </button>
                        </div>
                      </article>
                    ))
                  ) : (
                    <div className="p6-modal-empty">
                      Không tìm thấy linh kiện phù hợp bộ lọc.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="toast" role="status">
          <span>✓</span> {notice}
        </div>
      )}
    </div>
  );
}
