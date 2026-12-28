import "@orz/ui/page.css";
import "@fontsource-variable/space-grotesk/index.css";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createThemeStore, ThemeProvider } from "@orz/ui/theme";
import { Button } from "@orz/ui/components/button";
import { EmptyState } from "@orz/ui/components/empty-state";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@orz/ui/components/tooltip";
import {
  ArrowUpDown, Check, CodeXml, Database, Ellipsis, Folder, Folders, Pencil, Play, Plus, SearchX, Server, Star,
} from "lucide-react";
import { groups, load, store, visibleCategories } from "./catalog.js";
import { customIcon } from "./icons.js";
import { useCatalog } from "./useCatalog.js";
import { Hero, Install, Logo, ThemePicker } from "./Widgets.jsx";
import { Editor } from "./Editor.jsx";
import { Order } from "./Order.jsx";
import { themeOptions } from "./themes.js";
import "./style.css";

const themeStore = createThemeStore(themeOptions);
const groupIcons = [Server, Play, Database, CodeXml];

function moveHighlight(event) {
  if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { left, width } = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--glint", (event.clientX - left) / width * 100 + "%");
}

function Dock({ items, favorites }) {
  const byID = new Map(items.map((s) => [s.id, s]));
  const links = favorites.map((id) => byID.get(id)).filter(Boolean);
  if (!links.length) return null;
  return <nav className="dock" aria-label="收藏快捷入口" onPointerMove={moveHighlight}
    onPointerLeave={(event) => event.currentTarget.style.removeProperty("--glint")}>
    <div className="dock-scroll">
      {links.map(({ id, url, icon, name }) => <Tooltip key={id} delayDuration={80}>
        <TooltipTrigger asChild>
          <a className="dock-item" href={url} target="_blank" rel="noopener noreferrer" aria-label={name}>
            <span className="dock-icon" data-icon={customIcon(icon) ? "custom" : icon}><Logo name={icon} /></span>
            <span className="dock-label">{name}</span>
          </a>
        </TooltipTrigger>
        <TooltipContent className="dock-tip" side="top" sideOffset={20} collisionPadding={10}>{name}</TooltipContent>
      </Tooltip>)}
    </div>
  </nav>;
}

