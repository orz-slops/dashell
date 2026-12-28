import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editServices, icons, load, normalizeURL, requestCatalog, store, visibleServices } from "../web/catalog.js";

const data = readFileSync(new URL("../services.json", import.meta.url));
const examples = JSON.parse(data);
const sprite = readFileSync(new URL("../web/public/services.svg", import.meta.url), "utf8");

test("sample links have unique identifiers, local artwork, and safe addresses", () => {
  assert.equal(examples.length, 12);
  assert.equal(new Set(examples.map((s) => s.id)).size, examples.length);
  for (const service of examples) {
    assert.ok(Object.hasOwn(icons, service.icon));
    assert.ok(sprite.includes('id="' + service.icon + '"'));
    assert.equal(new URL(normalizeURL(service.url)).hostname.endsWith(".home.arpa"), true);
  }
});

test("search combines category, favorites, names, descriptions, and addresses", () => {
  const match = (category, q) => visibleServices(examples, category, ["pve", "ha"], q).map((s) => s.id);
  assert.deepEqual(match("all", "  JEll  影音 "), ["jellyfin"]);
  assert.deepEqual(match("starred", "home.arpa"), ["pve", "ha"]);
  assert.deepEqual(match("group:存储备份", "2283"), ["immich"]);
  assert.deepEqual(match("group:开发工具", "jellyfin"), []);
  assert.deepEqual(match("all", "虚拟化"), ["pve"]);
  assert.deepEqual(match("group:all", ""), []);
});

test("editor accepts LAN URLs, including IPv6, and disallows unsafe schemes", () => {
  for (const url of ["http://[::1]:8096/", "https://nas:4433/share?q=1#test", "http://192.168.1.5/"]) {
    assert.equal(normalizeURL(" " + url + " "), url);
  }
  for (const url of ["javascript:alert(1)", "//host", "file:///tmp/a", "https:///host", "http://user@host", "http://", "http://host:65536", "http://bad domain"]) {
    assert.throws(() => normalizeURL(url));
  }
});

test("edits leave the original snapshot intact and allow deleting the last entry", () => {
  const item = examples[0];
  const after = editServices([], item, "add");
  const changed = editServices(after, { ...item, name: "New" }, "edit");
  assert.equal(after[0].name, item.name);
  assert.equal(changed[0].name, "New");
  assert.deepEqual(editServices(changed, item, "delete"), []);
});

test("missing browser storage is non-fatal", () => {
  assert.equal(load("missing", "grid"), "grid");
  assert.doesNotThrow(() => store("missing", "grid"));
});

test("saves carry the snapshot version and report concurrent edits", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options]);
    if (calls.length === 1) return new Response(data, { headers: { ETag: '"v1"' } });
    if (calls.length === 2) return new Response("[]", { headers: { ETag: '"v2"', "X-Read-Only": "true" } });
    return new Response("", { status: 412 });
  });
  const snapshot = await requestCatalog();
  assert.deepEqual(snapshot.items, examples);
  const saved = await requestCatalog(snapshot, []);
  assert.equal(calls[1][0], "/api/services");
  assert.equal(calls[1][1].headers["If-Match"], '"v1"');
  assert.equal(calls[1][1].body, "[]");
  assert.equal(calls[1][1].method, "PUT");
  assert.equal(saved.readOnly, true);
  assert.equal(saved.version, '"v2"');
  await assert.rejects(requestCatalog(snapshot, []), /其他设备/);
});
