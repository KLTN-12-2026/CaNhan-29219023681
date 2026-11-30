import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { searchProductPreview, isApiConfigured } from "../services/api.js";
import { formatPrice } from "../utils/format.js";

export function CatalogSearch() {
  const navigate = useNavigate();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [matches, setMatches] = useState([]);
  const [index, setIndex] = useState(-1);
  const term = query.trim();
  const open = focused && matches.length > 0;

  useEffect(() => {
    if (!focused || term.length < 2 || !isApiConfigured()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await searchProductPreview(term, controller.signal);
        if (!controller.signal.aborted) setMatches(response.items);
      } catch {
        if (!controller.signal.aborted) setMatches([]);
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [focused, term]);

  function edit(value) {
    setQuery(value);
    setIndex(-1);
    setMatches([]);
    setFocused(true);
  }

  function close() {
    setFocused(false);
    setMatches([]);
    setIndex(-1);
  }

  function visit(product) {
    close();
    navigate(product ? `/products/${encodeURIComponent(product.id)}` : `/products?q=${encodeURIComponent(term)}`);
  }

  function handleKeys(event) {
    if (event.key === "Escape") { close(); return; }
    if (event.key === "Enter" && open && index >= 0 && !event.nativeEvent.isComposing) {
      event.preventDefault();
      visit(matches[index]);
      return;
    }
    if (!open || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    setIndex(current => event.key === "ArrowDown" ? Math.min(current + 1, matches.length - 1)
      : current <= 0 ? matches.length - 1 : current - 1);
  }

  return <form className="nc-search-form" role="search" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }} onSubmit={event => { event.preventDefault(); visit(open && index >= 0 ? matches[index] : null); }}>
    <input role="combobox" aria-label="Tìm kiếm sản phẩm" aria-autocomplete="list" aria-expanded={open}
      aria-controls={listId} aria-activedescendant={open && index >= 0 ? `${listId}-${index}` : undefined}
      placeholder="Tìm tên linh kiện, mã SKU, thương hiệu…" value={query} maxLength={180}
      onFocus={() => setFocused(true)} onChange={event => edit(event.target.value)} onKeyDown={handleKeys} />
    {query && <button type="button" className="nc-search-clear" onClick={() => edit("")} aria-label="Xóa tìm kiếm">×</button>}
    <button type="submit" className="nc-search-btn" aria-label="Tìm kiếm">
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
        <circle cx="11" cy="11" r="7"/><path d="m16.65 16.65 4.35 4.35"/>
      </svg>
    </button>
    {open && <ul className="nc-search-results" id={listId} role="listbox" aria-label="Sản phẩm phù hợp">
      {matches.map((p, i) => <li key={p.id} id={`${listId}-${i}`} role="option" aria-selected={i === index}
        onMouseDown={e => e.preventDefault()} onClick={() => visit(p)}>
        <img src={p.image || "/images/catalog-placeholder.svg"} alt="" width="42" height="42" />
        <div><strong>{p.name}</strong><small>{p.sku} · {p.inStock > 0 ? formatPrice(p.price) : "Hết hàng"}</small></div>
      </li>)}
    </ul>}
  </form>;
}
