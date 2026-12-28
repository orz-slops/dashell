import { useCallback, useEffect, useRef, useState } from "react";
import { editServices, load, requestCatalog, store } from "./catalog.js";

export function useCatalog() {
  const [catalog, setCatalog] = useState(() => load("catalog", { items: [] }));
  const [status, setStatus] = useState("loading");
  const serial = useRef(0);
  const writing = useRef(false);

  function accept(snapshot) {
    setCatalog(snapshot);
    store("catalog", snapshot);
    setStatus("online");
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
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [refresh]);

  async function save(snapshot, item, action) {
    writing.current = true;
    serial.current++;
    try {
      const items = editServices(snapshot.items, item, action);
      accept(await requestCatalog(snapshot, items));
    } catch (error) {
      writing.current = false;
      refresh();
      if (error instanceof TypeError || error.name === "TimeoutError") {
        throw new Error("无法确认保存结果，请恢复连接后刷新清单。");
      }
      throw error;
    } finally {
      writing.current = false;
    }
  }

  return { catalog, status, refresh, save };
}
