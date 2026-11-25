import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext.jsx";
import { formatPrice } from "../utils/format.js";

export function ProductCard({ product, onAdded }) {
  const { addItem } = useCart();

  function addToCart() {
    addItem(product);
    onAdded?.(`Đã thêm "${product.name}" vào giỏ hàng`);
  }

  return (
    <article className="product-card">
      <Link to={`/products/${product.id}`} className="product-image-wrap">
        <span className="product-badge">{product.badge}</span>
        <img src={product.image} alt={product.name} loading="lazy" />
      </Link>
      <div className="product-info">
        <Link to={`/category/${encodeURIComponent(product.category)}`} className="product-category">{product.category}</Link>
        <h3><Link to={`/products/${product.id}`}>{product.name}</Link></h3>
        <div className="rating"><span>★</span> {product.rating} <small>· {product.reviews} đánh giá</small></div>
        <div className="price-row"><strong>{formatPrice(product.price)}</strong><del>{formatPrice(product.oldPrice)}</del></div>
        <div className="installment">Trả góp từ {formatPrice(Math.round(product.price / 12))}/tháng</div>
        <button className="add-cart" type="button" onClick={addToCart}>＋ Thêm vào giỏ</button>
      </div>
    </article>
  );
}
