import React, { useState } from "react";
import { Button } from "@orz/ui/components/button";
import { ConfirmDialog } from "@orz/ui/components/confirm-dialog";
import { DialogBody, DialogFooter } from "@orz/ui/components/dialog";
import { Field, FieldError } from "@orz/ui/components/field";
import { Input } from "@orz/ui/components/input";
import { Trash2 } from "lucide-react";
import { groups, icons, normalizeURL } from "./catalog.js";
import { Logo, Modal } from "./Widgets.jsx";

function makeID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
}

export function Editor({ item, snapshot, category, close, onSave }) {
  const [icon, setIcon] = useState(item?.icon ?? "link");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const categories = [...new Set([...groups, ...snapshot.items.map((s) => s.category)])];

  async function save(next, action) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await onSave(snapshot, next, action);
      close();
    } catch (err) {
      setBusy(false);
      setError(err.message);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (busy || confirm) return;
    const form = new FormData(e.currentTarget);
    try {
      const next = {
        id: item?.id ?? makeID(),
        name: form.get("name").trim(),
        url: normalizeURL(form.get("url")),
        description: form.get("description").trim(),
        category: form.get("category").trim(),
        icon,
      };
      if (!next.name || !next.category) throw new Error("请填写服务名称和分类。");
      save(next, item ? "edit" : "add");
    } catch (err) {
      setError(err.message);
    }
  }

  function changeConfirm(open) {
    if (busy) return;
    setError("");
    setConfirm(open);
  }

  return (
    <Modal title={item ? "编辑服务" : "添加服务"} close={close} busy={busy}>
      <DialogBody>
        <form id="service-form" onSubmit={submit} aria-busy={busy}>
          <fieldset disabled={busy} className="fields">
            <Field label="服务名称">
              <Input name="name" required maxLength={48} placeholder="例如 Jellyfin" defaultValue={item?.name} />
            </Field>
            <Field label="服务地址">
              <Input name="url" required maxLength={2048} placeholder="https://nas.home.arpa" defaultValue={item?.url}
                autoCapitalize="off" autoComplete="off" inputMode="url" spellCheck="false" />
            </Field>
            <Field label="描述（选填）">
              <Input name="description" maxLength={80} placeholder="服务的简短说明" defaultValue={item?.description} />
            </Field>
            <Field label="分类">
              <Input name="category" required maxLength={16} list="categories" placeholder="选择或输入新分类"
                defaultValue={item?.category ?? (category.startsWith("group:") ? category.slice(6) : groups[0])} />
            </Field>
            <datalist id="categories">{categories.map((g) => <option key={g} value={g} />)}</datalist>
            <Field label="服务图标">
              <div className="icon-picker" role="group">
                {Object.entries(icons).map(([id, name]) =>
                  <Button variant={icon === id ? "default" : "secondary"} type="button" key={id}
                    aria-label={name} title={name} aria-pressed={icon === id} onClick={() => setIcon(id)}>
                    <Logo name={id} />
                  </Button>)}
              </div>
            </Field>
          </fieldset>
        </form>
      </DialogBody>
      {error && !confirm && <FieldError role="alert">{error}</FieldError>}
      <DialogFooter>
        {item && <Button variant="outline" intent="danger" disabled={busy} className="delete"
          onClick={() => changeConfirm(true)}><Trash2 />删除</Button>}
        <Button variant="outline" disabled={busy} onClick={close}>取消</Button>
        <Button type="submit" form="service-form" disabled={busy}>{busy ? "保存中…" : "保存"}</Button>
      </DialogFooter>
      {item && <ConfirmDialog open={confirm} onOpenChange={changeConfirm} title="删除服务"
        description={"确定从共享清单中删除「" + item.name + "」？所有设备都会看到此更改。"}
        destructive confirmLabel="确认删除" cancelLabel="取消" pending={busy} onConfirm={() => save(item, "delete")}>
        {error && <FieldError role="alert">{error}</FieldError>}
      </ConfirmDialog>}
    </Modal>
  );
}
