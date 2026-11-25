import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { categories, products } from "../data/products.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { fetchProducts, isApiConfigured } from "../services/api.js";

const priceRanges = [
  { label: "Dưới 5 triệu", max: 5000000 },
  { label: "5 – 10 triệu", min: 5000000, max: 10000000 },
  { label: "10 – 25 triệu", min: 10000000, max: 25000000 },
  { label: "Trên 25 triệu", min: 25000000 },
];

export function CatalogPage() {
  const { category: routeCategory } = useParams();
  const location = useLocation();
  const query = new URLSearchParams(location.search);
  const search = query.get("q") || "";
  const [selectedCategory, setSelectedCategory] = useState(routeCategory || "");
  const [selectedRange, setSelectedRange] = useState("");
  const [sort, setSort] = useState(query.get("sort") || "featured");
  const [catalog, setCatalog] = useState(products);
  const [apiError, setApiError] = useState("");

  useEffect(() => setSelectedCategory(routeCategory || ""), [routeCategory]);

  useEffect(() => {
    if (!isApiConfigured()) return;
    let active = true;
    fetchProducts({ category: selectedCategory, search })
      .then((result) => {
        if (active) {
          setCatalog(result.items);
          setApiError("");
        }
      })
      .catch((error) => {
        if (active) {
          setApiError(error.message);
          setCatalog(products);
        }
      });
    return () => { active = false; };
  }, [selectedCategory, search]);

  const results = useMemo(() => {
    let filtered = [...catalog];
    if (selectedCategory) {
      if (selectedCategory === "Linh kiện PC") {
        filtered = filtered.filter((product) => ["CPU", "Mainboard", "RAM", "VGA", "SSD"].includes(product.type));
      } else {
        filtered = filtered.filter((product) => product.category.toLowerCase() === selectedCategory.toLowerCase());
      }
    }
    if (search) {
      const term = search.toLocaleLowerCase("vi");
      filtered = filtered.filter((product) => `${product.name} ${product.category} ${product.type}`.toLocaleLowerCase("vi").includes(term));
    }
    if (selectedRange) {
      const range = priceRanges.find((item) => item.label === selectedRange);
      filtered = filtered.filter((product) => (!range.min || product.price >= range.min) && (!range.max || product.price < range.max));
    }
    if (sort === "price-asc") filtered.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") filtered.sort((a, b) => b.price - a.price);
    if (sort === "rating") filtered.sort((a, b) => b.rating - a.rating);
    return filtered;
  }, [catalog, selectedCategory, selectedRange, search, sort]);

  const title = search ? `Kết quả tìm kiếm: “${search}”` : selectedCategory || "Tất cả sản phẩm";

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><span>{title}</span></div>
      <div className="catalog-layout">
        <aside className="filter-panel">
          <h2>Bộ lọc sản phẩm</h2>
          <div className="filter-group"><strong>Danh mục</strong>
            <button type="button" className={!selectedCategory ? "filter-option selected" : "filter-option"} onClick={() => setSelectedCategory("")}>Tất cả sản phẩm</button>
            {categories.map((item) => <button type="button" className={selectedCategory === item.slug ? "filter-option selected" : "filter-option"} onClick={() => setSelectedCategory(item.slug)} key={item.slug}>{item.name}</button>)}
          </div>
          <div className="filter-group"><strong>Khoảng giá</strong>
            {priceRanges.map((range) => <label className="check-option" key={range.label}><input type="radio" name="price" checked={selectedRange === range.label} onChange={() => setSelectedRange(range.label)} />{range.label}</label>)}
            {selectedRange && <button className="clear-filter" type="button" onClick={() => setSelectedRange("")}>Xóa lọc giá</button>}
          </div>
          <div className="filter-promise"><span>✓</span> Sản phẩm chính hãng, bảo hành đầy đủ</div>
        </aside>
        <section className="catalog-main">
          <div className="catalog-title"><div><div className="breadcrumbs-inline"><Link to="/">Trang chủ</Link> / Cửa hàng</div><h1>{title}</h1><p>{results.length} sản phẩm phù hợp</p></div>
            <label className="sort-control">Sắp xếp:
              <select value={sort} onChange={(event) => setSort(event.target.value)}><option value="featured">Nổi bật</option><option value="price-asc">Giá thấp đến cao</option><option value="price-desc">Giá cao đến thấp</option><option value="rating">Đánh giá cao</option></select>
            </label>
          </div>
          {apiError && <div className="api-notice" role="status">Đang hiển thị danh mục demo. {apiError}</div>}
          {!isApiConfigured() && <div className="api-notice demo-api-notice">Đang xem dữ liệu demo. Cấu hình <code>VITE_API_BASE_URL</code> để tải sản phẩm từ backend.</div>}
          {results.length ? <div className="product-grid catalog-products">{results.map((product) => <ProductCard key={product.id} product={product} />)}</div> : <div className="empty-products catalog-empty"><span>⌕</span><strong>Chưa tìm thấy sản phẩm</strong><p>Hãy thử thay đổi từ khóa hoặc bộ lọc của bạn.</p><button type="button" onClick={() => { setSelectedCategory(""); setSelectedRange(""); }}>Xóa bộ lọc</button></div>}
        </section>
      </div>
    </div>
  );
}
