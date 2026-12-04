import { useEffect, useRef } from "react";

export function useDialogFocus(open, close) {
  const dialog = useRef(null);
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const previous = document.activeElement;
    const panel = dialog.current;
    const controls = () => [...panel.querySelectorAll('button, input, textarea, select, a[href], [tabindex="0"]')]
      .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
    (controls()[0] || panel).focus();
    function handle(event) {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); }
      if (event.key !== "Tab") return;
      const all = controls();
      const first = all[0] || panel;
      const last = all.at(-1) || panel;
      if (!all.includes(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  return dialog;
}
