import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { buildWorker } from "../scripts/precache.js";

const root = new URL("../web/public/", import.meta.url);

test("manifest and iOS icon point to valid PNGs in the declared sizes", async () => {
  const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", root)));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  assert.deepEqual(manifest.icons.map((icon) => icon.sizes), ["192x192", "512x512"]);
  for (const size of [180, 192, 512]) {
    const png = await readFile(new URL("icon-" + size + ".png", root));
    assert.equal(png.toString("ascii", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test("offline shell precaches built assets, never intercepts API or LAN traffic, and updates on content change", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "dashell-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(root, dir, { recursive: true });
  await mkdir(join(dir, "assets"));
  await mkdir(join(dir, ".vite"));
  await writeFile(join(dir, ".vite/orz-class-map.json"), "{}");
  await writeFile(join(dir, "assets/_internal.js"), "");
  await writeFile(join(dir, "assets/test.js"), "export {}");
  await writeFile(join(dir, "index.html"), "<html></html>");
  const readWorker = async () => {
    await buildWorker(dir);
    return readFile(join(dir, "sw.js"), "utf8");
  };
  const source = await readWorker();
  assert.equal(await readWorker(), source);
  const events = {};
  const shell = new Set();
  const deleted = [];
  const origin = "https://dash.home.arpa";
  let active;
  const context = {
    URL,
    self: {
      addEventListener: (name, action) => { events[name] = action; },
      location: { origin }, clients: { claim() {} },
    },
    caches: {
      open(name) {
        active = name;
        return Promise.resolve({
          addAll: (paths) => paths.forEach((p) => shell.add(p)),
          match: (path) => shell.has(path) ? path : undefined,
        });
      },
      keys: () => [active, "dashell-old", "unrelated"],
      delete: (key) => deleted.push(key),
    },
  };
  vm.runInNewContext(source, context);
  async function lifecycle(name) {
    let operation;
    events[name]({ waitUntil: (p) => { operation = p; } });
    await operation;
  }
  await lifecycle("install");
  assert.equal(shell.has("/.vite/orz-class-map.json"), false);
  assert.equal(shell.has("/assets/_internal.js"), false);
  await lifecycle("activate");
  assert.deepEqual(deleted, ["dashell-old"]);
  function route(path, method = "GET") {
    let result;
    events.fetch({ request: { method, url: new URL(path, origin) }, respondWith: (p) => { result = p; } });
    return result;
  }
  for (const path of [
    "/", "/scenes/night-light.webp", "/scenes/night-dark-mobile.webp",
    "/services.svg", "/manifest.webmanifest", "/assets/test.js",
  ]) {
    assert.equal(await route(path), path);
  }
  assert.equal(await route("/?app"), "/");
  assert.equal(route("/api/services"), undefined);
  assert.equal(route("https://nas.home.arpa/"), undefined);
  assert.equal(route("/", "PUT"), undefined);
  await writeFile(join(dir, "assets/test.js"), "export const a = 2;");
  const changed = await readWorker();
  assert.ok(!changed.includes(active));
});
