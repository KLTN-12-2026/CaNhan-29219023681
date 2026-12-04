import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { products } from "@catalog/products.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import { useDialogFocus } from "../components/useDialogFocus.js";
import { request } from "../services/http.js";
import { fetchProduct, fetchCategories, fetchProducts, isApiConfigured } from "../services/api.js";

import { productFacets, searchText, catalogMatches } from "../utils/catalogFilters.js";
import "./compare-page.css";

const MAX_PRICE = Infinity;
const typeByCategory = {
  CPU: "CPU",
  Mainboard: "Mainboard",
  RAM: "RAM",
  "Card màn hình": "VGA",
  VGA: "VGA",
  SSD: "SSD",
  HDD: "HDD",
  Nguồn: "PSU",
  PSU: "PSU",
  Case: "Case",
  "Vỏ Case": "Case",
  "Tản nhiệt CPU": "Cooling",
  Cooling: "Cooling",
};
const componentTypes = Object.values(typeByCategory);

function categoryGroup(category) {
  return typeByCategory[category] || "";
}

function comparisonGroup(product) {
  return categoryGroup(product?.category) || typeByCategory[product?.type] || product?.type || product?.category || "";
}

function comparisonGroupLabel(group) {
  return {
    VGA: "Card màn hình",
    PSU: "Nguồn",
    Cooling: "Tản nhiệt CPU",
  }[group] || group;
}

function normalizeProduct(item) {
  const category = item.category || "";
  const type = item.type || category;
  const normalizedType = typeByCategory[type] || typeByCategory[category] || type;
  const wattage = item.wattage ?? item.tdp;
  return {
    ...item,
    category,
    type: normalizedType,
    sku: item.sku || item.id,
    brand: item.brand || "",
    image: item.image || "/images/catalog-placeholder.svg",
    price: Number(item.price) || 0,
    oldPrice: Number(item.oldPrice) || 0,
    rating: Number(item.rating) || 0,
    reviews: Number(item.reviews) || 0,
    inStock: Number(item.inStock) || 0,
    ramType: item.ramType || "",
    tdp: typeof wattage === "number" ? `${wattage}W` : (wattage || ""),
    specs: Array.isArray(item.specs) ? item.specs : [],
  };
}

function readCompareIds() {
  const saved = readStorage("nova-compare-ids", []);
  return Array.isArray(saved) ? [...new Set(saved.filter((id) => typeof id === "string"))].slice(0, 4) : [];
}

