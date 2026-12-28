import React, { useEffect, useRef, useState } from "react";
import { Button } from "@orz/ui/components/button";
import { CalendarDays, Download, Link, Plus, Search, Share, X } from "lucide-react";
import { icons } from "./catalog.js";


export function Action({ className = "", ...props }) {
  return <Button type="button" className={"action " + className} {...props} />;
}

export function Logo({ name }) {
  if (!Object.hasOwn(icons, name) || name === "link") return <Link className="logo generic" />;
  return <svg aria-hidden="true" className="logo"><use href={"/services.svg#" + name} /></svg>;
}

export function Modal({ title, close, children, busy = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog aria-labelledby="modal-title" ref={ref}
      onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}
      onClick={(e) => { if (e.target === ref.current && !busy) close(); }}>
      <section className="modal-inner">
        <div className="modal-heading">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" aria-label="关闭" disabled={busy} onClick={close}><X /></button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

export function Install() {
  const [prompt, setPrompt] = useState(null);
  const [info, setInfo] = useState(false);
  const [installed, setInstalled] = useState(() => navigator.standalone ||
    window.matchMedia("(display-mode: standalone)").matches);
  useEffect(() => {
    function capture(event) {
      event.preventDefault();
      setPrompt(event);
    }
    function done() { setInstalled(true); setInfo(false); }
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    if (!prompt) return setInfo(true);
    setPrompt(null);
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      setInfo(true);
    }
  }
  if (installed) return null;
  return (
    <>
      <button className="install" aria-label="安装应用" onClick={install}>
        <Download size={17} /><span>安装应用</span>
      </button>
      {info && <Modal title="安装 Dashell" close={() => setInfo(false)}>
        <div className="install-help">
          {!window.isSecureContext && <p className="warning">请先使用手机信任的 HTTPS 地址打开本站，才能启用安装和离线缓存。</p>}
          <h3><Share /> iPhone / iPad</h3>
          <p>用 Safari 打开本站，点「分享」，选择「添加到主屏幕」，如有「作为网页 App 打开」请开启。</p>
          <h3><Download /> Android / 桌面</h3>
          <p>用 Chrome 或 Edge 打开本站，在浏览器菜单中选「安装应用」或「添加到主屏幕」。</p>
          <p>安装后可以离线查看上次同步的清单。打开内网服务仍需连接家庭网络或 VPN。</p>
        </div>
      </Modal>}
    </>
  );
}

// Square-ended numerals on a 7 × 10 grid keep the clock aligned while ticking.
const paths = [
  "M1 0h5v1h1v8H6v1H1V9H0V1h1zm1 2v6h3V2z",
  "M3 0h2v8h2v2H0V8h3V3H1V1h2z",
  "M0 0h6v1h1v4H6v1H2v2h5v2H0V5h1V4h4V2H0z",
  "M0 0h6v1h1v3H6v2h1v3H6v1H0V8h5V6H2V4h3V2H0z",
  "M0 0h2v4h3V0h2v10H5V6H0z",
  "M0 0h7v2H2v2h4v1h1v4H6v1H0V8h5V6H0z",
  "M1 0h6v2H2v2h4v1h1v4H6v1H1V9H0V1h1zm1 6v2h3V6z",
  "M0 0h7v4H6v2H5v2H4v2H2V7h1V5h1V3h1V2H0z",
  "M1 0h5v1h1v3H6v2h1v3H6v1H1V9H0V6h1V4H0V1h1zm1 2v2h3V2zm0 4v2h3V6z",
  "M1 0h5v1h1v8H6v1H0V8h5V6H1V5H0V1h1zm1 2v2h3V2z",
];
const two = (n) => String(n).padStart(2, "0");

function Digits({ value }) {
  return <g fillRule="evenodd">
    <path d={paths[value[0]]} />
    <path transform="translate(8.5)" d={paths[value[1]]} />
  </g>;
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);
  const [h, m, s] = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two);
  return <>
    <time className="clock" dateTime={h + ":" + m + ":" + s} aria-label={[h, m, s].join(":")}>
      <svg viewBox="0 0 48 10" aria-hidden="true" fill="currentColor">
        <Digits value={h} />
        <path d="M17.5 2h2v2h-2zm0 4h2v2h-2z" />
        <g transform="translate(21.5)"><Digits value={m} /></g>
        <g className="seconds" transform="translate(39 4.3) scale(.57)"><Digits value={s} /></g>
      </svg>
    </time>
    <div className="date">
      <CalendarDays size={16} />
      {now.getFullYear()} 年 {now.getMonth() + 1} 月 {now.getDate()} 日
      <span>星期{"日一二三四五六"[now.getDay()]}</span>
    </div>
  </>;
}

export function Hero({ query, change }) {
  const input = useRef(null);
  useEffect(() => {
    function focus(e) {
      if (document.querySelector("dialog[open]") || e.target === input.current || e.isComposing) return;
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        input.current.focus();
        input.current.select();
      }
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return (
    <section className="hero" aria-label="本地时间与服务搜索">
      <Clock />
      <div role="search" className="search">
        <Search size={19} />
        <input ref={input} value={query} placeholder="搜索服务或地址…" aria-label="搜索服务或地址"
          autoComplete="off" spellCheck="false" type="search" enterKeyHint="search"
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") { change(""); input.current.blur(); }
            if (e.key === "Enter") document.querySelector(".service-link")?.click();
          }} />
        {query ? <button className="icon-button" aria-label="清空搜索" onClick={() => { change(""); input.current.focus(); }}><X /></button>
          : <kbd>/</kbd>}
      </div>
    </section>
  );
}

export function AddButton({ onClick }) {
  return <Action onClick={onClick} className="add"><Plus size={18} strokeWidth={2.5} />添加服务</Action>;
}
