import React, { useEffect, useRef, useState } from "react";
import { Button } from "@orz/ui/components/button";
import { Field, FieldError } from "@orz/ui/components/field";
import { FileDrop, FileDropTrigger } from "@orz/ui/components/file-drop";
import { Input } from "@orz/ui/components/input";
import { Store, Upload } from "lucide-react";
import { icons } from "./catalog.js";
import { appStoreIcon, customIcon, fileIcon } from "./icons.js";
import { Logo } from "./Widgets.jsx";

export function IconPicker({ icon, select, disabled, loading, setLoading }) {
  const [showStore, setShowStore] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);

  function choose(value) {
    setError("");
    setShowStore(false);
    select(value);
  }

  async function load(file) {
    if (disabled || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      const value = await (file ? fileIcon(file) : appStoreIcon(link, controller.signal));
      if (!controller.signal.aborted) choose(value);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      pending.current = null;
      setLoading(false);
    }
  }

  const label = customIcon(icon) ? "自定义图标" : icons[icon] ?? icons.link;
  return <Field label="服务图标">
    <FileDrop className="icon-field" disabled={disabled || loading} accept="image/png,image/svg+xml,.png,.svg"
      onFile={load} onReject={() => setError("请选择 SVG 或 PNG 图片。")} onChange={(event) => event.stopPropagation()}>
      <div className="icon-actions">
        <span className="icon-preview" role="img" aria-label={"当前图标：" + label} title={label}>
          <Logo name={icon} />
        </span>
        <FileDropTrigger><Upload />上传图标</FileDropTrigger>
        <Button type="button" variant="outline" aria-expanded={showStore} disabled={loading}
          onClick={() => { setError(""); setShowStore(!showStore); }}>
          <Store />App Store
        </Button>
      </div>
      {showStore && <div className="store-link">
        <Input aria-label="App Store 链接" placeholder="粘贴 App Store 链接" inputMode="url"
          autoFocus autoComplete="off" autoCapitalize="off" spellCheck="false" maxLength={2048}
          value={link} disabled={loading} onChange={(e) => { setLink(e.target.value); setError(""); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              load();
            }
          }} />
        <Button type="button" variant="secondary" disabled={!link.trim() || loading} onClick={() => load()}>获取图标</Button>
      </div>}
      {error ? <FieldError role="alert">{error}</FieldError> :
        <p role="status">{loading ? "正在处理图标…" : showStore ? "仅向 Apple 查询应用 ID 和商店地区。" :
          "可拖放或粘贴 SVG、PNG 图片，最大 2 MB。"}</p>}
      <div className="icon-picker" role="group" aria-label="内置图标">
        {Object.entries(icons).map(([id, name]) =>
          <Button variant={icon === id ? "default" : "secondary"} type="button" key={id} disabled={loading}
            aria-label={name} title={name} aria-pressed={icon === id} onClick={() => choose(id)}>
            <Logo name={id} />
          </Button>)}
      </div>
    </FileDrop>
  </Field>;
}
