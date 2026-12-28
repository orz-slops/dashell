import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editService, icons, load, normalizeCatalog, normalizeURL, removeService, requestCatalog, store, visibleCategories } from "../web/catalog.js";

const data = readFileSync(new URL("../services.json", import.meta.url));
const catalog = JSON.parse(data);
const examples = catalog.items;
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

test("search matches each membership using its category, name, description and URL", () => {
  const match = (q) => visibleCategories(catalog, q).map(({ name, services }) => [name, ...services.map((s) => s.id)]);
  assert.deepEqual(match("  JEll  影音 "), [["影音娱乐", "jellyfin"]]);
  assert.deepEqual(match("2283"), [["影音娱乐", "immich"], ["存储备份", "immich"]]);
  assert.deepEqual(match("存储备份 2283"), [["存储备份", "immich"]]);
  assert.deepEqual(match("开发工具 jellyfin"), []);
  assert.deepEqual(match("虚拟化"), [["基础设施", "pve"]]);
  assert.equal(match("").length, 4);
});

test("editor accepts LAN URLs, including IPv6, and disallows unsafe schemes", () => {
  for (const url of ["http://[::1]:8096/", "https://nas:4433/share?q=1#test", "http://192.168.1.5/"]) {
    assert.equal(normalizeURL(" " + url + " "), url);
  }
  for (const url of ["javascript:alert(1)", "//host", "file:///tmp/a", "https:///host", "http://user@host", "http://", "http://host:65536", "http://bad domain"]) {
    assert.throws(() => normalizeURL(url));
  }
});

test("shared details, membership changes and deletion preserve unrelated orders and the snapshot", () => {
  const item = examples[0];
  const empty = { items: [], categories: [] };
  const one = editService(empty, item, ["A", "B", "A"]);
  const two = editService(one, examples[1], ["B", "A"]);
  const changed = editService(two, { ...item, name: "New" }, ["B", "C"]);
  assert.deepEqual(changed.categories, [
    { name: "A", ids: ["jellyfin"] }, { name: "B", ids: ["pve", "jellyfin"] }, { name: "C", ids: ["pve"] },
  ]);
  assert.equal(two.items[0].name, item.name);
  assert.deepEqual(two.categories[0].ids, ["pve", "jellyfin"]);
  assert.equal(changed.items[0].name, "New");
  assert.deepEqual(editService(changed, item, ["A", "B"]).categories[0].ids, ["jellyfin", "pve"]);
  assert.throws(() => editService(changed, item, []), /至少/);
  assert.deepEqual(removeService(one, item.id), { items: [], categories: [{ name: "A", ids: [] }, { name: "B", ids: [] }] });
});

test("malformed snapshots cannot yield missing or duplicated rows", () => {
  const items = examples.slice(0, 1);
  for (const ids of [[], ["missing"], ["pve", "pve"], null]) {
    assert.throws(() => normalizeCatalog({ items, categories: [{ name: "A", ids }] }));
  }
  assert.throws(() => normalizeCatalog({ items, categories: null }));
  assert.throws(() => normalizeCatalog({ items: [{ ...items[0], url: "javascript:void(0)" }], categories: catalog.categories }));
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
  const saved = await requestCatalog(snapshot, snapshot);
  assert.equal(calls[1][0], "/api/services");
  assert.equal(calls[1][1].headers["If-Match"], '"v1"');
  assert.deepEqual(JSON.parse(calls[1][1].body), catalog);
  assert.equal(calls[1][1].method, "PUT");
  assert.equal(saved.readOnly, true);
  assert.equal(saved.version, '"v2"');
  await assert.rejects(requestCatalog(snapshot, snapshot), /其他设备/);
});

test("legacy lists and offline snapshots keep first-seen categories and original service order", () => {
  const items = ["z", "a", "b"].map((id) => ({ id, name: id, url: "https://" + id, icon: "link", category: id === "a" ? "A" : "B" }));
  const normalized = normalizeCatalog(items);
  assert.deepEqual(normalized.categories, [{ name: "B", ids: ["z", "b"] }, { name: "A", ids: ["a"] }]);
  assert.deepEqual(normalized.items.map((s) => s.id), ["z", "a", "b"]);
  assert.ok(normalized.items.every((s) => !("category" in s)));
  assert.deepEqual(normalizeCatalog({ items, version: "v1", readOnly: true }), { ...normalized, version: "v1", readOnly: true });
  assert.deepEqual(normalizeCatalog([]), { items: [], categories: [] });
  assert.equal(items[0].category, "B");
});
