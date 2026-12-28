import React, { useEffect, useState } from "react";
import { Button } from "@orz/ui/components/button";
import { ConfirmDialog } from "@orz/ui/components/confirm-dialog";
import { DialogBody, DialogFooter } from "@orz/ui/components/dialog";
import { Field, FieldError } from "@orz/ui/components/field";
import { Input } from "@orz/ui/components/input";
import { Plus, Trash2 } from "lucide-react";
import { editService, groups, icons, normalizeURL, removeService } from "./catalog.js";
import { Logo, Modal } from "./Widgets.jsx";

function makeID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
}

export function useUnsavedChanges(dirty) {
  useEffect(() => {
    if (!dirty) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

function ServiceFields({ snapshot, item, change, submit, busy, setCanSave }) {
  const [icon, setIcon] = useState(item?.icon ?? "link");
  const names = snapshot.categories.map((group) => group.name);
  if (!names.length) names.push(...groups);
  const [selected, setSelected] = useState(() => item
    ? snapshot.categories.filter((group) => group.ids.includes(item.id)).map((group) => group.name)
    : [names[0]]);
  const [extra, setExtra] = useState("");

  useEffect(() => {
    setCanSave(selected.length > 0 || !!extra.trim());
  }, [selected, extra, setCanSave]);

  function build(form) {
    const service = {
      id: item?.id ?? makeID(),
      name: form.get("name").trim(),
      url: normalizeURL(form.get("url")),
      description: form.get("description").trim(),
      icon,
    };
    if (!service.name) throw new Error("请填写服务名称。");
    return editService(snapshot, service, extra.trim() ? [...selected, extra.trim()] : selected);
  }

  return <form id="editor" onSubmit={(e) => submit(e, build)} onChange={change}>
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
      <fieldset className="members">
        <legend>所属分类</legend>
        <p>至少选择一个分类。新加入的服务排在该分类末尾。</p>
        <div className="choices">
          {names.map((name) => <label key={name}>
            <input type="checkbox" checked={selected.includes(name)} onChange={(e) =>
              setSelected(e.target.checked ? [...selected, name] : selected.filter((n) => n !== name))} />
            {name}
          </label>)}
        </div>
        <Input maxLength={16} aria-label="新分类" placeholder="或输入新分类" value={extra}
          onChange={(e) => setExtra(e.target.value)} />
      </fieldset>
      <Field label="服务图标">
        <div className="icon-picker" role="group">
          {Object.entries(icons).map(([id, name]) =>
            <Button variant={icon === id ? "default" : "secondary"} type="button" key={id}
              aria-label={name} title={name} aria-pressed={icon === id} onClick={() => {
                if (id !== icon) change();
                setIcon(id);
              }}>
              <Logo name={id} />
            </Button>)}
        </div>
      </Field>
    </fieldset>
  </form>;
}

function CategoryFields({ snapshot, change, submit, busy }) {
  const [rows, setRows] = useState(() => snapshot.categories.map((group) => ({ ...group, key: group.name })));

  function build() {
    const categories = rows.map(({ name, ids }) => ({ name: name.trim(), ids }));
    if (categories.some(({ name }) => !name)) throw new Error("请填写分类名称。");
    if (new Set(categories.map((g) => g.name)).size !== rows.length) throw new Error("分类名称不能重复。");
    return { items: snapshot.items, categories };
  }

  function update(next) {
    setRows(next);
    change();
  }

  return <form id="editor" onSubmit={(e) => submit(e, build)}>
    <fieldset disabled={busy} className="fields">
      <p>重命名会保留分类内的顺序。删除分类前，请先将其中的服务移到其他分类。</p>
      {rows.map((row, i) => <div className="category-field" key={row.key}>
        <Input aria-label={"分类名称 " + (i + 1)} required maxLength={16} value={row.name}
          placeholder="分类名称" onChange={(e) => update(rows.map((r) => r === row ? { ...r, name: e.target.value } : r))} />
        <span>{row.ids.length} 项</span>
        <Button type="button" size="icon" variant="ghost" aria-label={"删除分类 " + row.name}
          disabled={!!row.ids.length} onClick={() => update(rows.filter((r) => r !== row))}><Trash2 /></Button>
      </div>)}
      <Button type="button" variant="outline" onClick={() => update([...rows, { name: "", ids: [], key: makeID() }])}>
        <Plus />新增分类
      </Button>
    </fieldset>
  </form>;
}

export function Editor({ item, manage, snapshot, close, onSave }) {
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  useUnsavedChanges(dirty || busy);

  async function save(build, deletedID) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await onSave(snapshot, build(), deletedID);
      close();
    } catch (err) {
      setBusy(false);
      setError(err.message);
    }
  }

  function submit(e, build) {
    e.preventDefault();
    if (confirm) return;
    const form = new FormData(e.currentTarget);
    save(() => build(form));
  }

  function cancel() {
    if (dirty) setConfirm("discard");
    else close();
  }

  const deleting = confirm === "delete";
  const Fields = manage ? CategoryFields : ServiceFields;
  return (
    <Modal title={manage ? "管理分类" : item ? "编辑服务" : "添加服务"} close={cancel} busy={busy}>
      <DialogBody>
        <Fields snapshot={snapshot} item={item} busy={busy} setCanSave={setCanSave} change={() => setDirty(true)} submit={submit} />
      </DialogBody>
      {error && !confirm && <FieldError role="alert">{error}</FieldError>}
      <DialogFooter>
        {item && <Button variant="outline" intent="danger" disabled={busy} className="delete"
          onClick={() => { setError(""); setConfirm("delete"); }}><Trash2 />删除</Button>}
        <Button variant="outline" disabled={busy} onClick={cancel}>取消</Button>
        <Button type="submit" form="editor" disabled={busy || !canSave}>{busy ? "保存中…" : "保存"}</Button>
      </DialogFooter>
      <ConfirmDialog open={!!confirm} onOpenChange={(open) => { if (!open && !busy) setConfirm(null); }}
        title={deleting ? "删除服务" : "放弃未保存的更改？"}
        description={deleting ? "确定从所有分类和共享清单中删除「" + item.name + "」？所有设备都会看到此更改。" : "已保存的操作会保留。"}
        destructive confirmLabel={deleting ? "确认删除" : "放弃更改"} cancelLabel={deleting ? "取消" : "继续编辑"}
        pending={busy} onConfirm={deleting ? () => save(() => removeService(snapshot, item.id), item.id) : close}>
        {deleting && error && <FieldError role="alert">{error}</FieldError>}
      </ConfirmDialog>
    </Modal>
  );
}
