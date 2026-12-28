import "@orz/ui/page.css";
import "@fontsource-variable/space-grotesk/index.css";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { createThemeStore, ThemeProvider } from "@orz/ui/theme";
import { Badge } from "@orz/ui/components/badge";
import { Button } from "@orz/ui/components/button";
import { ModuleGrid } from "@orz/ui/components/card";
import { EmptyState } from "@orz/ui/components/empty-state";
import { LinkCard, LinkCardDescription, LinkCardTitle } from "@orz/ui/components/link-card";
import { Masthead } from "@orz/ui/components/masthead";
import { SegmentedControl, SegmentedControlItem } from "@orz/ui/components/segmented-control";
import { TabNav, TabNavLink } from "@orz/ui/components/tab-nav";
import { TooltipProvider } from "@orz/ui/components/tooltip";
import {
  CodeXml, Database, Ellipsis, Folder, Layers, LayoutGrid, List, Play, SearchX, Server, Star, ArrowUpRight, Plus,
} from "lucide-react";
import { load, store, groups, visibleServices } from "./catalog.js";
import { useCatalog } from "./useCatalog.js";
import { Hero, Install, Logo, ThemePicker } from "./Widgets.jsx";
import { Editor } from "./Editor.jsx";
import { themeOptions } from "./themes.js";
import "./style.css";

const themeStore = createThemeStore(themeOptions);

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
      <TabNav aria-label="服务分类" overflowLabel="更多分类" overflowCurrentLabel={(name) => "更多分类，当前为" + name}>
        {tabs.map(([key, label, Icon]) =>
          <TabNavLink key={key} current={category === key} asChild>
            <button type="button" onClick={() => select(key)}>
              <Icon />{label}
              {key === "all" && <Badge variant="secondary">{items.length}</Badge>}
            </button>
          </TabNavLink>)}
      </TabNav>
      <SegmentedControl aria-label="视图切换" value={layout} onValueChange={changeLayout}>
        <SegmentedControlItem value="grid" aria-label="网格视图" title="网格视图"><LayoutGrid /></SegmentedControlItem>
        <SegmentedControlItem value="list" aria-label="列表视图" title="列表视图"><List /></SegmentedControlItem>
      </SegmentedControl>
    </div>
  );
}

function ServiceCard({ service, layout, starred, toggle, edit }) {
  const { name, icon, url, description, category } = service;
  const favoriteLabel = (starred ? "取消收藏 " : "收藏 ") + name;
  return (
    <article className="service">
      <LinkCard variant={layout === "list" ? "row" : "card"} size="sm" className="service-link"
        href={url} target="_blank" rel="noopener noreferrer" title={url}>
        <Logo name={icon} />
        <div className="details">
          <h2><LinkCardTitle>{name}</LinkCardTitle></h2>
          <LinkCardDescription className="description">{description || category}</LinkCardDescription>
        </div>
        <span className="address">{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
        <ArrowUpRight className="arrow" aria-hidden="true" size={16} />
      </LinkCard>
      <div className="card-actions">
        <Button variant="ghost" size="icon" aria-pressed={starred} onClick={toggle}
          aria-label={favoriteLabel} title={favoriteLabel}>
          <Star className={starred ? "lit" : ""} fill={starred ? "currentColor" : "none"} />
        </Button>
        {edit && <Button variant="ghost" size="icon" aria-label={"编辑 " + name} title="编辑服务" onClick={edit}>
          <Ellipsis />
        </Button>}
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
      <Masthead asChild><header>
        <div className="wrap top">
          <h1>
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <rect width="64" height="64" rx="14" fill="var(--orz-primary)" />
              <path fill="var(--orz-primary-foreground)" d="M10 16h12l14 16-14 16H10l14-16zm23 24h21v8H33z" />
            </svg>
            DASHELL
          </h1>
          <div role="status" className={"connection " + status} title="导航清单同步状态">
            {status === "online" ? readOnly ? "只读模式" : "已同步" : status === "offline" ? "离线" : "同步中"}
          </div>
          <Install />
          <ThemePicker />
          {writable && <Button onClick={() => setEditor({ snapshot: catalog })} aria-label="添加服务">
            <Plus /><span className="add-label">添加服务</span>
          </Button>}
        </div>
      </header></Masthead>
      <main className="wrap">
        <Hero query={query} change={setQuery} />
        {status === "offline" && <div className="notice" role="alert">
          {catalog.version ? "正在显示上次同步的清单，编辑暂不可用。" : "未能连接导航服务器。"}
          <Button variant="outline" onClick={refresh}>重新连接</Button>
        </div>}
        <Toolbar items={items} category={active} select={setCategory} layout={layout}
          changeLayout={(mode) => { store("layout", mode); setLayout(mode); }} />
        {visible.length > 0 && <ModuleGrid asChild className={"services " + layout}>
          <section aria-label="服务清单">
            {visible.map((s) =>
              <ServiceCard key={s.id} service={s} layout={layout} starred={favorites.includes(s.id)}
                toggle={() => toggle(s.id)} edit={writable ? () => setEditor({ item: s, snapshot: catalog }) : null} />)}
          </section>
        </ModuleGrid>}
        {!visible.length && status !== "loading" && <EmptyState icon={SearchX}
          title={query ? "没有匹配的服务" : active === "starred" ? "还没有收藏，点亮星标试试" : "暂无服务"}
          action={(query || active !== "all") && <Button variant="outline" onClick={reset}>查看全部服务</Button>} />}
      </main>
      {editor && <Editor {...editor} category={active} close={() => setEditor(null)} onSave={commit} />}
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <ThemeProvider store={themeStore}>
    <TooltipProvider><App /></TooltipProvider>
  </ThemeProvider>,
);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => console.warn("离线缓存未启用"));
}