export function CatalogPage() {
  const { category: routeCategory } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const query = new URLSearchParams(location.search);
  const initialSearch = query.get("q") || "";

  const [keyword, setKeyword] = useState(initialSearch);
  const [appliedKeyword, setAppliedKeyword] = useState(initialSearch);
  const selectedCategorySlug = routeCategory || "";
  const [selections, setSelections] = useState({});
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState(MAX_PRICE);
  const [sort, setSort] = useState(query.get("sort") || "newest");
  const [page, setPage] = useState(1);
  const [catalog, setCatalog] = useState(() => isApiConfigured() ? [] : products.map(normalizeProduct));
  const remotePage = isApiConfigured() && !routeCategory && !appliedKeyword;
  const [metadata, setMetadata] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [categoryNames, setCategoryNames] = useState([]);
  const [savedProducts, setSavedProducts] = useState([]);
  const brandQuery = JSON.stringify(selections["Hãng sản xuất"] || []);
  const listingQuery = remotePage ? (() => {
    const params = new URLSearchParams({ browse: "true", page: String(page), pageSize: "12", sort });
    if (minPrice > 0) params.set("minPrice", String(minPrice));
    if (Number.isFinite(maxPrice)) params.set("maxPrice", String(maxPrice));
    for (const brand of JSON.parse(brandQuery)) params.append("brands", brand);
    return params.toString();
  })() : "";
  useEffect(() => {
    if (!isApiConfigured()) return;
    let active = true;
    fetchCategories().then(rows => { if (active) setCategoryNames(rows.map(r => r.name === "Vỏ Case" ? "Case" : r.name)); }).catch(() => {});
    return () => { active = false; };
  }, [attempt]);
  const [catalogLoading, setCatalogLoading] = useState(isApiConfigured);
  const [catalogError, setCatalogError] = useState("");
  const [compareIds, setCompareIds] = useState(readCompareIds);
  const [toast, setToast] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useDialogFocus(drawerOpen, () => setDrawerOpen(false));
  const [minPriceDraft, setMinPriceDraft] = useState("");
  const [maxPriceDraft, setMaxPriceDraft] = useState("");
  const [openGroups, setOpenGroups] = useState({ price: true });

  useEffect(() => {
    if (!isApiConfigured() || !compareIds.length) return;
    let active = true;
    Promise.all(compareIds.map(id => fetchProduct(id).catch(() => null))).then(items => {
      if (active) setSavedProducts(items.filter(Boolean).map(normalizeProduct));
    });
    return () => { active = false; };
  }, [compareIds]);

  function comparedItem(id) {
    return catalog.find(p => p.id === id) || savedProducts.find(p => p.id === id);
  }

  function toggleAccordion(key) {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function applyPriceInputs(event) {
    event?.preventDefault();
    const parsedMin = Math.max(0, Number(String(minPriceDraft).replace(/\D/g, "")) || 0);
    const parsedMax = maxPriceDraft.trim() ? Number(String(maxPriceDraft).replace(/\D/g, "")) : MAX_PRICE;
    setMinPrice(Math.min(parsedMin, parsedMax));
    setMaxPrice(Math.max(parsedMin, parsedMax));
    setPage(1);
  }

  function selectQuickPrice(minVal, maxVal) {
    if (minPrice === minVal && maxPrice === maxVal) {
      setMinPrice(0);
      setMaxPrice(MAX_PRICE);
      setMinPriceDraft("");
      setMaxPriceDraft("");
    } else {
      setMinPrice(minVal);
      setMaxPrice(maxVal);
      setMinPriceDraft(minVal > 0 ? String(minVal) : "");
      setMaxPriceDraft(maxVal < MAX_PRICE ? String(maxVal) : "");
    }
    setPage(1);
  }

  useEffect(() => {
    setSelections({});
    setMinPrice(0);
    setMaxPrice(MAX_PRICE);
    setMinPriceDraft("");
    setMaxPriceDraft("");
    setPage(1);
  }, [routeCategory]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const limit = Number(params.get("maxPrice"));
    setMaxPrice(limit > 0 ? Math.min(limit, MAX_PRICE) : MAX_PRICE);
    setMaxPriceDraft(limit > 0 ? String(Math.min(limit, MAX_PRICE)) : "");
    const q = params.get("q") || "";
    setKeyword(q);
    setAppliedKeyword(q);
    setSelections({});
    setPage(1);
  }, [location.search, routeCategory]);

  useEffect(() => {
    if (!isApiConfigured()) {
      setCatalog(products.map(normalizeProduct));
      setCatalogError("");
      setCatalogLoading(false);
      return;
    }
    let active = true;
    setCatalogLoading(true);
    setCatalogError("");
    const category = routeCategory;
    const load = listingQuery ? request("/products?" + listingQuery) : fetchProducts({ category, search: appliedKeyword });
    load
      .then((result) => {
        if (active) {
          setMetadata(listingQuery ? result : null);
          setCatalog(result.items.map((item) => {
            const fallback = products.find((product) => product.id === item.id) || {};
            return normalizeProduct({ ...fallback, ...item });
          }));
        }
      })
      .catch((error) => {
        if (active) {
          setCatalog([]);
          setCatalogError(error.message || "Không thể tải sản phẩm từ máy chủ.");
        }
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => { active = false; };
  }, [attempt, routeCategory, appliedKeyword, listingQuery]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  function toggleOption(label, value) {
    setPage(1);
    setSelections(current => {
      const values = current[label] || [];
      return { ...current, [label]: values.includes(value) ? values.filter(item => item !== value) : [...values, value] };
    });
  }

  function toggleCompare(productId) {
    const product = catalog.find((item) => item.id === productId);
    setCompareIds((current) => {
      let next;
      if (current.includes(productId)) {
        next = current.filter((id) => id !== productId);
      } else {
        if (current.length >= 4) {
          setToast("Chỉ có thể chọn tối đa 4 sản phẩm để so sánh.");
          return current;
        }
        const selectedProduct = current
          .map(comparedItem)
          .find(Boolean);
        if (selectedProduct && product && comparisonGroup(product) !== comparisonGroup(selectedProduct)) {
          setToast(`Chỉ có thể so sánh cùng loại: ${comparisonGroupLabel(comparisonGroup(selectedProduct))}.`);
          return current;
        }
        next = [...current, productId];
      }
      writeStorage("nova-compare-ids", next);
      return next;
    });
  }

  function clearCompare() {
    writeStorage("nova-compare-ids", []);
    setCompareIds([]);
  }

  function clearAllFilters() {
    setKeyword("");
    setAppliedKeyword("");
    setSelections({});
    setMinPrice(0);
    setMaxPrice(MAX_PRICE);
    setMinPriceDraft("");
    setMaxPriceDraft("");
    setPage(1);
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    setAppliedKeyword(keyword.trim());
    setSelections({});
    setPage(1);
  }

  const scoped = useMemo(() => catalog.filter(product => {
    if (!selectedCategorySlug) return true;
    if (selectedCategorySlug === "Linh kiện PC") return componentTypes.includes(product.type);
    const type = categoryGroup(selectedCategorySlug);
    return type ? product.type === type : product.category === selectedCategorySlug;
  }), [catalog, selectedCategorySlug]);

  const categories = useMemo(() => [...new Set([...categoryNames, ...catalog.map(product => {
    if (product.type === "Case") return "Case";
    if (product.type === "HDD") return "HDD";
    return product.category;
  })])].filter(Boolean).sort((a, b) => a.localeCompare(b, "vi")), [catalog, categoryNames]);

  const rows = useMemo(() => {
    const terms = searchText(appliedKeyword).split(/\s+/).filter(Boolean);
    return scoped.filter(product => catalogMatches(product, terms)).map(product => ({
      product,
      facets: { "Hãng sản xuất": product.brand ? [product.brand] : [], ...productFacets(product) },
    }));
  }, [scoped, appliedKeyword]);

  const { filters: localFilters, results } = useMemo(() => {
    const singleType = new Set(rows.map(row => row.product.type)).size === 1;
    const labels = [...new Set(rows.flatMap(row => Object.keys(row.facets)))].filter(label =>
      label === "Hãng sản xuất" || singleType);
    function matches(row, except) {
      return row.product.price >= minPrice && row.product.price <= maxPrice &&
        labels.every(label => label === except || !selections[label]?.length ||
          selections[label].some(value => row.facets[label]?.includes(value)));
    }

    const filters = labels.map(label => {
      const counts = new Map();
      for (const row of rows) {
        const eligible = matches(row, label);
        for (const value of row.facets[label] || []) {
          counts.set(value, (counts.get(value) || 0) + Number(eligible));
        }
      }
      return { label, options: [...counts].sort(([a], [b]) => a.localeCompare(b, "vi", { numeric: true })) };
    }).filter(filter => filter.options.length);

    const results = rows.filter(row => matches(row)).map(row => row.product);
    if (sort === "bestseller") results.sort((a, b) => (b.soldQuantity || 0) - (a.soldQuantity || 0));
    if (sort === "price-asc") results.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") results.sort((a, b) => b.price - a.price);

    return { filters, results };
  }, [rows, selections, minPrice, maxPrice, sort]);

  const filters = remotePage ? [{ label: "Hãng sản xuất", options: (metadata?.facets?.brandCounts || []).map(b => [b.value, b.count]) }] : localFilters;
  const resultCount = remotePage ? (metadata?.total || 0) : results.length;
  const activeChips = Object.entries(selections).flatMap(([label, values]) => values.map(value => ({
    key: label + value, label: label + " · " + value, onRemove: () => toggleOption(label, value),
  })));
  if (minPrice > 0 || maxPrice < MAX_PRICE) {
    activeChips.push({
      key: "price-range",
      label: maxPrice === MAX_PRICE ? `Từ ${formatPrice(minPrice)}` : `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`,
      onRemove: () => {
        setMinPrice(0);
        setMaxPrice(MAX_PRICE);
        setMinPriceDraft("");
        setMaxPriceDraft("");
      },
    });
  }

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(resultCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedResults = remotePage ? catalog : results.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const comparedProducts = compareIds
    .map(comparedItem)
    .filter(Boolean);

  const pageHeading = appliedKeyword
    ? `Kết quả tìm kiếm: "${appliedKeyword}"`
    : selectedCategorySlug || "Tất cả sản phẩm & Linh kiện PC";

  const prices = remotePage ? metadata?.facets?.pricePoints || [] : scoped.map(product => product.price);
  const priceCeiling = prices.reduce((highest, price) => Math.max(highest, price), 0);
  const thresholds = priceCeiling <= 5000000 ? [0.5, 1, 2] : priceCeiling <= 15000000 ? [1, 3, 5] : [5, 15, 30];
  const bounds = [0, ...thresholds.map(millions => millions * 1000000), MAX_PRICE];
  const shortPrice = value => (value / 1000000).toLocaleString("vi") + " triệu";
  const pricePresets = bounds.slice(1).map((end, index) => {
    const min = bounds[index];
    const max = end === MAX_PRICE ? end : end - 1;
    const label = min === 0 ? "Dưới " + shortPrice(end) :
      end === MAX_PRICE ? "Từ " + shortPrice(min) : shortPrice(min) + " – dưới " + shortPrice(end);
    return { min, max, label };
  }).filter(range => prices.some(price => price >= range.min && price <= range.max));
  const quickFilter = filters.find(filter => filter.label !== "Hãng sản xuất") || filters[0];

  const filterSidebarContent = (
    <>
      <div className="p5-filter-head">
        <div className="p5-filter-head-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D70018" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <h2>BỘ LỌC SẢN PHẨM</h2>
        </div>
        {activeChips.length > 0 && (
          <button
            type="button"
            className="p5-clear-link"
            onClick={() => {
              clearAllFilters();
              setMinPriceDraft("");
              setMaxPriceDraft("");
            }}
          >
            Xóa tất cả
          </button>
        )}
      </div>

      <div className="p5-accordion">
        <label className="p5-accordion-body" style={{ display: "grid", gap: 8 }}>
          <strong>Danh mục sản phẩm</strong>
          <select value={selectedCategorySlug} onChange={event => {
            const value = event.target.value;
            navigate((value ? "/category/" + encodeURIComponent(value) : "/products") + location.search);
          }}>
            <option value="">Tất cả sản phẩm</option>
            {selectedCategorySlug && !categories.includes(selectedCategorySlug) && <option>{selectedCategorySlug}</option>}
            {categories.map(category => <option key={category}>{category}</option>)}
          </select>
        </label>
      </div>
      {/* Accordion 1: Khoảng giá */}
      <div className="p5-accordion">
        <button
          type="button"
          className={`p5-accordion-trigger ${openGroups.price ? "is-open" : ""}`}
          onClick={() => toggleAccordion("price")}
        >
          <span>Khoảng giá</span>
          <i>▾</i>
        </button>
        {openGroups.price && (
          <div className="p5-accordion-body">
            <div className="p5-price-presets">
              {pricePresets.map((preset) => {
                const active = minPrice === preset.min && maxPrice === preset.max;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={`p5-price-preset-btn ${active ? "is-active" : ""}`}
                    onClick={() => selectQuickPrice(preset.min, preset.max)}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <form className="p5-price-form" onSubmit={applyPriceInputs}>
              <div className="p5-price-inputs">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Từ (đ)"
                  value={minPriceDraft}
                  onChange={(e) => setMinPriceDraft(e.target.value)}
                  aria-label="Giá tối thiểu"
                />
                <span>–</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Đến (đ)"
                  value={maxPriceDraft}
                  onChange={(e) => setMaxPriceDraft(e.target.value)}
                  aria-label="Giá tối đa"
                />
              </div>
              <button type="submit" className="p5-price-apply-btn">
                Áp dụng
              </button>
            </form>
          </div>
        )}
      </div>

      {filters.map(({ label, options }) => {
        const open = openGroups[label] !== false;
        return <div key={label} className="p5-accordion">
          <button type="button" aria-expanded={open} className={`p5-accordion-trigger ${open ? "is-open" : ""}`}
            onClick={() => setOpenGroups(current => ({ ...current, [label]: !open }))}>
            <span>{label}</span><i aria-hidden="true">▾</i>
          </button>
          {open && <div className="p5-accordion-body p5-scroll-list">
            {options.map(([value, count]) => {
              const checked = selections[label]?.includes(value) || false;
              return <label key={value} className="p5-check-row">
                <input type="checkbox" checked={checked} disabled={!checked && count === 0}
                  onChange={() => toggleOption(label, value)} />
                <span>{value} ({count})</span>
              </label>;
            })}
          </div>}
        </div>;
      })}
    </>
  );

  return (
    <div className="p5-page">
      <div className="p1-container">
        {/* 1. Breadcrumb */}
        <nav className="p4-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/products">Sản phẩm</Link>
          {(selectedCategorySlug || appliedKeyword) && (
            <>
              <span>/</span>
              <span className="is-current">{selectedCategorySlug || `Tìm kiếm: "${appliedKeyword}"`}</span>
            </>
          )}
        </nav>

        {/* Category Header Card + Quick Filter Pills */}
        <section className="p5-header-card">
          <div className="p5-header-top">
            <div className="p5-header-title">
              <span className="p1-title-bar" />
              <h1>{pageHeading}</h1>
              <span className="p5-header-count">({resultCount} sản phẩm)</span>
            </div>

            <form className="p5-inline-search" onSubmit={handleSearchSubmit}>
              <input
                type="text"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="Lọc nhanh theo tên, SKU..."
                aria-label="Lọc nhanh theo tên, SKU"
              />
              <button type="submit" aria-label="Tìm kiếm">⌕</button>
            </form>
          </div>

          {quickFilter && <div className="p5-quick-pills-row" aria-label={quickFilter.label}>
            <strong>{quickFilter.label}</strong>
            {quickFilter.options.filter(([, count]) => count > 0).slice(0, 6).map(([value]) => {
              const active = selections[quickFilter.label]?.includes(value) || false;
              return <button key={value} type="button" aria-pressed={active}
                className={`p5-quick-pill ${active ? "is-active" : ""}`}
                onClick={() => toggleOption(quickFilter.label, value)}>{value}</button>;
            })}
          </div>}
        </section>

        {/* 2. Main 2-Column Layout (3 cols Sidebar / 9 cols Main) */}
        <div className="p5-main-grid">
          {/* Desktop Sidebar */}
          <aside className="p5-sidebar" aria-label="Bộ lọc sản phẩm">
            {filterSidebarContent}
          </aside>

          {/* Right Column */}
          <section className="p5-content-col">
            {/* Active Filters Bar (only when >= 1 filter applied) */}
            {activeChips.length > 0 && (
              <div className="p5-active-bar">
                <span className="p5-active-label">Đang lọc:</span>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="p5-active-tag"
                    onClick={chip.onRemove}
                  >
                    <span>{chip.label}</span>
                    <i>×</i>
                  </button>
                ))}
                <button
                  type="button"
                  className="p5-active-clear"
                  onClick={() => {
                    clearAllFilters();
                    setMinPriceDraft("");
                    setMaxPriceDraft("");
                  }}
                >
                  Xóa tất cả
                </button>
              </div>
            )}

            {/* Sort Bar */}
            <div className="p5-sort-bar">
              <div className="p5-sort-left">
                <button
                  type="button"
                  className="p5-mobile-filter-btn"
                  onClick={() => setDrawerOpen(true)}
                >
                  <span>☰ Bộ lọc</span>
                  {activeChips.length > 0 && (
                    <i className="p5-filter-count-badge">{activeChips.length}</i>
                  )}
                </button>
                <span className="p5-sort-label">Sắp xếp theo:</span>
                <div className="p5-sort-pills">
                  {[
                    ["newest", "Mới nhất"],
                    ["bestseller", "Bán chạy"],
                    ["price-asc", "Giá thấp đến cao"],
                    ["price-desc", "Giá cao đến thấp"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`p5-sort-pill ${sort === key ? "is-active" : ""}`}
                      onClick={() => {
                        setSort(key);
                        setPage(1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <small className="p5-sort-total">
                Hiển thị {paginatedResults.length} / {resultCount}
              </small>
            </div>

            {catalogError && (
              <div className="api-notice" role="status" style={{ marginBottom: "12px" }}>
                {catalogError} <button type="button" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>
              </div>
            )}

            {/* Product Grid (4 cols Desktop, 3 Tablet, 2 Mobile) */}
            {catalogError ? null : catalogLoading ? (
              <div className="p5-empty-state" role="status">
                <strong>Đang tải danh sách sản phẩm…</strong>
              </div>
            ) : paginatedResults.length > 0 ? (
              <>
                <div className="p5-product-grid">
                  {paginatedResults.map((product) => {
                    const isCompared = compareIds.includes(product.id);
                    const selectedProduct = compareIds
                      .map(comparedItem)
                      .find(Boolean);
                    const isIncompatible = !isCompared &&
                      selectedProduct &&
                      comparisonGroup(product) !== comparisonGroup(selectedProduct);
                    return (
                      <div className="p5-card-wrap" key={product.id}>
                        <ProductCard product={product} onAdded={setToast} />
                        <button
                          type="button"
                          className={`p5-compare-btn ${isCompared ? "is-selected" : ""} ${isIncompatible ? "is-disabled" : ""}`}
                          onClick={() => toggleCompare(product.id)}
                          disabled={isIncompatible}
                          title={isIncompatible
                            ? `Chỉ so sánh cùng loại với ${comparisonGroupLabel(comparisonGroup(selectedProduct))}`
                            : undefined}
                        >
                          {isCompared ? "✓ Đã chọn so sánh" : isIncompatible ? "🔒 Khác loại" : "+ So sánh"}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* 5. Pagination */}
                <div className="p5-pagination" role="navigation" aria-label="Phân trang">
                  <button
                    type="button"
                    className="p5-page-btn"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Trang trước"
                  >
                    ‹
                  </button>
                  {Array.from({ length: totalPages }, (_, index) => index + 1).filter(num => num === 1 || num === totalPages || Math.abs(num - currentPage) <= 2).map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`p5-page-btn ${currentPage === num ? "is-active" : ""}`}
                      onClick={() => setPage(num)}
                    >
                      {num}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="p5-page-btn"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Trang tiếp theo"
                  >
                    ›
                  </button>
                </div>
              </>
            ) : (
              /* Empty State */
              <div className="p5-empty-state">
                <div className="p5-empty-icon" aria-hidden="true">⌕</div>
                <strong>Không tìm thấy sản phẩm phù hợp với tiêu chí lọc</strong>
                <p>Hãy thử điều chỉnh khoảng giá, chọn lại thương hiệu hoặc xóa bộ lọc để xem toàn bộ sản phẩm.</p>
                <button
                  type="button"
                  className="p5-empty-reset-btn"
                  onClick={() => {
                    clearAllFilters();
                    setMinPriceDraft("");
                    setMaxPriceDraft("");
                  }}
                >
                  Xóa bộ lọc
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Offcanvas Filter Drawer */}
      {drawerOpen && (
        <div
          ref={drawer} tabIndex={-1} aria-label="Bộ lọc sản phẩm"
          className="p5-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setDrawerOpen(false)}
        >
          <div className="p5-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="p5-drawer-body">{filterSidebarContent}</div>
            <div className="p5-drawer-footer">
              <button
                type="button"
                className="p5-drawer-apply"
                onClick={() => setDrawerOpen(false)}
              >
                Xem {resultCount} kết quả
              </button>
            </div>
          </div>
        </div>
      )}

      {comparedProducts.length > 0 && (
        <aside className="compare-dock" aria-label="Thanh so sánh sản phẩm">
          <div className="compare-dock-info">
            <small>So sánh sản phẩm</small>
            <strong>Đã chọn so sánh: ({comparedProducts.length}/4) sản phẩm</strong>
            <span>Chọn 2–4 sản phẩm cùng loại để đối chiếu thông số kỹ thuật</span>
          </div>

          <div className="compare-dock-slots">
            {[0, 1, 2, 3].map((slotIndex) => {
              const item = comparedProducts[slotIndex];
              if (!item) {
                return (
                  <div className="compare-slot is-empty" key={slotIndex}>
                    <span>+ Thêm sản phẩm để so sánh</span>
                  </div>
                );
              }
              return (
                <div className="compare-slot" key={item.id}>
                  <button
                    type="button"
                    className="compare-slot-remove"
                    aria-label={`Bỏ ${item.name} khỏi danh sách so sánh`}
                    onClick={() => toggleCompare(item.id)}
                  >
                    ×
                  </button>
                  <img src={item.image} alt={item.name} />
                  <strong>{item.name}</strong>
                  <small>{item.sku || item.id.toUpperCase()}</small>
                </div>
              );
            })}
          </div>

          <div className="compare-dock-actions">
            <button type="button" className="compare-clear-link" onClick={clearCompare}>
              Xóa tất cả
            </button>
            <button
              type="button"
              className="compare-go-btn"
              onClick={() => navigate("/compare")}
            >
              SO SÁNH NGAY ({comparedProducts.length})
            </button>
          </div>
        </aside>
      )}

      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </div>
  );
}

export function ComparePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addItem } = useCart();
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [allCatalog, setAllCatalog] = useState(() => isApiConfigured() ? [] : products.map(normalizeProduct));
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [loadingCatalog, setLoadingCatalog] = useState(isApiConfigured());
  const [addSearch, setAddSearch] = useState("");
  const [showAddPicker, setShowAddPicker] = useState(false);

  const [compareIds, setCompareIds] = useState(() => {
    const fromUrl = (searchParams.get("ids") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (fromUrl.length > 0) {
      writeStorage("nova-compare-ids", fromUrl.slice(0, 4));
      return fromUrl.slice(0, 4);
    }
    const saved = readCompareIds();
    return saved.length > 0 ? saved : [];
  });

  useEffect(() => {
    if (!isApiConfigured()) {
      setLoadingCatalog(false);
      return undefined;
    }
    let active = true;
    setLoadError("");
    setLoadingCatalog(true);
    fetchProducts({ pageSize: 500 })
      .then((res) => {
        if (active) setAllCatalog(res.items.map(normalizeProduct));
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const comparedProducts = useMemo(() => {
    const matched = compareIds
      .map((id) => allCatalog.find((p) => p.id === id))
      .filter(Boolean);
    return matched;
  }, [compareIds, allCatalog]);

  useEffect(() => {
    if (loadingCatalog || loadError) return;
    const availableIds = new Set(allCatalog.map((product) => product.id));
    const availableProducts = compareIds
      .filter((id) => availableIds.has(id))
      .map((id) => allCatalog.find((product) => product.id === id))
      .filter(Boolean);
    const firstGroup = comparisonGroup(availableProducts[0]);
    const validIds = availableProducts
      .filter((product) => comparisonGroup(product) === firstGroup)
      .slice(0, 4)
      .map((product) => product.id);
    if (validIds.length !== compareIds.length) {
      writeStorage("nova-compare-ids", validIds);
      setCompareIds(validIds);
    }
  }, [allCatalog, compareIds, loadingCatalog, loadError]);

  const pickerCandidates = useMemo(() => {
    const chosen = new Set(comparedProducts.map((p) => p.id));
    const terms = searchText(addSearch).split(/\s+/).filter(Boolean);
    return allCatalog
      .filter((p) => !chosen.has(p.id))
      .filter(p => catalogMatches(p, terms))
      .sort((a, b) => a.name.localeCompare(b.name))
      .reduce(
        (groups, product) => {
          const matches = comparedProducts.length === 0 ||
            comparisonGroup(product) === comparisonGroup(comparedProducts[0]);
          groups[matches ? 0 : 1].push(product);
          return groups;
        },
        [[], []],
      )
      .flatMap((group, index) => group.slice(0, comparedProducts.length > 0 && index === 1 ? 4 : 8));
  }, [allCatalog, comparedProducts, addSearch]);

  function addComparedProduct(productId) {
    const product = allCatalog.find((item) => item.id === productId);
    const base = compareIds;
    if (!product || base.includes(productId) || base.length >= 4) return;
    const selectedProduct = base
      .map((id) => allCatalog.find((item) => item.id === id))
      .find(Boolean);
    if (selectedProduct && comparisonGroup(product) !== comparisonGroup(selectedProduct)) return;
    const next = [...base, productId];
    writeStorage("nova-compare-ids", next);
    setCompareIds(next);
    setAddSearch("");
    setShowAddPicker(false);
  }

  function removeComparedProduct(productId) {
    const next = compareIds.filter((id) => id !== productId);
    writeStorage("nova-compare-ids", next);
    setCompareIds(next);
  }

  function clearComparedProducts() {
    writeStorage("nova-compare-ids", []);
    setCompareIds([]);
  }

  function buyNow(product) {
    if (addItem(product)) navigate("/cart");
  }

  function findWinnerIndices(scores, mode = "max") {
    if (comparedProducts.length < 2) return new Set();
    const valid = scores.filter((v) => typeof v === "number" && Number.isFinite(v));
    if (valid.length < 2) return new Set();
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    if (min === max) return new Set();
    const target = mode === "min" ? min : max;
    const winners = new Set();
    scores.forEach((v, idx) => {
      if (v === target) winners.add(idx);
    });
    return winners;
  }

  const validPrices = comparedProducts.map((p) => Number(p.price) || 0).filter((v) => v > 0);
  const minPrice = validPrices.length >= 2 ? Math.min(...validPrices) : 0;
  const maxPrice = validPrices.length >= 2 ? Math.max(...validPrices) : 0;
  const priceSpreadRatio = minPrice > 0 ? (maxPrice - minPrice) / minPrice : 0;
  // <= 15% price difference -> same price tier (compare raw specs directly)
  // > 15% price difference  -> different price tiers (highlight value-per-VND / P/P!)
  const isSimilarPriceBand = comparedProducts.length >= 2 && priceSpreadRatio <= 0.15;

  function findValueWinners(rawScores, mode = "max", scaleByPrice = true) {
    if (comparedProducts.length < 2) return { winners: new Set(), rawLeaders: new Set() };
    const rawLeaders = findWinnerIndices(rawScores, mode);
    if (isSimilarPriceBand || !scaleByPrice) {
      return { winners: rawLeaders, rawLeaders: new Set() };
    }
    // Performance-per-million-VNĐ (P/P): higher raw/price wins for "max"; for "min" (e.g. CL/TDP), lower raw*price wins
    const ppScores = rawScores.map((val, idx) => {
      const priceM = (Number(comparedProducts[idx]?.price) || 0) / 1_000_000;
      if (typeof val !== "number" || !Number.isFinite(val) || priceM <= 0) return null;
      return mode === "max" ? val / priceM : val * priceM;
    });
    const winners = findWinnerIndices(ppScores, mode);
    // Keep rawLeaders only for products that didn't win P/P (so users see both "Đáng tiền nhất" & "Mạnh nhất")
    const onlyRaw = new Set([...rawLeaders].filter((i) => !winners.has(i)));
    return { winners, rawLeaders: onlyRaw };
  }

  function parseSpecMetric(text) {
    if (!text || text === "—") return null;
    const s = String(text);
    const cl = s.match(/\bCL\s*(\d+)/i);
    if (cl) return { kind: "cl", value: Number(cl[1]), mode: "min", badge: "Độ trễ thấp hơn", ppBadge: "Độ trễ / giá tốt nhất" };
    const cores = s.match(/(\d+)\s*C\s*\/\s*(\d+)\s*T/i);
    if (cores) return { kind: "cores", value: Number(cores[1]) + Number(cores[2]) * 0.5, mode: "max", badge: "Nhiều nhân/luồng hơn", ppBadge: "Nhân/luồng trên giá tốt nhất" };
    const mbs = s.match(/(\d+(?:\.\d+)?)\s*MB\/s/i);
    if (mbs) return { kind: "speed", value: Number(mbs[1]), mode: "max", badge: "Tốc độ nhanh hơn", ppBadge: "Tốc độ / giá tốt nhất" };
    const ghz = s.match(/(\d+(?:\.\d+)?)\s*GHz/i);
    if (ghz) return { kind: "clock", value: Number(ghz[1]) * 1000, mode: "max", badge: "Xung nhịp cao hơn", ppBadge: "Xung nhịp / giá tốt nhất" };
    const mhz = s.match(/(\d+(?:\.\d+)?)\s*MHz/i);
    if (mhz) return { kind: "clock", value: Number(mhz[1]), mode: "max", badge: "Bus cao hơn", ppBadge: "Bus / giá tốt nhất" };
    const tb = s.match(/(\d+(?:\.\d+)?)\s*TB/i);
    if (tb) return { kind: "cap", value: Number(tb[1]) * 1024, mode: "max", badge: "Dung lượng lớn hơn", ppBadge: "Giá/GB tốt nhất" };
    const gb = s.match(/(\d+(?:\.\d+)?)\s*GB/i);
    if (gb) return { kind: "cap", value: Number(gb[1]), mode: "max", badge: "Dung lượng lớn hơn", ppBadge: "Giá/GB tốt nhất" };
    const mm = s.match(/(\d+)\s*mm/i);
    if (mm) return { kind: "size", value: Number(mm[1]), mode: "max", badge: "Hỗ trợ rộng hơn", ppBadge: "Không gian / giá tốt nhất" };
    const watts = s.match(/(\d+)\s*W\b/i);
    if (watts) {
      const isTdp = /tdp/i.test(s) && !/max\s*tdp/i.test(s);
      return {
        kind: isTdp ? "tdp" : "power",
        value: Number(watts[1]),
        mode: isTdp ? "min" : "max",
        badge: isTdp ? "Tiết kiệm điện hơn" : "Công suất cao hơn",
        ppBadge: isTdp ? "Tiết kiệm điện / giá tốt" : "Giá/Watt tốt nhất",
      };
    }
    return null;
  }

  function ramGenScore(ramType) {
    const s = String(ramType || "").toUpperCase();
    if (s.includes("DDR5") && !s.includes("DDR4")) return 5;
    if (s.includes("DDR5") && s.includes("DDR4")) return 4.5;
    if (s.includes("DDR4")) return 4;
    if (s.includes("DDR3")) return 3;
    return null;
  }

  const isHigherWattBetter = comparedProducts.some((p) => {
    const c = `${p.category || ""} ${p.type || ""}`.toLowerCase();
    return c.includes("nguồn") || c.includes("psu") || c.includes("tản nhiệt") || c.includes("cool");
  });

  const generalRows = [
    {
      label: "Giá bán",
      values: comparedProducts.map((p) => formatPrice(p.price)),
      winners: findWinnerIndices(comparedProducts.map((p) => (p.price > 0 ? p.price : null)), "min"),
      rawLeaders: new Set(),
      winBadge: isSimilarPriceBand ? "Giá mềm hơn" : "Tiết kiệm chi phí nhất",
    },
    {
      label: "Danh mục",
      values: comparedProducts.map((p) => p.category || "—"),
      winners: new Set(),
      rawLeaders: new Set(),
    },
    {
      label: "Thương hiệu / Hãng sản xuất",
      values: comparedProducts.map((p) => p.brand || "Chính hãng"),
      winners: new Set(),
      rawLeaders: new Set(),
    },
    {
      label: "Tình trạng tồn kho",
      values: comparedProducts.map((p) => (p.inStock > 0 ? `Còn hàng (${p.inStock})` : "Tạm hết hàng")),
      winners: new Set(),
      rawLeaders: new Set(),
    },
    {
      label: "Đánh giá",
      values: comparedProducts.map((p) => (p.rating ? `${p.rating} ★ (${p.reviews || 0} đánh giá)` : "—")),
      winners: findWinnerIndices(comparedProducts.map((p) => (p.rating ? Number(p.rating) : null)), "max"),
      rawLeaders: new Set(),
      winBadge: "Đánh giá cao nhất",
    },
    {
      label: "Bảo hành",
      values: comparedProducts.map((p) => p.warranty || "36 tháng chính hãng"),
      winners: new Set(),
      rawLeaders: new Set(),
    },
  ];

  const maxSpecCount = Math.min(
    4,
    Math.max(0, ...comparedProducts.map((p) => (Array.isArray(p.specs) ? p.specs.length : 0))),
  );

  const dynamicSpecRows = Array.from({ length: maxSpecCount }, (_, i) => {
    const values = comparedProducts.map((p) => p.specs?.[i] || "—");
    const metrics = values.map(parseSpecMetric);
    const firstValid = metrics.find(Boolean);
    const sameKind = firstValid && metrics.filter(Boolean).every((m) => m.kind === firstValid.kind);
    const res = sameKind
      ? findValueWinners(metrics.map((m) => (m ? m.value : null)), firstValid.mode, true)
      : { winners: new Set(), rawLeaders: new Set() };
    return {
      label: `Thông số nổi bật #${i + 1}`,
      values,
      winners: res.winners,
      rawLeaders: res.rawLeaders,
      winBadge: sameKind ? (isSimilarPriceBand ? firstValid.badge : firstValid.ppBadge) : "",
      rawBadge: sameKind ? firstValid.badge : "",
    };
  });

  const ramEval = findValueWinners(comparedProducts.map((p) => ramGenScore(p.ramType)), "max", false);
  const wattEval = findValueWinners(
    comparedProducts.map((p) => (p.wattage ? Number(p.wattage) : null)),
    isHigherWattBetter ? "max" : "min",
    true,
  );

  const technicalRows = [
    {
      label: "Socket",
      values: comparedProducts.map((p) => p.socket || "—"),
      winners: new Set(),
      rawLeaders: new Set(),
    },
    {
      label: "Chuẩn RAM hỗ trợ",
      values: comparedProducts.map((p) => p.ramType || "—"),
      winners: ramEval.winners,
      rawLeaders: ramEval.rawLeaders,
      winBadge: "Thế hệ mới hơn",
    },
    {
      label: "Công suất / TDP",
      values: comparedProducts.map((p) => (p.wattage ? `${p.wattage}W` : p.tdp || "—")),
      winners: wattEval.winners,
      rawLeaders: wattEval.rawLeaders,
      winBadge: isHigherWattBetter
        ? (isSimilarPriceBand ? "Công suất cao hơn" : "Giá/Watt tốt nhất")
        : (isSimilarPriceBand ? "Tiết kiệm điện hơn" : "Tối ưu điện/giá"),
      rawBadge: isHigherWattBetter ? "Công suất cao nhất" : "TDP thấp nhất",
    },
    ...dynamicSpecRows,
    {
      label: "Mô tả tóm tắt",
      values: comparedProducts.map((p) => p.description || "—"),
      winners: new Set(),
      rawLeaders: new Set(),
    },
  ].filter((row) => row.values.some((v) => v && v !== "—"));

  // Count total winning advantages per product
  const winCounts = comparedProducts.map((_, idx) =>
    [...generalRows, ...technicalRows].reduce((acc, row) => acc + (row.winners?.has(idx) ? 1 : 0), 0),
  );
  const maxWinCount = winCounts.length >= 2 ? Math.max(...winCounts) : 0;
  const hasTopLeader = maxWinCount > 0 && winCounts.filter((c) => c === maxWinCount).length < winCounts.length;

  function isDifferentRow(values) {
    return new Set(values).size > 1;
  }

  const visibleGeneralRows = onlyDifferences
    ? generalRows.filter((row) => isDifferentRow(row.values))
    : generalRows;
  const visibleTechnicalRows = onlyDifferences
    ? technicalRows.filter((row) => isDifferentRow(row.values))
    : technicalRows;

  return (
    <div className="container page-wrap compare-page">
      <div className="breadcrumbs catalog-breadcrumbs">
        <Link to="/">Trang chủ</Link>
        <span>&gt;</span>
        <span>So sánh sản phẩm</span>
      </div>

      <div className="compare-page-header">
        <div>
          <h1>So sánh sản phẩm</h1>
          <p>Đặt thông số, giá bán và tình trạng hàng cạnh nhau để chọn linh kiện phù hợp.</p>
        </div>
        <div className="compare-header-actions">
          {comparedProducts.length < 4 && (
            <button
              type="button"
              className="compare-add-button"
              onClick={() => setShowAddPicker((v) => !v)}
            >
              {showAddPicker ? "Đóng bộ chọn" : "+ Thêm sản phẩm"}
              <span>{comparedProducts.length}/4</span>
            </button>
          )}
          <Link to="/products" className="compare-back-button">
            Quay lại danh sách
          </Link>
        </div>
      </div>

      {showAddPicker && comparedProducts.length < 4 && (
        <section className="compare-picker" aria-label="Thêm sản phẩm để so sánh">
          {comparedProducts.length > 0 && (
            <p className="compare-picker-rule">
              Đang so sánh <strong>{comparisonGroupLabel(comparisonGroup(comparedProducts[0]))}</strong>.
              Sản phẩm khác loại đã khóa.
            </p>
          )}
          <div className="compare-picker-toolbar">
            <input
              type="search"
              value={addSearch}
              onChange={(e) => setAddSearch(e.target.value)}
              autoFocus
              placeholder="Tìm tên sản phẩm, mã model (VD: RTX 4060, i7-14700K, B760)..."
            />
            <button
              type="button"
              onClick={() => setShowAddPicker(false)}
            >
              Đóng
            </button>
          </div>
          <div className="compare-picker-grid">
            {pickerCandidates.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => addComparedProduct(item.id)}
                className={`compare-picker-item ${
                  comparedProducts.length > 0 &&
                  comparisonGroup(item) !== comparisonGroup(comparedProducts[0])
                    ? "is-incompatible"
                    : ""
                }`}
                disabled={
                  comparedProducts.length > 0 &&
                  comparisonGroup(item) !== comparisonGroup(comparedProducts[0])
                }
                title={
                  comparedProducts.length > 0 &&
                  comparisonGroup(item) !== comparisonGroup(comparedProducts[0])
                    ? `Chỉ so sánh cùng loại: ${comparisonGroupLabel(comparisonGroup(comparedProducts[0]))}`
                    : undefined
                }
              >
                <img src={item.image} alt="" />
                <div className="compare-picker-item-copy">
                  <strong>{item.name}</strong>
                  <span>{item.category} · {formatPrice(item.price)}</span>
                </div>
                <span className="compare-picker-add" aria-hidden="true">
                  {comparedProducts.length > 0 &&
                  comparisonGroup(item) !== comparisonGroup(comparedProducts[0])
                    ? "🔒"
                    : "+"}
                </span>
              </button>
            ))}
            {pickerCandidates.length === 0 && (
              <p className="compare-picker-empty">Không tìm thấy sản phẩm phù hợp.</p>
            )}
          </div>
        </section>
      )}

      {loadError && <p role="alert">{loadError} <button type="button" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></p>}
      {loadingCatalog && (
        <div className="compare-loading" role="status">
          <span className="compare-loading-spinner" />
          Đang tải danh sách sản phẩm…
        </div>
      )}

      {comparedProducts.length > 0 && (
      <>
      <div className="compare-controls-bar">
        <label className="compare-diff-toggle">
          <input
            type="checkbox"
            checked={onlyDifferences}
            onChange={(event) => setOnlyDifferences(event.target.checked)}
          />
          <span className="compare-switch-track">
            <span className="compare-switch-thumb" />
          </span>
          <span className="compare-diff-copy">
            <strong>Chỉ hiển thị điểm khác biệt (Highlight differences)</strong>
            <small>
              {onlyDifferences
                ? "Bật — chỉ hiển thị các thông số có sự khác biệt"
                : "Tắt — đang hiển thị toàn bộ thông số"}
            </small>
          </span>
        </label>
        <span className="compare-sticky-note">
          {comparedProducts.length >= 2 ? (
            isSimilarPriceBand ? (
              <span className="compare-mode-pill is-same-price">
                ⚖ Ngang giá (chênh {Math.round(priceSpreadRatio * 100)}%) · So trực tiếp thông số mạnh hơn
              </span>
            ) : (
              <span className="compare-mode-pill is-value-pp">
                💎 Khác tầm giá (chênh {Math.round(priceSpreadRatio * 100)}%) · Đánh nổi bật hiệu năng/giá (P/P)
              </span>
            )
          ) : (
            `${comparedProducts.length} / 4 sản phẩm đã chọn`
          )}
        </span>
      </div>

      <div className="compare-table-container">
        <table className="compare-spec-table">
          <thead>
            <tr>
              <th className="compare-lead-cell">
                <strong>Thông số so sánh</strong>
                <span>{comparedProducts.length} sản phẩm</span>
                <small>Đối chiếu trực tiếp cấu hình, linh kiện và mức giá tại PCSTORE.</small>
              </th>
              {comparedProducts.map((product, colIdx) => {
                const wins = winCounts[colIdx] || 0;
                const isTopPick = hasTopLeader && wins === maxWinCount;
                return (
                <th key={product.id} className={`compare-product-cell ${isTopPick ? "is-top-pick" : ""}`}>
                  {isTopPick && (
                    <span className="compare-top-ribbon">
                      {isSimilarPriceBand ? "🏆 Vượt trội cùng tầm giá" : "💎 Đáng tiền nhất (P/P)"}
                    </span>
                  )}
                  <button
                    type="button"
                    className="compare-remove-btn"
                    title="Bỏ sản phẩm này"
                    aria-label={`Bỏ ${product.name} khỏi so sánh`}
                    onClick={() => removeComparedProduct(product.id)}
                  >
                    ×
                  </button>
                  <Link to={`/products/${product.id}`} className="compare-product-thumb">
                    <img src={product.image} alt={product.name} />
                  </Link>
                  <Link to={`/products/${product.id}`} className="compare-product-name">
                    {product.name}
                  </Link>
                  <small className="compare-product-sku">{product.sku || product.id.toUpperCase()}</small>
                  <strong className="compare-product-price">{formatPrice(product.price)}</strong>
                  {comparedProducts.length >= 2 && wins > 0 && (
                    <span className="compare-win-summary">
                      {isSimilarPriceBand ? `★ ${wins} ưu điểm vượt trội` : `💎 ${wins} chỉ số P/P vượt trội`}
                    </span>
                  )}
                  <button type="button" className="compare-buy-btn" onClick={() => buyNow(product)}>
                    Mua ngay
                  </button>
                </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr className="compare-section-row">
              <td colSpan={comparedProducts.length + 1}>Thông tin chung</td>
            </tr>
            {visibleGeneralRows.map((row) => {
              const diff = isDifferentRow(row.values);
              return (
                <tr key={row.label} className={onlyDifferences && diff ? "is-diff-row" : ""}>
                  <th>{row.label}</th>
                  {row.values.map((val, idx) => {
                    const isWinner = row.winners?.has(idx);
                    const isRawLeader = !isWinner && row.rawLeaders?.has(idx);
                    return (
                      <td
                        key={`${row.label}-${idx}`}
                        className={isWinner ? "is-winner-cell" : isRawLeader ? "is-raw-leader-cell" : ""}
                      >
                        <span>{val}</span>
                        {isWinner && row.winBadge && (
                          <span className="compare-win-badge">
                            {isSimilarPriceBand ? "★" : "💎"} {row.winBadge}
                          </span>
                        )}
                        {isRawLeader && row.rawBadge && (
                          <span className="compare-raw-badge">▲ {row.rawBadge}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            <tr className="compare-section-row">
              <td colSpan={comparedProducts.length + 1}>Thông số kỹ thuật</td>
            </tr>
            {visibleTechnicalRows.map((row) => {
              const diff = isDifferentRow(row.values);
              return (
                <tr key={row.label} className={onlyDifferences && diff ? "is-diff-row" : ""}>
                  <th>{row.label}</th>
                  {row.values.map((val, idx) => {
                    const isWinner = row.winners?.has(idx);
                    const isRawLeader = !isWinner && row.rawLeaders?.has(idx);
                    return (
                      <td
                        key={`${row.label}-${idx}`}
                        className={isWinner ? "is-winner-cell" : isRawLeader ? "is-raw-leader-cell" : ""}
                      >
                        <span>{val}</span>
                        {isWinner && row.winBadge && (
                          <span className="compare-win-badge">
                            {isSimilarPriceBand ? "★" : "💎"} {row.winBadge}
                          </span>
                        )}
                        {isRawLeader && row.rawBadge && (
                          <span className="compare-raw-badge">▲ {row.rawBadge}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </>
      )}

      {!loadError && !loadingCatalog && comparedProducts.length === 0 && (
        <section className="compare-empty-state">
          <span className="compare-empty-icon" aria-hidden="true">⚖</span>
          <h2>Chưa có sản phẩm để so sánh</h2>
          <p>Chọn từ 2 đến 4 sản phẩm cùng loại để đối chiếu giá và thông số kỹ thuật.</p>
          <div>
            <button type="button" className="compare-add-button" onClick={() => setShowAddPicker(true)}>
              + Chọn sản phẩm
            </button>
            <Link to="/products" className="compare-back-button">Xem danh sách sản phẩm</Link>
          </div>
        </section>
      )}
    </div>
  );
}
