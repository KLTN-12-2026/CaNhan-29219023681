import { useDialogFocus } from "../../components/useDialogFocus.js";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  createManagerProduct,
  deleteManagerProduct,
  fetchManagerProducts,
  fetchStoreCategories,
  updateManagerProduct,
  updateManagerProductStock,
} from "../../services/api.js";
import { formatPrice } from "../../utils/format.js";

import { specForm, readSpecForm, writeSpecForm } from "@catalog/productSpecForms.js";
import "./product-form.css";

async function readPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Không đọc được ảnh. Hãy chọn ảnh JPG, PNG hoặc WebP khác."); });
  bitmap.close();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh đã chọn."));
    reader.readAsDataURL(file);
  });
}

const PAGE_SIZE = 10;

function makeEmptyForm(defaultCategoryId = "") {
  return {
    id: "",
    categoryId: defaultCategoryId,
    type: "Linh kiện",
    name: "",
    image: "/images/catalog-placeholder.svg",
    price: 0,
    oldPrice: 0,
    badge: "",
    rating: 0,
    reviews: 0,
    description: "",
    inStock: 10,
    socket: "", brand: "", ramType: "", wattage: "", warranty: "",
    isActive: true,
    specs: [], values: {}, drafts: {},
  };
}

const isLowStock = (product) => product.isActive && Number(product.inStock ?? 0) <= 5;

