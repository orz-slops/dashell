import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useUnsavedChanges } from "./Editor.jsx";
import { Logo } from "./Widgets.jsx";

// Some touch browsers omit the click immediately after a drag. Handle a tap
// ending inside the same button and suppress its duplicate synthetic click.
function OrderButton({ children, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const button = ref.current;
    function tap(event) {
      if (event.touches.length || !event.cancelable) return;
      const { clientX, clientY } = event.changedTouches[0];
      if (!button.contains(document.elementFromPoint(clientX, clientY))) return;
      event.preventDefault();
      button.click();
    }
    button.addEventListener("touchend", tap, { passive: false });
    return () => button.removeEventListener("touchend", tap);
  }, []);
  return <button ref={ref} {...props}>{children}</button>;
}

export function Order({ title, services, snapshot, name, close, save }) {
  const [rows, setRows] = useState(services);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drag = useRef(null);
  const list = useRef(null);
  const dirty = rows.some((row, i) => row.id !== services[i].id);
  useUnsavedChanges(dirty || busy);

  useEffect(() => {
    list.current.querySelector(".grip").focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    function cancel(e) {
      if (e.key === "Escape" && !busy && !e.defaultPrevented && !e.isComposing &&
        !document.querySelector('[role="dialog"], [role="menu"], [role="tree"]')) close();
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [busy, close]);

  async function finish() {
    if (busy || drag.current) return;
    if (!dirty) return close();
    setBusy(true);
    setError("");
    try {
      const categories = snapshot.categories.map((group) =>
        group.name === name ? { name, ids: rows.map((s) => s.id) } : group);
      await save(snapshot, { items: snapshot.items, categories });
      close();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function move(from, to, source) {
    if (busy || drag.current || to < 0 || to >= rows.length || from === to) return;
    const next = rows.slice();
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    setRows(next);
    setMessage(row.name + " 已移至第 " + (to + 1) + " 位");
    if (source) {
      const element = source.closest(".sort-row");
      requestAnimationFrame(() => {
        const target = source.disabled ? element.querySelector(".grip") : source;
        target.focus({ preventScroll: true });
        element.scrollIntoView({ block: "nearest" });
      });
    }
  }

  function beginDrag(e, from) {
    if (!e.isPrimary || e.button !== 0 || drag.current || busy) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const elements = [...list.current.children];
    elements[from].classList.add("dragging");
    drag.current = { id: e.pointerId, start: e.clientY, elements, from, to: from, height: elements[from].offsetHeight };
  }

  function dragRow(e) {
    const active = drag.current;
    if (active?.id !== e.pointerId) return;
    const { elements, from, start, height } = active;
    const dy = Math.min((rows.length - from - 1) * height, Math.max(-from * height, e.clientY - start));
    const to = from + Math.round(dy / height);
    active.to = to;
    elements.forEach((el, i) => {
      const offset = i === from ? dy : i > from && i <= to ? -height : i < from && i >= to ? height : 0;
      el.style.transform = "translateY(" + offset + "px)";
    });
  }

  function endDrag(e) {
    if (drag.current?.id !== e.pointerId) return;
    const { from, to, elements } = drag.current;
    drag.current = null;
    elements.forEach((el) => el.style.removeProperty("transform"));
    elements[from].classList.remove("dragging");
    if (e.type === "pointerup") move(from, to);
  }

  return <>
    <div className="board-title">
      {title}
      <OrderButton disabled={busy} onClick={close}>取消</OrderButton>
      <OrderButton className="save-order" disabled={busy} onClick={finish}>{busy ? "保存中…" : "完成"}</OrderButton>
    </div>
    {error && <p role="alert" className="warning">{error}</p>}
    <div ref={list} onPointerMove={dragRow} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
      {rows.map(({ id, icon, name }, i) => <article className="sort-row" key={id}>
        <button className="grip" title="拖动或按上下方向键排序" aria-label={"移动 " + name}
          aria-keyshortcuts="ArrowUp ArrowDown" disabled={busy} onPointerDown={(e) => beginDrag(e, i)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            move(i, i + (e.key === "ArrowDown" ? 1 : -1), e.currentTarget);
          }}><GripVertical /></button>
        <Logo name={icon} /><strong>{name}</strong>
        <button disabled={busy || i === 0} aria-label={"上移 " + name}
          onClick={(e) => move(i, i - 1, e.currentTarget)}><ArrowUp /></button>
        <button disabled={busy || i === rows.length - 1} aria-label={"下移 " + name}
          onClick={(e) => move(i, i + 1, e.currentTarget)}><ArrowDown /></button>
      </article>)}
    </div>
    <div role="status" className="sr-only">{message}</div>
  </>;
}
