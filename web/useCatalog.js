import { useCallback, useEffect, useRef, useState } from "react";
import { load, normalizeCatalog, requestCatalog, store } from "./catalog.js";

function cachedCatalog() {
  try {
    return normalizeCatalog(load("catalog", []));
  } catch {
    return { items: [], categories: [] };
  }
}

export function useCatalog() {
  const [catalog, setCatalog] = useState(cachedCatalog);
  const [status, setStatus] = useState("loading");
  const serial = useRef(0);
  const writing = useRef(false);

  function accept(snapshot, online = true) {
    setCatalog(snapshot);
    store("catalog", snapshot);
    if (online) setStatus("online");
  }

  const refresh = useCallback(async () => {
    if (writing.current || document.hidden) return;
    const id = ++serial.current;
    try {
      const snapshot = await requestCatalog();
      if (serial.current === id) accept(snapshot);
    } catch {
      if (serial.current === id) setStatus("offline");
    }
  }, []);

  useEffect(() => {
    function offline() {
      serial.current++;
      setStatus("offline");
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, [refresh]);

  async function save(snapshot, next) {
    if (writing.current || status !== "online" || catalog.readOnly) throw new Error("当前无法编辑。");
    writing.current = true;
    const id = ++serial.current;
    let reload = false;
    try {
      const saved = await requestCatalog(snapshot, next);
      // A late PUT can confirm the write after an offline event.
      accept(saved, id === serial.current);
    } catch (error) {
      if (error.cause === 405) {
        accept({ ...catalog, readOnly: true }, id === serial.current);
      } else {
        reload = true;
      }
      if (error instanceof TypeError || error.name === "TimeoutError") {
        throw new Error("无法确认保存结果，请恢复连接后刷新清单。");
      }
      throw error;
    } finally {
      writing.current = false;
      if (id === serial.current ? reload : navigator.onLine) refresh();
    }
  }

  return { catalog, status, refresh, save };
}
