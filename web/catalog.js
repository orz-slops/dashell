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

export function visibleServices(items, category, favorites, search) {
  const words = search.trim().toLowerCase().split(/\s+/);
  return items.filter((s) => {
    if (category === "starred" && !favorites.includes(s.id)) return false;
    if (category.startsWith("group:") && s.category !== category.slice(6)) return false;
    const haystack = [s.name, s.description, s.url, s.category].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

export function editServices(items, item, action) {
  if (action === "delete") return items.filter((s) => s.id !== item.id);
  if (action === "add") return [...items, item];
  return items.map((s) => s.id === item.id ? item : s);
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

export async function requestCatalog(previous, items) {
  const options = items ? {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-Match": previous.version },
    body: JSON.stringify(items),
  } : {};
  const response = await fetch("/api/services", { ...options, signal: AbortSignal.timeout(8000) });
  if (response.status === 412) throw new Error("清单已被其他设备更新，请关闭窗口后重新编辑。");
  if (response.status === 405) throw new Error("清单为只读，无法保存。");
  if (!response.ok) throw new Error("无法保存，请检查清单内容和服务器连接。");
  const data = await response.json();
  const version = response.headers.get("ETag");
  if (!Array.isArray(data) || !version) throw new Error("服务清单格式有误。");
  return { items: data, version, readOnly: response.headers.get("X-Read-Only") === "true" };
}