export function ManagerProductsPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Filters
  const [search, setSearch] = useState(searchParams.get("q") || "");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get("lowStock") === "1");
  const [page, setPage] = useState(1);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState([]);

  // Modal Create / Edit
  const [modalMode, setModalMode] = useState(null); // "create" | "edit" | null
  const [form, setForm] = useState(() => makeEmptyForm());
  const [newSpecText, setNewSpecText] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const dialog = useDialogFocus(Boolean(modalMode), closeModal);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!photo) { setPreview(""); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const categoryName = categories.find(c => c.id === form.categoryId)?.name || "";
  const schema = specForm(categoryName);

  // Quick stock edit
  const [stockEdit, setStockEdit] = useState(null); // { id, name, inStock }

  function showToast(type, text) {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4000);
  }

  async function loadAll() {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        fetchManagerProducts(),
        fetchStoreCategories(),
      ]);
      setProducts(Array.isArray(prodRes) ? prodRes : []);
      setCategories(Array.isArray(catRes) ? catRes : []);
    } catch (err) {
      showToast("error", err?.message || "Không thể tải danh sách sản phẩm.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Open edit modal automatically if URL is /manager/products/:productId/edit
  useEffect(() => {
    if (!productId || !products.length) return;
    const found = products.find(
      (p) => p.id === productId || p.slug === productId || p.sku === productId,
    );
    if (found) {
      openEditModal(found);
    }
  }, [productId, products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter && p.categoryId !== categoryFilter) {
        return false;
      }
      if (statusFilter === "active" && !p.isActive) return false;
      if (statusFilter === "inactive" && p.isActive) return false;
      if (lowStockOnly && !isLowStock(p)) return false;
      if (q) {
        const hay = `${p.name || ""} ${p.id || ""} ${p.category || ""} ${p.socket || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, statusFilter, lowStockOnly]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  function openCreateModal() {
    const firstCat = categories[0];
    const base = makeEmptyForm(firstCat?.id || "");
    setPhoto(null);
    setForm(base);
    setFormError("");
    setNewSpecText("");
    setModalMode("create");
  }

  function openEditModal(p) {
    const initial = readSpecForm(specForm(p.category).fields, p);
    setPhoto(null);
    setForm({
      id: p.id,
      categoryId: p.categoryId || categories.find((c) => c.name === p.category)?.id || categories[0]?.id || "",
      type: p.type || "Linh kiện",
      name: p.name || "",
      image: p.image || "/images/catalog-placeholder.svg",
      price: Number(p.price) || 0,
      oldPrice: Number(p.oldPrice) || 0,
      badge: p.badge || "",
      rating: Number(p.rating) || 0,
      reviews: Number(p.reviews) || 0,
      description: p.description || "",
      inStock: Number(p.inStock) || 0,
      socket: p.socket || "",
      brand: p.brand || "", ramType: p.ramType || "", wattage: p.wattage ?? "", warranty: p.warranty || "",
      isActive: p.isActive !== false,
      specs: initial.extra, values: initial.values, drafts: {}, originalCategoryId: p.categoryId,
    });
    setFormError("");
    setNewSpecText("");
    setModalMode("edit");
  }

  function closeModal() {
    if (submitting) return;
    setPhoto(null);
    setModalMode(null);
    if (productId) {
      navigate("/manager/products", { replace: true });
    }
  }

  function handleCategoryChangeInForm(newCatId) {
    setForm(prev => {
      const drafts = {...prev.drafts, [prev.categoryId]: { values: prev.values, extra: prev.specs }};
      const next = drafts[newCatId] || {values:{}, extra:[]};
      return {...prev, drafts, categoryId:newCatId, values:next.values, specs:next.extra};
    });
    setNewSpecText("");
  }

  function addCustomSpec() {
    const trimmed = newSpecText.trim();
    if (!trimmed) return;
    setForm((prev) => ({ ...prev, specs: [...prev.specs, trimmed] }));
    setNewSpecText("");
  }

  function updateSpecAt(idx, val) {
    setForm((prev) => {
      const next = [...prev.specs];
      next[idx] = val;
      return { ...prev, specs: next };
    });
  }

  function removeSpecAt(idx) {
    setForm((prev) => ({
      ...prev,
      specs: prev.specs.filter((_, i) => i !== idx),
    }));
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    setFormError("");
    if (modalMode === "create" && !form.id.trim()) {
      setFormError("Vui lòng nhập Mã sản phẩm / SKU (chỉ gồm chữ thường, số và dấu gạch ngang).");
      return;
    }
    if (!form.name.trim()) {
      setFormError("Vui lòng nhập Tên sản phẩm.");
      return;
    }
    if (!form.categoryId) {
      setFormError("Vui lòng chọn Danh mục sản phẩm.");
      return;
    }
    setSubmitting(true);
    try {
      const extra = newSpecText.trim() ? [...form.specs,newSpecText.trim()] : form.specs;
      const details = writeSpecForm(schema.fields, form.values, extra);
      if (details.specs.length > 30 || details.specs.some(line => line.length > 200)) {
        throw new Error("Mỗi sản phẩm có tối đa 30 thông số, mỗi dòng tối đa 200 ký tự.");
      }
      if (form.originalCategoryId === form.categoryId) {
        for (const key of ["socket", "ramType", "wattage"]) {
          if (!schema.fields.some(field => field.key === key)) details[key] = key === "wattage" ? Number(form[key]) || 0 : form[key];
        }
      }
      const payload = {
        id: form.id.trim().toLowerCase(),
        categoryId: form.categoryId,
        type: schema.type,
        name: form.name.trim(),
        image: photo ? await readPhoto(photo) : form.image,
        price: Number(form.price) || 0,
        oldPrice: Number(form.oldPrice) || 0,
        badge: form.badge.trim() || null,
        rating: Number(form.rating) || 0,
        reviews: Number(form.reviews) || 0,
        description: form.description.trim() || form.name.trim(),
        inStock: Math.max(0, Number(form.inStock) || 0),
        ...details,
        brand: form.brand.trim(), warranty: form.warranty.trim(),
        isActive: Boolean(form.isActive),
      };
      if (modalMode === "create") {
        await createManagerProduct(payload);
        showToast("success", `Đã thêm sản phẩm mới "${payload.name}".`);
      } else {
        await updateManagerProduct(form.id, payload);
        showToast("success", `Đã cập nhật sản phẩm "${payload.name}".`);
      }
      closeModal();
      await loadAll();
    } catch (err) {
      setFormError(err?.message || "Lưu sản phẩm thất bại. Kiểm tra lại dữ liệu hoặc trùng SKU.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(p) {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (p.isActive) {
        await deleteManagerProduct(p.id, false);
        showToast("success", `Đã vô hiệu hóa (ẩn) sản phẩm "${p.name}".`);
      } else {
        const catId = p.categoryId || categories.find((c) => c.name === p.category)?.id || categories[0]?.id;
        await updateManagerProduct(p.id, {
          categoryId: catId,
          type: p.type || "Linh kiện",
          name: p.name,
          image: p.image || "/images/catalog-placeholder.svg",
          price: Number(p.price) || 0,
          oldPrice: Number(p.oldPrice) || 0,
          badge: p.badge || null,
          rating: Number(p.rating) || 0,
          reviews: Number(p.reviews) || 0,
          description: p.description || p.name,
          inStock: Number(p.inStock) || 0,
          socket: p.socket || null,
          isActive: true,
          specs: Array.isArray(p.specs) && p.specs.length ? p.specs : [],
        });
        showToast("success", `Đã kích hoạt lại sản phẩm "${p.name}".`);
      }
      await loadAll();
    } catch (err) {
      showToast("error", err?.message || "Không thể thay đổi trạng thái sản phẩm.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleHardDelete(p) {
    if (submitting) return;
    if (!window.confirm(`Xác nhận XÓA VĨNH VIỄN sản phẩm "${p.name}" (${p.id})?`)) return;
    setSubmitting(true);
    try {
      await deleteManagerProduct(p.id, true);
      showToast("success", `Đã xóa vĩnh viễn sản phẩm "${p.name}".`);
      await loadAll();
    } catch (err) {
      showToast("error", err?.message || "Không thể xóa sản phẩm (có thể đã phát sinh đơn hàng).");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBulkDisable() {
    if (submitting || !selectedIds.length) return;
    if (!window.confirm(`Vô hiệu hóa ${selectedIds.length} sản phẩm đã chọn?`)) return;
    setSubmitting(true);
    try {
      await Promise.all(selectedIds.map((id) => deleteManagerProduct(id, false)));
      setSelectedIds([]);
      showToast("success", `Đã vô hiệu hóa ${selectedIds.length} sản phẩm.`);
      await loadAll();
    } catch (err) {
      showToast("error", err?.message || "Thao tác hàng loạt gặp lỗi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveQuickStock(e) {
    e.preventDefault();
    if (submitting || !stockEdit) return;
    setSubmitting(true);
    try {
      await updateManagerProductStock(stockEdit.id, stockEdit.inStock);
      showToast("success", `Đã cập nhật tồn kho "${stockEdit.name}" → ${stockEdit.inStock} cái.`);
      setStockEdit(null);
      await loadAll();
    } catch (err) {
      showToast("error", err?.message || "Không thể cập nhật tồn kho.");
    } finally {
      setSubmitting(false);
    }
  }

  const lowStockCount = products.filter(isLowStock).length;

  return (
    <div className="stf-page">
      {toast && (
        <div
          role="status"
          style={{
            padding: "12px 16px",
            borderRadius: 10,
            marginBottom: 14,
            fontWeight: 600,
            fontSize: 14,
            background: toast.type === "error" ? "#FEF2F2" : "#ECFDF5",
            color: toast.type === "error" ? "#B91C1C" : "#065F46",
            border: `1px solid ${toast.type === "error" ? "#FECACA" : "#A7F3D0"}`,
          }}
        >
          {toast.type === "error" ? "⚠ " : "✓ "}
          {toast.text}
        </div>
      )}

      <div className="stf-card">
        <div className="stf-filter-bar" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div className="stf-input-icon" style={{ minWidth: 260, flex: 1 }}>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo Tên sản phẩm, SKU, Socket..."
            />
          </div>

          <div className="stf-filter-controls" style={{ flexWrap: "wrap", gap: 8 }}>
            <select
              className="stf-select"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc danh mục"
            >
              <option value="all">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              className="stf-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc trạng thái"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang kinh doanh</option>
              <option value="inactive">Đã ẩn / Ngừng bán</option>
            </select>

            <button
              type="button"
              className={lowStockOnly ? "stf-btn-primary" : "stf-btn-ghost"}
              onClick={() => {
                const next = !lowStockOnly;
                setLowStockOnly(next);
                setPage(1);
                if (next) setSearchParams({ lowStock: "1" }, { replace: true });
                else setSearchParams({}, { replace: true });
              }}
            >
              ⚠ Tồn kho thấp ≤ 5 ({lowStockCount})
            </button>

            {selectedIds.length > 0 && (
              <button type="button" className="stf-btn-ghost" onClick={handleBulkDisable}>
                Ẩn hàng loạt ({selectedIds.length})
              </button>
            )}

            <button type="button" className="stf-btn-primary" onClick={openCreateModal}>
              + Thêm sản phẩm mới
            </button>
          </div>
        </div>

        <div className="stf-table-wrap">
          <table className="stf-table">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    checked={pageItems.length > 0 && pageItems.every((p) => selectedIds.includes(p.id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds((prev) => [...new Set([...prev, ...pageItems.map((p) => p.id)])]);
                      } else {
                        const pageSet = new Set(pageItems.map((p) => p.id));
                        setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
                      }
                    }}
                    aria-label="Chọn tất cả trang này"
                  />
                </th>
                <th>Sản phẩm &amp; SKU</th>
                <th>Danh mục</th>
                <th>Giá bán</th>
                <th>Tồn kho</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: "right" }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 32 }}>
                    Đang tải danh mục sản phẩm...
                  </td>
                </tr>
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "#6B7280" }}>
                    Không tìm thấy sản phẩm phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                pageItems.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                          )
                        }
                        aria-label={`Chọn ${p.name}`}
                      />
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <img
                          src={p.image || "/images/catalog-placeholder.svg"}
                          alt={p.name}
                          style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover", border: "1px solid #E5E7EB" }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, color: "#1A1A1A" }}>{p.name}</div>
                          <div style={{ fontSize: 12, color: "#6B7280" }}>
                            SKU: <code>{p.id}</code>
                            {p.socket ? ` · Socket: ${p.socket}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{p.category}</td>
                    <td style={{ fontWeight: 700, color: "#D70018" }}>{formatPrice(p.price)}</td>
                    <td>
                      <button
                        type="button"
                        className={`stf-pill ${p.inStock < 5 ? "is-red" : "is-green"}`}
                        style={{ cursor: "pointer", border: "none" }}
                        title="Bấm để cập nhật nhanh tồn kho"
                        onClick={() => setStockEdit({ id: p.id, name: p.name, inStock: p.inStock })}
                      >
                        {p.inStock} cái ✎
                      </button>
                    </td>
                    <td>
                      <span className={`stf-pill ${p.isActive ? "is-green" : "is-gray"}`}>
                        {p.isActive ? "Đang bán" : "Đã ẩn"}
                      </span>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        className="stf-btn-ghost stf-btn-sm"
                        onClick={() => openEditModal(p)}
                      >
                        Sửa
                      </button>{" "}
                      <button
                        type="button"
                        className="stf-btn-ghost stf-btn-sm"
                        onClick={() => handleToggleActive(p)}
                      >
                        {p.isActive ? "Ẩn" : "Mở bán"}
                      </button>{" "}
                      <button
                        type="button"
                        className="stf-btn-ghost stf-btn-sm"
                        style={{ color: "#DC2626" }}
                        onClick={() => handleHardDelete(p)}
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderTop: "1px solid #EEF0F3" }}>
          <span style={{ fontSize: 13, color: "#6B7280" }}>
            Hiển thị {pageItems.length} / {filtered.length} sản phẩm (Trang {safePage}/{totalPages})
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="stf-btn-ghost stf-btn-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ‹ Trước
            </button>
            <button
              type="button"
              className="stf-btn-ghost stf-btn-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Sau ›
            </button>
          </div>
        </div>
      </div>

      {/* Quick Stock Update Modal */}
      {stockEdit && (
        <div className="stf-modal-backdrop" onClick={() => setStockEdit(null)}>
          <div className="stf-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="stf-modal-head">
              <h3>Cập nhật tồn kho nhanh</h3>
              <button type="button" className="stf-btn-ghost" onClick={() => setStockEdit(null)}>✕</button>
            </div>
            <form onSubmit={handleSaveQuickStock} style={{ padding: 20, display: "grid", gap: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{stockEdit.name}</div>
              <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
                Số lượng tồn kho mới
                <input
                  type="number"
                  min={0}
                  className="stf-input"
                  value={stockEdit.inStock}
                  onChange={(e) => setStockEdit((prev) => ({ ...prev, inStock: Number(e.target.value) }))}
                  required
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="stf-btn-ghost" onClick={() => setStockEdit(null)}>Hủy</button>
                <button type="submit" className="stf-btn-primary">Lưu tồn kho</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal with Dynamic JSONB Specs */}
      {modalMode && (
        <div className="stf-modal-backdrop" onClick={closeModal}>
          <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Thông tin sản phẩm" className="stf-modal product-editor" style={{ maxWidth: 720, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div className="stf-modal-head">
              <h3>{modalMode === "create" ? "Thêm sản phẩm mới" : `Chỉnh sửa sản phẩm (${form.id})`}</h3>
              <button type="button" className="stf-btn-ghost" onClick={closeModal}>✕</button>
            </div>
            <form onSubmit={handleSaveProduct} style={{ padding: 20, display: "grid", gap: 14 }}>
              {formError && (
                <div style={{ padding: "10px 14px", borderRadius: 8, background: "#FEF2F2", color: "#B91C1C", fontSize: 13, fontWeight: 600 }}>
                  ⚠ {formError}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                  Mã sản phẩm / SKU *
                  <input
                    className="stf-input"
                    value={form.id}
                    disabled={modalMode === "edit"}
                    onChange={(e) => setForm((p) => ({ ...p, id: e.target.value }))}
                    placeholder="vd: cpu-intel-i5-14600k"
                    required
                  />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                  Danh mục *
                  <select
                    className="stf-select"
                    value={form.categoryId}
                    onChange={(e) => handleCategoryChangeInForm(e.target.value)}
                    required
                  >
                    <option value="">-- Chọn danh mục --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                Tên sản phẩm *
                <input
                  className="stf-input"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="VD: Intel Core i5-14600K 14 Nhân 20 Luồng"
                  required
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                  Giá bán (VNĐ) *
                  <input
                    type="number"
                    min={0}
                    className="stf-input"
                    value={form.price}
                    onChange={(e) => setForm((p) => ({ ...p, price: Number(e.target.value) }))}
                    required
                  />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                  Tồn kho *
                  <input
                    type="number"
                    min={0}
                    className="stf-input"
                    value={form.inStock}
                    onChange={(e) => setForm((p) => ({ ...p, inStock: Number(e.target.value) }))}
                    required
                  />
                </label>
                {[["brand","Thương hiệu",100],["warranty","Bảo hành",150]].map(([key,label,maxLength]) =>
                  <label key={key}>{label}<input className="stf-input" maxLength={maxLength} value={form[key]}
                    onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} /></label>)}
              </div>

              <section className="product-cover">
                <img src={preview || form.image} alt="Xem trước ảnh đại diện" />
                <label>Ảnh đại diện
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || file.size === 0) {
                      setFormError("Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB."); event.target.value=""; setPhoto(null); return;
                    }
                    setFormError(""); setPhoto(file);
                  }} />
                  <small>JPG, PNG hoặc WebP · tối đa 5 MB</small>
                </label>
              </section>

              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>
                Mô tả sản phẩm
                <textarea
                  rows={2}
                  className="stf-input"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </label>

              {/* Dynamic JSONB Specifications Editor */}
              <div style={{ padding: 14, borderRadius: 10, background: "#F9FAFB", border: "1px solid #E5E7EB" }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                  Thông số kỹ thuật · {categoryName}
                </div>
                <div className="product-spec-grid">
                  {schema.fields.map(field => <label key={field.label}>
                    {field.label}
                    <input className="stf-input" type={field.numeric ? "number" : "text"} min={field.numeric ? 1 : undefined}
                      max={field.numeric ? 10000 : undefined} maxLength={field.key ? 40 : 180}
                      list={field.suggestions ? `choices-${field.key}` : undefined}
                      placeholder={field.hint || field.suggestions?.[0] || ""}
                      value={form.values[field.label] || ""} onChange={e => {
                        const value = e.target.value;
                        setForm(prev => ({...prev,values:{...prev.values,[field.label]:value}}));
                      }}/>
                    {field.suggestions && <datalist id={`choices-${field.key}`}>{field.suggestions.map(value => <option key={value} value={value}/>)}</datalist>}
                  </label>)}
                </div>
                <strong>Thông số bổ sung</strong>
                <div style={{ display: "grid", gap: 8 }}>
                  {form.specs.map((spec, idx) => (
                    <div key={idx} style={{ display: "flex", gap: 8 }}>
                      <input
                        className="stf-input"
                        style={{ flex: 1 }}
                        value={spec}
                        onChange={(e) => updateSpecAt(idx, e.target.value)}
                      />
                      <button
                        type="button"
                        className="stf-btn-ghost stf-btn-sm"
                        onClick={() => removeSpecAt(idx)}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="stf-input"
                      style={{ flex: 1 }}
                      value={newSpecText}
                      onChange={(e) => setNewSpecText(e.target.value)}
                      placeholder="Thêm thuộc tính tùy chỉnh (VD: Xung nhịp: 5.3GHz)"
                    />
                    <button type="button" className="stf-btn-ghost stf-btn-sm" onClick={addCustomSpec}>
                      + Thêm thuộc tính
                    </button>
                  </div>
                </div>
              </div>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                Đang mở bán (hiển thị trên Cửa hàng &amp; PC Builder)
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="stf-btn-ghost" onClick={closeModal}>Hủy</button>
                <button type="submit" className="stf-btn-primary" disabled={submitting}>
                  {submitting ? "Đang lưu..." : modalMode === "create" ? "Tạo sản phẩm" : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