function ServiceRow({ service, starred, toggle, edit }) {
  const { name, icon, url, description } = service;
  const label = (starred ? "取消收藏 " : "收藏 ") + name;
  return <article className="service">
    <a className="service-link" href={url} target="_blank" rel="noopener noreferrer" title={name + " · " + url}>
      <Logo name={icon} />
      <span className="details">
        <strong>{name}</strong>
        {description && <small>{description}</small>}
      </span>
      <span className="address">{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
    </a>
    {edit && <>
      <button aria-pressed={starred} onClick={toggle} aria-label={label} title={label}>
        <Star className={starred ? "lit" : ""} fill={starred ? "currentColor" : "none"} />
      </button>
      <button aria-label={"编辑 " + name} title="编辑服务和所属分类" aria-haspopup="dialog" onClick={edit}>
        <Ellipsis />
      </button>
    </>}
  </article>;
}

function App() {
  const { catalog, status, refresh, save } = useCatalog();
  const [favorites, setFavorites] = useState(() => {
    const ids = load("stars", ["pve", "jellyfin", "ha"]);
    return Array.isArray(ids) ? [...new Set(ids)] : [];
  });
  const [query, setQuery] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editor, setEditor] = useState(null);
  const [order, setOrder] = useState(null);
  const [notice, setNotice] = useState("");
  const writable = status === "online" && !catalog.readOnly;
  const editing = writable && editMode;
  const sorting = editing && order;
  const canEdit = editing && !sorting;
  // Keep the entire order and its If-Match version together across background refreshes.
  const current = sorting ? order.snapshot : catalog;
  const visible = visibleCategories(current, query);

  useEffect(() => {
    if (writable || !editMode) return;
    setEditMode(false);
    setEditor(null);
    setOrder(null);
    setNotice("已退出编辑模式，未提交的更改已取消。恢复可写后请核对清单。");
  }, [writable, editMode]);

  function toggle(id) {
    if (!canEdit) return;
    const next = favorites.includes(id) ? favorites.filter((star) => star !== id) : [id, ...favorites];
    store("stars", next);
    setFavorites(next);
  }

  async function commit(snapshot, next, deletedID) {
    if (!editing) throw new Error("当前无法编辑。");
    await save(snapshot, next);
    if (editor && !editor.item) setQuery("");
    if (deletedID && favorites.includes(deletedID)) toggle(deletedID);
  }

  function changeMode() {
    if (sorting) {
      setNotice("请先完成或取消当前排序。");
      document.querySelector(".ordering")?.scrollIntoView({ block: "center" });
      return;
    }
    setNotice("");
    setEditMode(!editMode);
  }

  function closeOrder() {
    setNotice("");
    setOrder(null);
    requestAnimationFrame(() => order.board.querySelector(".board-title button")?.focus({ preventScroll: true }));
  }

  return <>
    <div className="masthead">
      <header className={"wrap top" + (editing ? " editing" : "")}>
        <h1>
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="14" fill="var(--orz-primary)" />
            <path fill="var(--orz-primary-foreground)" d="M10 16h12l14 16-14 16H10l14-16zm23 24h21v8H33z" />
          </svg>
          DASHELL
        </h1>
        <div role="status" className={"connection " + status} title="导航清单同步状态">
          {status === "online" ? catalog.readOnly ? "只读模式" : "已同步" : status === "offline" ? "离线" : "同步中"}
        </div>
        <Install />
        <ThemePicker />
        {editing && <>
          <Button className="manage" variant="outline" aria-label="管理分类" title="管理分类" disabled={!!sorting}
            onClick={() => setEditor({ snapshot: catalog, manage: true })}><Folders /><span>管理分类</span></Button>
          <Button aria-label="添加服务" title="添加服务" disabled={!!sorting}
            onClick={() => setEditor({ snapshot: catalog })}><Plus /><span>添加服务</span></Button>
        </>}
        {writable && <Button className="mode" aria-pressed={editing} onClick={changeMode}
          variant={editing ? "secondary" : "default"}>
          {editing ? <><Check />完成编辑</> : <><Pencil />编辑</>}
        </Button>}
      </header>
      <Hero query={query} change={setQuery} disabled={!!sorting} />
    </div>
    <main className="wrap">
      {status === "online" && catalog.readOnly && <p className="mobile-status">只读模式</p>}
      {status === "offline" && <div className="notice" role="alert">
        {catalog.version ? "正在显示上次同步的清单，编辑暂不可用。" : "未能连接导航服务器。"}
        <Button variant="outline" onClick={refresh}>重新连接</Button>
      </div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      <div className="boards">
        {visible.map(({ name, services }, i) => {
          const index = groups.indexOf(name);
          const Icon = groupIcons[index] ?? Folder;
          const title = <h2><Icon /><span>{name}</span><small>{String(services.length).padStart(2, "0")}</small></h2>;
          const active = sorting && order.name === name;
          return <section key={name} aria-label={name} data-color={(index < 0 ? i : index) % 4}
            className={"board" + (active ? " ordering" : "")}>
            {active ? <Order {...order} services={services} title={title} save={commit} close={closeOrder} /> : <>
              <div className="board-title">
                {title}
                {canEdit && !query.trim() && services.length > 1 &&
                  <button aria-label={"排序 " + name} onClick={(e) => setOrder({ snapshot: catalog, name, board: e.currentTarget.closest(".board") })}>
                    <ArrowUpDown />排序
                  </button>}
              </div>
              {services.map((service) => <ServiceRow key={service.id} service={service}
                starred={favorites.includes(service.id)} toggle={() => toggle(service.id)}
                edit={canEdit ? () => setEditor({ item: service, snapshot: catalog }) : null} />)}
              {!services.length && <p className="no-links">{canEdit ? "点服务旁的「⋯」加入此分类" : "暂无服务"}</p>}
            </>}
          </section>;
        })}
      </div>
      {!visible.length && status !== "loading" && <EmptyState icon={SearchX}
        title={query.trim() ? "没有匹配的服务" : "暂无服务"}
        action={query.trim() && <Button variant="outline" onClick={() => setQuery("")}>查看全部服务</Button>} />}
    </main>
    {!query.trim() && <Dock items={current.items} favorites={favorites} />}
    {canEdit && editor && <Editor {...editor} close={() => setEditor(null)} onSave={commit} />}
  </>;
}

createRoot(document.getElementById("root")).render(
  <ThemeProvider store={themeStore}>
    <TooltipProvider><App /></TooltipProvider>
  </ThemeProvider>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => console.warn("离线缓存未启用"));
}
