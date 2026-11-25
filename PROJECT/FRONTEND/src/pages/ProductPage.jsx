import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { products } from "../data/products.js";
import { ProductCard } from "../components/ProductCard.jsx";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";
import { fetchProduct, isApiConfigured } from "../services/api.js";

export function ProductPage() {
  const { productId } = useParams();
  const [remoteProduct, setRemoteProduct] = useState(null);
  const [apiError, setApiError] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const { addItem } = useCart();
  const product = remoteProduct || products.find((item) => item.id === productId);

  useEffect(() => {
    setRemoteProduct(null);
    setApiError("");
    if (!isApiConfigured()) return;
    let active = true;
    fetchProduct(productId)
      .then((result) => { if (active) setRemoteProduct(result); })
      .catch((error) => {
        if (active) {
          setApiError(error.message);
          console.error("Không thể tải chi tiết sản phẩm từ API.", error);
        }
      });
    return () => { active = false; };
  }, [productId]);

  if (!product) {
    return <div className="container page-wrap"><div className="empty-products"><strong>Không tìm thấy sản phẩm</strong><Link to="/products" className="button-primary">Quay lại cửa hàng</Link></div></div>;
  }

  const related = products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 3);

  function addToCart() {
    addItem(product, quantity);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  }

  return (
    <div className="container page-wrap">
      <div className="breadcrumbs"><Link to="/">Trang chủ</Link><span>/</span><Link to={`/category/${encodeURIComponent(product.category)}`}>{product.category}</Link><span>/</span><span>{product.name}</span></div>
      <section className="product-detail">
        <div className="detail-image"><span className="product-badge">{product.badge}</span><img src={product.image} alt={product.name} /></div>
        <div className="detail-copy">
          <span className="product-category">{product.category}</span><h1>{product.name}</h1>
          {apiError && <div className="api-notice">Đang hiển thị dữ liệu demo. {apiError}</div>}
          <div className="detail-rating"><span>★★★★★</span> {product.rating} <small>({product.reviews} đánh giá)</small> <i>·</i> <b>Còn {product.inStock} sản phẩm</b></div>
          <p className="detail-description">{product.description}</p>
          <div className="detail-price"><strong>{formatPrice(product.price)}</strong><del>{formatPrice(product.oldPrice)}</del><span>Tiết kiệm {formatPrice(product.oldPrice - product.price)}</span></div>
          <div className="detail-stock"><span /> Còn hàng — Giao nhanh toàn quốc</div>
          <div className="detail-quantity"><strong>Số lượng</strong><div><button type="button" onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button><span>{quantity}</span><button type="button" onClick={() => setQuantity(Math.min(product.inStock, quantity + 1))}>＋</button></div></div>
          <div className="detail-actions"><button type="button" className="button-primary" onClick={addToCart}>{added ? "Đã thêm vào giỏ ✓" : "Thêm vào giỏ hàng"}</button><Link className="button-outline" to="/cart">Xem giỏ hàng</Link></div>
          <div className="detail-promises"><div>♢ <span><strong>Hàng chính hãng</strong><small>Đầy đủ hóa đơn</small></span></div><div>↻ <span><strong>Bảo hành chính hãng</strong><small>Hỗ trợ tận tâm</small></span></div><div>♧ <span><strong>Giao hàng an toàn</strong><small>Đóng gói cẩn thận</small></span></div></div>
        </div>
      </section>
      <section className="spec-section"><div className="section-heading"><div><span className="section-kicker">THÔNG TIN CHI TIẾT</span><h2>Thông số nổi bật</h2></div></div><div className="spec-table">{product.specs.map((spec, index) => <div key={spec}><span>Thông số {index + 1}</span><strong>{spec}</strong></div>)}</div></section>
      {related.length > 0 && <section className="related-section"><div className="section-heading"><div><span className="section-kicker">CÓ THỂ BẠN SẼ THÍCH</span><h2>Sản phẩm cùng danh mục</h2></div><Link className="text-link" to={`/category/${encodeURIComponent(product.category)}`}>Xem thêm →</Link></div><div className="product-grid">{related.map((item) => <ProductCard key={item.id} product={item} />)}</div></section>}
    </div>
  );
}
