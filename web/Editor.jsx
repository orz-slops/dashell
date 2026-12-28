import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { groups, icons, normalizeURL } from "./catalog.js";
import { Action, Logo, Modal } from "./Widgets.jsx";

function makeID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
}

export function Editor({ item, snapshot, category, close, onSave }) {
  const [icon, setIcon] = useState(item?.icon ?? "link");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const categories = [...new Set([...groups, ...snapshot.items.map((s) => s.category)])];

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    try {
      let next = item;
      if (!confirm) {
        const form = new FormData(e.currentTarget);
        next = {
          id: item?.id ?? makeID(),
          name: form.get("name").trim(),
          url: normalizeURL(form.get("url")),
          description: form.get("description").trim(),
          category: form.get("category").trim(),
          icon,
        };
        if (!next.name || !next.category) throw new Error("请填写服务名称和分类。");
      }
      setBusy(true);
      await onSave(snapshot, next, confirm ? "delete" : item ? "edit" : "add");
      close();
    } catch (err) {
      setBusy(false);
      setError(err.message);
    }
  }

  return (
    <Modal title={confirm ? "删除服务" : item ? "编辑服务" : "添加服务"} close={close} busy={busy}>
      <form onSubmit={submit} aria-busy={busy}>
        {confirm && <p>确定从共享清单中删除「{item.name}」？所有设备都会看到此更改。</p>}
        <fieldset hidden={confirm} disabled={busy || confirm}>
          <label>服务名称
            <input name="name" required maxLength={48} placeholder="例如 Jellyfin" defaultValue={item?.name} />
          </label>
          <label>服务地址
            <input name="url" required maxLength={2048} placeholder="https://nas.home.arpa" defaultValue={item?.url}
              autoCapitalize="off" autoComplete="off" inputMode="url" spellCheck="false" />
          </label>
          <label>描述（选填）
            <input name="description" maxLength={80} placeholder="服务的简短说明" defaultValue={item?.description} />
          </label>
          <label>分类
            <input name="category" required maxLength={16} list="categories" placeholder="选择或输入新分类"
              defaultValue={item?.category ?? (category.startsWith("group:") ? category.slice(6) : groups[0])} />
          </label>
          <datalist id="categories">{categories.map((g) => <option key={g} value={g} />)}</datalist>
          <div className="icon-label">服务图标</div>
          <div className="icon-picker">
            {Object.entries(icons).map(([id, name]) =>
              <button type="button" key={id} aria-label={name} title={name} aria-pressed={icon === id}
                onClick={() => setIcon(id)}><Logo name={id} /></button>)}
          </div>
        </fieldset>
        {error && <p role="alert" className="warning">{error}</p>}
        <div className="modal-actions">
          {item && !confirm &&
            <button className="delete-link" type="button" disabled={busy} onClick={() => { setError(""); setConfirm(true); }}>
              <Trash2 size={16} />删除
            </button>}
          <button type="button" className="secondary" disabled={busy}
            onClick={() => { if (confirm) { setConfirm(false); setError(""); } else close(); }}>取消</button>
          <Action type="submit" disabled={busy} className={confirm ? "danger" : ""}>
            {busy ? "保存中…" : confirm ? "确认删除" : "保存"}
          </Action>
        </div>
      </form>
    </Modal>
  );
}
