export const groups = ["基础设施", "影音娱乐", "存储备份", "开发工具"];
export const icons = {
  link: "链接", proxmox: "Proxmox", jellyfin: "Jellyfin", home: "Home Assistant",
  immich: "Immich", portainer: "Portainer", grafana: "Grafana", nextcloud: "Nextcloud",
  gitea: "Gitea", adguard: "AdGuard", qb: "qBittorrent", code: "Code Server", truenas: "TrueNAS",
};

export function normalizeURL(value) {
  const text = value.trim();
  const message = "请输入完整的 HTTP 或 HTTPS 地址，地址中不能包含账号或密码。";
  if (!/^https?:\/\/[^/]/i.test(text) || /[\s\\]/.test(text)) throw new Error(message);
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(message);
  }
  if (url.username || url.password || url.href.length > 2048) throw new Error(message);
  return url.href;
}

// Older servers return an array. Older offline snapshots wrap it in { items, version, readOnly }.
export function normalizeCatalog(data) {
  const source = Array.isArray(data) ? { items: data } : data;
  const invalid = () => { throw new Error("服务清单格式有误。"); };
  if (!Array.isArray(source?.items)) invalid();
  const services = new Set();
  for (const item of source.items) {
    if (!item?.id || services.has(item.id) || !item.name || !/^https?:\/\//i.test(item.url)) invalid();
    services.add(item.id);
  }
  if (source.categories === undefined) {
    const groups = new Map();
    const items = source.items.map(({ category, ...item }) => {
      if (!category?.trim()) invalid();
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(item.id);
      return item;
    });
    return { ...source, items, categories: Array.from(groups, ([name, ids]) => ({ name, ids })) };
  }
  if (!Array.isArray(source.categories)) invalid();
  const names = new Set();
  const assigned = new Set();
  for (const { name, ids } of source.categories) {
    if (!name?.trim() || names.has(name) || !Array.isArray(ids) || new Set(ids).size !== ids.length) invalid();
    names.add(name);
    for (const id of ids) {
      if (!services.has(id)) invalid();
      assigned.add(id);
    }
  }
  if (assigned.size !== services.size) invalid();
  return source;
}

export function visibleCategories({ items, categories }, search) {
  const byID = new Map(items.map((item) => [item.id, item]));
  const query = search.trim().toLowerCase();
  const words = query.split(/\s+/);
  return categories.map(({ name, ids }) => {
    const services = ids.map((id) => byID.get(id)).filter((s) => {
      if (!query) return true;
      const text = [s.name, s.description, s.url, name].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    });
    return { name, services };
  }).filter((group) => !query || group.services.length);
}

export function editService({ items, categories }, item, names) {
  const selected = new Set(names);
  if (!selected.size) throw new Error("请至少选择一个分类。");
  const next = categories.map(({ name, ids }) => {
    const keep = selected.delete(name);
    if (keep === ids.includes(item.id)) return { name, ids };
    return { name, ids: keep ? [...ids, item.id] : ids.filter((id) => id !== item.id) };
  });
  for (const name of selected) next.push({ name, ids: [item.id] });
  return {
    items: items.some((s) => s.id === item.id) ? items.map((s) => s.id === item.id ? item : s) : [...items, item],
    categories: next,
  };
}

export function removeService({ items, categories }, id) {
  return {
    items: items.filter((s) => s.id !== id),
    categories: categories.map((group) => ({ ...group, ids: group.ids.filter((member) => member !== id) })),
  };
}

export function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("dashell:" + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function store(key, data) {
  try {
    localStorage.setItem("dashell:" + key, JSON.stringify(data));
  } catch {
    // Private browsing may block storage. The current tab still works.
  }
}

export async function requestCatalog(previous, next) {
  const options = next ? {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": previous.version },
    body: JSON.stringify({ items: next.items, categories: next.categories }),
  } : {};
  const response = await fetch("/api/services", { ...options, signal: AbortSignal.timeout(8000) });
  if (response.status === 412) throw new Error("清单已被其他设备更新，请取消本次操作，核对最新清单后重新编辑。");
  if (response.status === 405) throw new Error("清单为只读，无法保存。", { cause: 405 });
  if (response.status === 413) throw new Error("清单过大，请将部分自定义图标换成内置图标后再保存。");
  if (!response.ok) throw new Error("无法保存，请检查清单内容和服务器连接。");
  const data = await response.json();
  const version = response.headers.get("ETag");
  if (!version) throw new Error("服务清单格式有误。");
  return { ...normalizeCatalog(data), version, readOnly: response.headers.get("X-Read-Only") === "true" };
}
