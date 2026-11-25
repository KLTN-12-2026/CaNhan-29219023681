import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { products as demoProducts } from "../data/products.js";
import { formatPrice, readStorage, writeStorage } from "../utils/format.js";
import {
  deactivateAdminProduct,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchCategories,
  isApiConfigured,
  saveAdminProduct,
  updateAdminOrderStatus,
  updateAdminProductStock,
} from "../services/api.js";

export function AdminPage() {
  const apiEnabled = isApiConfigured();
  const isAdminSignedIn = Boolean(sessionStorage.getItem("nova-access-token"));
  const [orders, setOrders] = useState(() => apiEnabled ? [] : readStorage("nova-orders", []));
  const [catalog, setCatalog] = useState(() => apiEnabled ? [] : demoProducts);
  const [categories, setCategories] = useState([]);
  const [isOrdersLoading, setIsOrdersLoading] = useState(apiEnabled);
  const [isCatalogLoading, setIsCatalogLoading] = useState(apiEnabled);
  const [isUpdating, setIsUpdating] = useState(false);
  const [savingProductId, setSavingProductId] = useState("");
  const [stockDrafts, setStockDrafts] = useState({});
  const [productForm, setProductForm] = useState(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const revenue = orders.filter((order) => order.status === "Hoàn thành").reduce((sum, order) => sum + order.total, 0);
  const lowStockCount = catalog.filter((product) => product.inStock < 10).length;

  useEffect(() => {
    if (!apiEnabled) return;
    if (!isAdminSignedIn) {
      setError("Đăng nhập tài khoản quản trị để xem và cập nhật đơn hàng.");
      setCatalogError("Đăng nhập tài khoản quản trị để quản lý sản phẩm và tồn kho.");
      setIsOrdersLoading(false);
      return;
    }

    let active = true;
    fetchAdminOrders()
      .then((result) => {
        if (active) {
          setOrders(result);
          setError("");
        }
      })
      .catch((loadError) => {
        console.error("Không thể tải đơn hàng quản trị.", loadError);
        if (active) setError(loadError.message || "Không thể tải đơn hàng quản trị.");
      })
      .finally(() => {
        if (active) setIsOrdersLoading(false);
      });

    Promise.all([fetchAdminProducts(), fetchCategories()])
      .then(([adminProducts, productCategories]) => {
        if (active) {
          setCatalog(adminProducts);
          setCategories(productCategories);
          setCatalogError("");
        }
      })
      .catch((loadError) => {
        console.error("Không thể tải danh mục quản trị sản phẩm.", loadError);
        if (active) setCatalogError(loadError.message || "Không thể tải sản phẩm quản trị.");
      })
      .finally(() => {
        if (active) setIsCatalogLoading(false);
      });

    return () => { active = false; };
  }, [apiEnabled, isAdminSignedIn]);

  async function updateOrder(id, status) {
    setError("");
    if (apiEnabled) {
      try {
        setIsUpdating(true);
        const updated = await updateAdminOrderStatus(id, status);
        setOrders((current) => current.map((order) => order.id === id ? updated : order));
      } catch (updateError) {
        console.error("Không thể cập nhật trạng thái đơn hàng.", updateError);
        setError(updateError.message || "Không thể cập nhật trạng thái đơn hàng.");
      } finally {
        setIsUpdating(false);
      }
      return;
    }

    const updated = orders.map((order) => order.id === id ? { ...order, status } : order);
    writeStorage("nova-orders", updated);
    setOrders(updated);
  }

  function startProductForm(product = null) {
    setNotice("");
    setCatalogError("");
    setIsCreatingProduct(!product);
    setProductForm(product
      ? {
          id: product.id,
          categoryId: product.categoryId,
          type: product.type,
          name: product.name,
          image: product.image,
          price: product.price,
          oldPrice: product.oldPrice,
          badge: product.badge,
          rating: product.rating,
          reviews: product.reviews,
          description: product.description,
          inStock: product.inStock,
          socket: product.socket || "",
          specs: product.specs.join("\n"),
          isActive: product.isActive,
        }
      : {
          id: "",
          categoryId: categories[0]?.id || "",
          type: "",
          name: "",
          image: "",
          price: "",
          oldPrice: 0,
          badge: "",
          rating: 0,
          reviews: 0,
          description: "",
          inStock: 0,
          socket: "",
          specs: "",
          isActive: true,
        });
  }

  async function submitProduct(event) {
    event.preventDefault();
    if (!productForm) return;

    setCatalogError("");
    setNotice("");
    setIsSavingProduct(true);
    const payload = {
      ...productForm,
      categoryId: Number(productForm.categoryId),
      price: Number(productForm.price),
      oldPrice: Number(productForm.oldPrice),
      rating: Number(productForm.rating),
      reviews: Number(productForm.reviews),
      inStock: Number(productForm.inStock),
      specs: productForm.specs.split("\n").map((spec) => spec.trim()).filter(Boolean),
    };

    try {
      const saved = await saveAdminProduct(payload, isCreatingProduct);
      setCatalog((current) => isCreatingProduct
        ? [...current, saved].sort((a, b) => a.name.localeCompare(b.name, "vi"))
        : current.map((product) => product.id === saved.id ? saved : product));
      setProductForm(null);
      setNotice(isCreatingProduct ? "Đã tạo sản phẩm." : "Đã lưu thay đổi sản phẩm.");
    } catch (saveError) {
      console.error("Không thể lưu sản phẩm.", saveError);
      setCatalogError(saveError.message || "Không thể lưu sản phẩm.");
    } finally {
      setIsSavingProduct(false);
    }
  }

  async function saveStock(product) {
    const draft = stockDrafts[product.id];
    if (draft === undefined || Number(draft) === product.inStock) return;

    setCatalogError("");
    setNotice("");
    setSavingProductId(product.id);
    try {
      const updated = await updateAdminProductStock(product.id, Number(draft));
      setCatalog((current) => current.map((item) => item.id === updated.id ? updated : item));
      setStockDrafts((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setNotice(`Đã cập nhật tồn kho: ${updated.name}.`);
    } catch (saveError) {
      console.error("Không thể cập nhật tồn kho sản phẩm.", saveError);
      setCatalogError(saveError.message || "Không thể cập nhật tồn kho.");
    } finally {
      setSavingProductId("");
    }
  }

  async function toggleProduct(product) {
    if (product.isActive && !window.confirm(`Ngừng kinh doanh "${product.name}"?`)) return;
    setCatalogError("");
    setNotice("");
    try {
      const updated = product.isActive
        ? await deactivateAdminProduct(product.id)
        : await saveAdminProduct(product, false);
      setCatalog((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(product.isActive ? "Đã ngừng kinh doanh sản phẩm." : "Đã kích hoạt sản phẩm.");
    } catch (saveError) {
      console.error("Không thể thay đổi trạng thái sản phẩm.", saveError);
      setCatalogError(saveError.message || "Không thể thay đổi trạng thái sản phẩm.");
    }
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar"><Link className="brand footer-brand" to="/"><span className="brand-mark">N</span><span className="brand-name">NOVA<span>PC</span><small>ADMIN</small></span></Link><span className="admin-menu-label">QUẢN LÝ CỬA HÀNG</span><a className="admin-menu active" href="#overview">▦ &nbsp; Tổng quan</a><a className="admin-menu" href="#admin-products">▤ &nbsp; Sản phẩm</a><a className="admin-menu" href="#admin-orders">▧ &nbsp; Đơn hàng</a><a className="admin-menu" href="#admin-stock">◈ &nbsp; Kho hàng</a><Link className="admin-menu" to="/">← &nbsp; Về cửa hàng</Link><small className="admin-demo-note">{apiEnabled ? "Quản trị yêu cầu JWT Admin" : "Bảng điều khiển demo"}<br />{apiEnabled ? "Dữ liệu lấy từ cơ sở dữ liệu" : "Chưa kết nối API"}</small></aside>
      <section className="admin-content" id="overview">
        <div className="admin-topbar"><div><span className="section-kicker">NOVA PC STORE</span><h1>Tổng quan cửa hàng</h1></div><Link className="admin-store-link" to="/">Mở cửa hàng ↗</Link></div>
        <div className="admin-kpis"><article><small>TỔNG SẢN PHẨM</small><strong>{catalog.length}</strong><span>{apiEnabled ? "Trong cơ sở dữ liệu" : "Danh mục demo"}</span></article><article><small>ĐƠN HÀNG</small><strong>{orders.length}</strong><span>{apiEnabled ? "Từ cơ sở dữ liệu" : "Đã lưu trên trình duyệt"}</span></article><article><small>DOANH THU HOÀN TẤT</small><strong>{formatPrice(revenue)}</strong><span>Dựa trên trạng thái đơn hàng</span></article><article><small>SẮP HẾT HÀNG</small><strong>{lowStockCount}</strong><span>Sản phẩm còn dưới 10 chiếc</span></article></div>
        <section className="admin-panel" id="admin-orders"><div className="admin-panel-heading"><div><h2>Đơn hàng gần đây</h2><p>{apiEnabled ? "Cập nhật trạng thái theo quy trình; cần quyền Admin." : "Cập nhật trạng thái trong bản demo trên thiết bị này."}</p></div><Link to="/orders">Lịch sử đơn hàng →</Link></div>{error && <div className="form-error" role="alert">{error} {apiEnabled && !isAdminSignedIn && <Link to="/account">Đăng nhập →</Link>}</div>}{isOrdersLoading ? <div className="admin-empty">Đang tải đơn hàng...</div> : orders.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày đặt</th><th>Tổng tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{orders.map((order) => { const possibleStatuses = nextStatuses(order.status); return <tr key={order.id}><td><strong>{order.id}</strong></td><td>{order.customerName || order.customer?.fullName}<small>{order.phone || order.customer?.phone}</small></td><td>{new Date(order.createdAt).toLocaleDateString("vi-VN")}</td><td><strong>{formatPrice(order.total)}</strong></td><td><span className="table-status">{order.status}</span></td><td><select value={order.status} disabled={isUpdating || possibleStatuses.length === 0} onChange={(event) => updateOrder(order.id, event.target.value)} aria-label={`Cập nhật trạng thái đơn ${order.id}`}><option value={order.status}>{order.status}</option>{possibleStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</select></td></tr>; })}</tbody></table></div> : <div className="admin-empty">Chưa có đơn hàng nào. Đơn hàng mới sẽ xuất hiện khi khách đặt hàng.</div>}</section>
        <section className="admin-panel" id="admin-products">
          <div className="admin-panel-heading">
            <div><h2>Quản lý sản phẩm</h2><p>{apiEnabled ? "Dữ liệu lưu trong PostgreSQL; sản phẩm ngừng bán được giữ lại trong đơn cũ." : "Dữ liệu demo chỉ đọc. Kết nối API và đăng nhập Admin để quản lý."}</p></div>
            <div className="admin-heading-actions"><Link to="/products">Xem cửa hàng →</Link>{apiEnabled && <button className="admin-action-button" type="button" onClick={() => startProductForm()}>+ Thêm sản phẩm</button>}</div>
          </div>
          {catalogError && <div className="form-error" role="alert">{catalogError}</div>}
          {notice && <div className="admin-notice" role="status">{notice}</div>}
          {productForm && <form className="admin-product-form" onSubmit={submitProduct}>
            <div className="admin-form-heading"><h3>{isCreatingProduct ? "Thêm sản phẩm mới" : "Chỉnh sửa sản phẩm"}</h3><button type="button" className="admin-text-button" onClick={() => setProductForm(null)}>Đóng</button></div>
            <label>Mã sản phẩm<input required maxLength="80" pattern={"[A-Za-z0-9._\\-]+"} value={productForm.id} disabled={catalog.some((product) => product.id === productForm.id)} onChange={(event) => setProductForm({ ...productForm, id: event.target.value })} /></label>
            <label>Danh mục<select required value={productForm.categoryId} onChange={(event) => setProductForm({ ...productForm, categoryId: event.target.value })}><option value="">Chọn danh mục</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label>Loại linh kiện<input required maxLength="50" value={productForm.type} onChange={(event) => setProductForm({ ...productForm, type: event.target.value })} placeholder="CPU, VGA, PC..." /></label>
            <label>Tên sản phẩm<input required maxLength="240" value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} /></label>
            <label>Đường dẫn hình ảnh<input required maxLength="1000" value={productForm.image} onChange={(event) => setProductForm({ ...productForm, image: event.target.value })} /></label>
            <label>Giá bán<input required type="number" min="0" step="1" value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} /></label>
            <label>Giá niêm yết<input type="number" min="0" step="1" value={productForm.oldPrice} onChange={(event) => setProductForm({ ...productForm, oldPrice: event.target.value })} /></label>
            <label>Tồn kho<input required type="number" min="0" step="1" value={productForm.inStock} onChange={(event) => setProductForm({ ...productForm, inStock: event.target.value })} /></label>
            <label>Đánh giá<input type="number" min="0" max="5" step="0.1" value={productForm.rating} onChange={(event) => setProductForm({ ...productForm, rating: event.target.value })} /></label>
            <label>Số lượt đánh giá<input type="number" min="0" step="1" value={productForm.reviews} onChange={(event) => setProductForm({ ...productForm, reviews: event.target.value })} /></label>
            <label>Nhãn<input maxLength="40" value={productForm.badge} onChange={(event) => setProductForm({ ...productForm, badge: event.target.value })} placeholder="BÁN CHẠY, GIÁ TỐT..." /></label>
            <label>Socket<input maxLength="40" value={productForm.socket} onChange={(event) => setProductForm({ ...productForm, socket: event.target.value })} /></label>
            <label className="admin-form-wide">Thông số (mỗi dòng một mục)<textarea rows="4" value={productForm.specs} onChange={(event) => setProductForm({ ...productForm, specs: event.target.value })} /></label>
            <label className="admin-form-wide">Mô tả<textarea rows="4" maxLength="2000" value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></label>
            <label className="admin-checkbox"><input type="checkbox" checked={productForm.isActive} onChange={(event) => setProductForm({ ...productForm, isActive: event.target.checked })} /> Đang kinh doanh</label>
            <div className="admin-form-actions"><button className="admin-action-button" type="submit" disabled={isSavingProduct || !categories.length}>{isSavingProduct ? "Đang lưu..." : "Lưu sản phẩm"}</button><button className="admin-cancel-button" type="button" onClick={() => setProductForm(null)}>Hủy</button></div>
          </form>}
          {isCatalogLoading ? <div className="admin-empty">Đang tải danh mục sản phẩm...</div> : catalog.length ? <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>Giá bán</th><th id="admin-stock">Tồn kho</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{catalog.map((product) => <tr key={product.id}><td className="admin-product-cell"><img src={product.image} alt="" /><strong>{product.name}</strong></td><td>{product.category}</td><td><strong>{formatPrice(product.price)}</strong></td><td><div className="admin-stock-control"><input aria-label={`Tồn kho ${product.name}`} type="number" min="0" step="1" value={stockDrafts[product.id] ?? product.inStock} disabled={!apiEnabled || savingProductId === product.id} onChange={(event) => setStockDrafts({ ...stockDrafts, [product.id]: event.target.value })} /><button type="button" disabled={!apiEnabled || savingProductId === product.id || Number(stockDrafts[product.id] ?? product.inStock) === product.inStock} onClick={() => saveStock(product)}>{savingProductId === product.id ? "..." : "Lưu"}</button></div></td><td><span className={`table-status ${product.isActive === false ? "" : "success"}`}>{product.isActive === false ? "Ngừng bán" : "Đang bán"}</span></td><td><div className="admin-row-actions">{apiEnabled && <><button type="button" className="admin-text-button" onClick={() => startProductForm(product)}>Sửa</button><button type="button" className="admin-text-button" onClick={() => toggleProduct(product)}>{product.isActive ? "Ngừng bán" : "Kích hoạt"}</button></>}</div></td></tr>)}</tbody></table></div> : <div className="admin-empty">Chưa có sản phẩm trong cơ sở dữ liệu.</div>}
        </section>
      </section>
    </div>
  );
}

function nextStatuses(status) {
  const transitions = {
    "Chờ xác nhận": ["Đang xử lý", "Đã hủy"],
    "Đang xử lý": ["Đang giao", "Đã hủy"],
    "Đang giao": ["Hoàn thành"],
  };
  return transitions[status] || [];
}
