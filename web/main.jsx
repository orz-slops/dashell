import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CodeXml, Database, Ellipsis, Folder, Layers, LayoutGrid, List, Play, SearchX, Server, Star, ArrowUpRight,
} from "lucide-react";
import { load, store, groups, visibleServices } from "./catalog.js";
import { useCatalog } from "./useCatalog.js";
import { AddButton, Hero, Install, Logo } from "./Widgets.jsx";
import { Editor } from "./Editor.jsx";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";

const groupIcons = [Server, Play, Database, CodeXml];

function Toolbar({ items, category, select, layout, changeLayout }) {
  const categories = new Set(items.map((s) => s.category));
  const names = [...new Set([...groups, ...categories])].filter((name) => categories.has(name));
  const tabs = [
    ["all", "全部服务", Layers],
    ["starred", "我的收藏", Star],
    ...names.map((name) => ["group:" + name, name, groupIcons[groups.indexOf(name)] ?? Folder]),
  ];
  return (
    <div className="toolbar">
      <nav aria-label="服务分类">
        {tabs.map(([key, label, Icon]) =>
          <button key={key} aria-pressed={category === key} onClick={() => select(key)}>
            <Icon size={17} />{label}{key === "all" && <span className="count">{items.length}</span>}
          </button>)}
      </nav>
      <div className="layout" role="group" aria-label="视图切换">
        <button aria-label="网格视图" aria-pressed={layout === "grid"} onClick={() => changeLayout("grid")}><LayoutGrid /></button>
        <button aria-label="列表视图" aria-pressed={layout === "list"} onClick={() => changeLayout("list")}><List /></button>
      </div>
    </div>
  );
}

function Card({ service, starred, toggle, edit }) {
  const { name, icon, url, description, category } = service;
  return (
    <article className="card">
      <a className="service-link" href={url} target="_blank" rel="noopener noreferrer" title={url}>
        <Logo name={icon} />
        <div className="details">
          <h2>{name}</h2>
          <p>{description || category}</p>
        </div>
        <span className="address">{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
        <ArrowUpRight className="arrow" aria-hidden="true" size={17} />
      </a>
      <div className="card-actions">
        <button className="icon-button star" aria-pressed={starred} onClick={toggle}
          aria-label={(starred ? "取消收藏 " : "收藏 ") + name}><Star fill={starred ? "currentColor" : "none"} /></button>
        {edit && <button className="icon-button edit" aria-label={"编辑 " + name} title="编辑服务" onClick={edit}><Ellipsis /></button>}
      </div>
    </article>
  );
}

function App() {
  const { catalog, status, refresh, save } = useCatalog();
  const { items, readOnly } = catalog;
  const [favorites, setFavorites] = useState(() => load("stars", ["pve", "jellyfin", "ha"]));
  const [layout, setLayout] = useState(() => load("layout", "grid"));
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState(null);
  const writable = status === "online" && !readOnly;
  const active = category.startsWith("group:") && !items.some((s) => "group:" + s.category === category)
    ? "all" : category;
  const visible = visibleServices(items, active, favorites, query);

  function toggle(id) {
    const next = favorites.includes(id) ? favorites.filter((star) => star !== id) : [...favorites, id];
    store("stars", next);
    setFavorites(next);
  }
  function reset() { setCategory("all"); setQuery(""); }
  async function commit(snapshot, next, action) {
    await save(snapshot, next, action);
    if (action === "add") reset();
    if (action === "delete" && favorites.includes(next.id)) toggle(next.id);
  }

  return (
    <>
      <header>
        <div className="wrap top">
          <h1><img src="/icon.svg" alt="" />DASHELL</h1>
          <div role="status" className={"connection " + status} title="导航清单同步状态">
            {status === "online" ? readOnly ? "只读模式" : "已同步" : status === "offline" ? "离线" : "同步中"}
          </div>
          <Install />
          {writable && <AddButton onClick={() => setEditor({ snapshot: catalog })} />}
        </div>
      </header>
      <main className="wrap">
        <Hero query={query} change={setQuery} />
        {status === "offline" && <div className="notice" role="alert">
          {catalog.version ? "正在显示上次同步的清单，编辑暂不可用。" : "未能连接导航服务器。"}
          <button onClick={refresh}>重新连接</button>
        </div>}
        <Toolbar items={items} category={active} select={setCategory} layout={layout}
          changeLayout={(mode) => { store("layout", mode); setLayout(mode); }} />
        <section aria-label="服务清单" className={"services " + layout}>
          {visible.map((s) =>
            <Card key={s.id} service={s} starred={favorites.includes(s.id)} toggle={() => toggle(s.id)}
              edit={writable ? () => setEditor({ item: s, snapshot: catalog }) : null} />)}
        </section>
        {!visible.length && status !== "loading" && <div className="empty">
          <SearchX size={34} />
          <h2>{query ? "没有匹配的服务" : active === "starred" ? "还没有收藏，点亮星标试试" : "暂无服务"}</h2>
          {(query || active !== "all") && <button className="secondary" onClick={reset}>查看全部服务</button>}
        </div>}
      </main>
      {editor && <Editor {...editor} category={active} close={() => setEditor(null)} onSave={commit} />}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => console.warn("离线缓存未启用"));
}
