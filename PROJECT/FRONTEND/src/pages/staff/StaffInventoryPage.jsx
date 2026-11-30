import { useEffect, useMemo, useState } from "react";
import { fetchCategories, fetchProducts } from "../../services/api.js";

function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)}₫`;
}

function getWarrantyText(product) {
  const specMatch = (product.specs || []).find((spec) =>
    /bảo hành|bh|tháng/i.test(spec),
  );
  return specMatch || "36 tháng chính hãng";
}

export function StaffInventoryPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState("all");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [prodPage, catList] = await Promise.all([
          fetchProducts({ pageSize: 100 }),
          fetchCategories(),
        ]);
        if (!active) return;
        setProducts(Array.isArray(prodPage?.items) ? prodPage.items : []);
        setCategories(Array.isArray(catList) ? catList : []);
      } catch (err) {
        if (active) {
          setError(err?.message || "Không thể tải danh sách sản phẩm.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter !== "all" && product.category !== categoryFilter) {
        return false;
      }
      const stock = Number(product.inStock) || 0;
      if (stockFilter === "in_stock" && stock <= 0) return false;
      if (stockFilter === "low" && !(stock > 0 && stock < 5)) return false;
      if (stockFilter === "out" && stock > 0) return false;
      if (needle) {
        const hay = `${product.name} ${product.sku || ""} ${product.id} ${product.brand || ""} ${product.category}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const summary = useMemo(() => {
    const total = products.length;
    const low = products.filter((p) => p.inStock > 0 && p.inStock < 5).length;
    const out = products.filter((p) => p.inStock <= 0).length;
    return { total, low, out };
  }, [products]);

  return (
    <div className="stf-page">
      <div className="stf-readonly-banner">
        <span>
          Chế độ <strong>Tra cứu nhanh (Chỉ xem)</strong> — dùng để kiểm tra giá bán, cấu hình và tồn kho khi tư vấn khách hàng.
        </span>
        <div className="stf-inv-summary">
          <span>Tổng: <strong>{summary.total}</strong></span>
          <span className="is-warn">Sắp hết (&lt;5): <strong>{summary.low}</strong></span>
          <span className="is-out">Hết hàng: <strong>{summary.out}</strong></span>
        </div>
      </div>

      {error && <div className="stf-toast-error">{error}</div>}

      <div className="stf-card">
        <div className="stf-filter-bar">
          <div className="stf-input-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhanh theo tên linh kiện, mã SKU, hãng (VD: RTX 4060, i5-13400F)..."
            />
          </div>

          <div className="stf-filter-controls">
            <select
              className="stf-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Lọc theo danh mục"
            >
              <option value="all">Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              className="stf-select"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              aria-label="Lọc theo trạng thái tồn kho"
            >
              <option value="all">Tất cả trạng thái kho</option>
              <option value="in_stock">Còn hàng</option>
              <option value="low">Sắp hết (&lt; 5)</option>
              <option value="out">Hết hàng</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="stf-empty">Đang tải dữ liệu tồn kho…</div>
        ) : filteredProducts.length === 0 ? (
          <div className="stf-empty">Không tìm thấy sản phẩm nào khớp từ khóa tìm kiếm.</div>
        ) : (
          <div className="stf-table-wrap">
            <table className="stf-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Danh mục</th>
                  <th>Giá bán</th>
                  <th>Tồn kho</th>
                  <th>Bảo hành</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((product) => {
                  const stock = Number(product.inStock) || 0;
                  const stockClass =
                    stock <= 0 ? "is-gray" : stock < 5 ? "is-red" : "is-green";
                  const stockText =
                    stock <= 0 ? "Hết hàng (0)" : stock < 5 ? `Sắp hết (${stock})` : `Còn ${stock}`;
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="stf-prod-cell">
                          <img
                            src={product.image || "/images/catalog-placeholder.svg"}
                            alt={product.name}
                            className="stf-prod-thumb"
                            loading="lazy"
                          />
                          <div>
                            <div className="stf-cell-main">{product.name}</div>
                            <div className="stf-cell-sub">
                              SKU: <span className="stf-sku">{product.sku || product.id}</span>
                              {product.socket ? ` • Socket ${product.socket}` : ""}
                              {product.ramType ? ` • ${product.ramType}` : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="stf-cat-chip">{product.category}</span>
                      </td>
                      <td>
                        <div className="stf-price">{formatVnd(product.price)}</div>
                        {product.oldPrice > product.price && (
                          <div className="stf-old-price">{formatVnd(product.oldPrice)}</div>
                        )}
                      </td>
                      <td>
                        <span className={`stf-pill ${stockClass}`}>{stockText}</span>
                      </td>
                      <td className="stf-cell-muted">{getWarrantyText(product)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
