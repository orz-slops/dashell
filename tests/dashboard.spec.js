import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const sample = JSON.parse(readFileSync(new URL("../services.json", import.meta.url)));
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const board = (page, name) => page.getByRole("region", { name, exact: true });
const dock = (page) => page.getByRole("navigation", { name: "收藏快捷入口" });

async function replaceCatalog(request, data) {
  const previous = await request.get("/api/services");
  const response = await request.put("/api/services", { data, headers: { "If-Match": previous.headers().etag } });
  expect(response.status()).toBe(200);
}

async function browse(page) {
  await expect(button(page, "编辑")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".board button, .editing, .grip, [role=dialog]")).toHaveCount(0);
  await expect(button(page, "添加服务")).toHaveCount(0);
  await expect(button(page, "管理分类")).toHaveCount(0);
}

test.beforeEach(async ({ page, request }) => {
  await replaceCatalog(request, sample);
  await page.goto("/");
  await browse(page);
});

async function expectScene(page, name, scheme) {
  const image = page.locator(".scenery");
  const suffix = page.viewportSize().width <= 680 ? "-mobile" : "";
  const url = new URL(`/scenes/${name}-${scheme}${suffix}.webp`, page.url());
  await expect(image).toHaveJSProperty("currentSrc", url.href);
  await image.evaluate((img) => img.decode());
}

test("the panorama fades at the search field and frosted controls have opaque fallbacks", async ({ page }) => {
  const panorama = page.locator(".panorama");
  const field = page.locator(".search > div");
  const scene = await panorama.boundingBox();
  const input = await field.boundingBox();
  const panel = await page.locator(".board").first().boundingBox();
  expect(scene.y + scene.height).toBeCloseTo(input.y + input.height, 1);
  expect(scene.y + scene.height).toBeLessThan(panel.y);
  await expect(panorama).toHaveCSS("mask-image", /linear-gradient/);

  const search = page.getByRole("searchbox");
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveCSS("color-scheme", colorScheme);
    await expectScene(page, "night", colorScheme);
    await expect(dock(page)).toHaveCSS("backdrop-filter", /blur\(/);
    await expect(field).toHaveCSS("backdrop-filter", /blur\(/);
    const light = colorScheme === "light";
    await expect(field).toHaveCSS("background-color", light ? /^rgba\(255, 255, 255, 0\./ : /^rgba\(0, 0, 0, 0\./);
    await search.fill("jelly");
    await expect(search).toHaveCSS("color", light ? "rgb(51, 53, 74)" : "rgb(255, 255, 255)");
    await expect(field).toHaveCSS("outline-style", "solid");
    await expect(dock(page)).toHaveCount(0);
    await button(page, "Clear").click();
    await expect(search).toBeFocused();
    await search.press("Escape");
    await expect(dock(page)).toBeVisible();
  }

  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  for (const surface of [field, dock(page)]) {
    await expect(surface).toHaveCSS("backdrop-filter", "none");
    await expect(surface).toHaveCSS("background-color", /^rgb\(/);
  }
});

test("the panorama keeps its proportions from mobile to ultrawide", async ({ page, isMobile }) => {
  await expectScene(page, "night", "light");
  await page.evaluate(() => document.fonts.ready);
  const image = page.locator(".scenery");
  const ratio = await image.evaluate((img) => img.naturalWidth / img.naturalHeight);
  const date = page.locator(".date");
  const singleLineHeight = (await date.boundingBox()).height;
  for (const width of isMobile ? [320, 390, 680] : [681, 1280, 1920, 3440, 5120]) {
    await page.setViewportSize({ width, height: 1440 });
    const frame = await page.locator(".panorama").boundingBox();
    const scene = await image.boundingBox();
    expect(scene.width / scene.height).toBeCloseTo(ratio, 2);
    expect(Math.round(scene.x)).toBeLessThanOrEqual(0);
    expect(Math.round(scene.x + scene.width)).toBeGreaterThanOrEqual(width);
    expect(scene.height).toBeGreaterThanOrEqual(frame.height);
    expect(scene.y + scene.height / 2).toBeCloseTo(frame.y + frame.height / 2, 1);
    expect((await date.boundingBox()).height).toBe(singleLineHeight);
    const field = await page.locator(".search").boundingBox();
    expect(frame.y + frame.height).toBeCloseTo(field.y + field.height, 1);
  }
});

test("compact groups, search shortcuts and favorite links", async ({ page, isMobile }) => {
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(13);
  await expect(page.locator(".board")).toHaveCount(4);
  const viewport = page.viewportSize();
  const clock = await page.locator(".clock").boundingBox();
  const field = await page.locator(".search").boundingBox();
  expect(clock.x + clock.width / 2).toBeCloseTo(field.x + field.width / 2, 1);
  if (isMobile) expect(clock.x + clock.width / 2).toBeCloseTo(viewport.width / 2, 1);
  else expect(field.x + field.width).toBeLessThan(viewport.width * 0.6);
  await expect(dock(page).getByRole("link")).toHaveCount(3);
  const jelly = dock(page).getByRole("link", { name: "Jellyfin" });
  await expect(jelly).toHaveAttribute("href", "http://jellyfin.home.arpa:8096");
  if (!isMobile) {
    const highlight = () => dock(page).evaluate((el) => getComputedStyle(el).backgroundImage);
    const initial = await highlight();
    await jelly.hover();
    await expect(page.getByRole("tooltip")).toHaveText("Jellyfin");
    expect(await highlight()).not.toBe(initial);
    await page.mouse.move(0, 0);
    await expect.poll(highlight).toBe(initial);
    await jelly.focus();
    await expect(page.getByRole("tooltip")).toHaveText("Jellyfin");
  } else {
    await expect(jelly.locator(".dock-label")).toBeVisible();
  }
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("immich");
  await expect(cards).toHaveCount(2);
  await expect(page.locator(".board")).toHaveCount(2);
  await search.fill("8096");
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole("link")).toHaveAttribute("href", "http://jellyfin.home.arpa:8096");
  await page.evaluate(() => document.addEventListener("click", (e) => {
    e.preventDefault();
    window.opened = e.target.closest("a")?.href;
  }, { once: true }));
  await search.press("Enter");
  expect(await page.evaluate(() => window.opened)).toBe("http://jellyfin.home.arpa:8096/");
  await search.press("Escape");
  await expect(cards).toHaveCount(13);
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("no-match");
  await expect(page.getByText("没有匹配的服务")).toBeVisible();
  await browse(page);
  await button(page, "查看全部服务").click();
  await button(page, "编辑").click();
  await search.fill("影音");
  await expect(button(page, "排序 影音娱乐")).toHaveCount(0);
  await search.press("Escape");
  await button(board(page, "存储备份"), "收藏 Immich").click();
  await expect(button(page, "取消收藏 Immich")).toHaveCount(2);
  await expect(dock(page).getByRole("link", { name: "Immich" })).toHaveCount(1);
  await button(page, "完成编辑").click();
  await browse(page);
  await page.reload();
  await browse(page);
  await expect(dock(page).getByRole("link")).toHaveCount(4);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const boards = await page.locator(".boards").boundingBox();
  expect((await dock(page).boundingBox()).y - boards.y - boards.height).toBeGreaterThanOrEqual(8);
});

test("edit and browse rows stay on one line at narrow widths", async ({ page, isMobile }) => {
  for (const width of isMobile ? [320, 390, 680] : [681, 768, 891, 1081, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const editing of [false, true]) {
      await expect(page.locator("body")).toHaveJSProperty("scrollWidth", width);
      const broken = await page.locator(".service").evaluateAll((rows, height) => rows.filter((row) => {
        const bounds = (s) => row.querySelector(s).getBoundingClientRect();
        return row.offsetHeight !== height || bounds("strong").right > bounds("small").left ||
          Math.abs(bounds("strong").y - bounds("small").y) > 4 ||
          bounds("small").right > bounds("a").right + 1;
      }).length, width <= 680 ? 45 : 41);
      expect(broken).toBe(0);
      await button(page, editing ? "完成编辑" : "编辑").click();
    }
  }
});

test("create, edit and delete one shared service in several categories", async ({ page }) => {
  await button(page, "编辑").click();
  await button(page, "添加服务").click();
  await page.getByLabel("服务名称").fill("Test NAS");
  await page.getByLabel("服务地址").fill("https://nas-test.home.arpa");
  await page.getByLabel("新分类").fill("新设备");
  await button(page, "保存").click();
  await expect(button(page, "编辑 Test NAS")).toHaveCount(2);
  await page.reload();
  await browse(page);
  await button(page, "编辑").click();
  await button(board(page, "新设备"), "编辑 Test NAS").click();
  const check = (name) => page.getByRole("checkbox", { name, exact: true });
  await check("新设备").uncheck();
  await check("基础设施").uncheck();
  await expect(button(page, "保存")).toBeDisabled();
  await check("新设备").check();
  await check("开发工具").check();
  await page.getByLabel("服务名称").fill("Updated NAS");
  await button(page, "取消").click();
  await button(page, "继续编辑").click();
  await expect(page.getByLabel("服务名称")).toHaveValue("Updated NAS");
  await button(page, "保存").click();
  await expect(button(page, "编辑 Updated NAS")).toHaveCount(2);
  await expect(board(page, "开发工具").locator("strong").last()).toHaveText("Updated NAS");
  await expect(button(board(page, "基础设施"), "编辑 Updated NAS")).toHaveCount(0);
  await button(page, "编辑 Updated NAS").first().click();
  await button(page, "删除").click();
  await page.getByRole("dialog", { name: "删除服务" }).getByRole("button", { name: "取消" }).click();
  await expect(page.getByLabel("服务名称")).toHaveValue("Updated NAS");
  await button(page, "删除").click();
  await button(page, "确认删除").click();
  await expect(page.getByRole("article")).toHaveCount(13);
  await button(page, "管理分类").click();
  await expect(button(page, "删除分类 基础设施")).toBeDisabled();
  await button(page, "删除分类 新设备").click();
  await page.getByLabel("分类名称 1").fill("家庭网络");
  await button(page, "新增分类").click();
  await page.getByLabel("分类名称 5").fill("其他");
  await button(page, "保存").click();
  await expect(board(page, "其他")).toBeVisible();
  await page.reload();
  await browse(page);
  await expect(board(page, "新设备")).toHaveCount(0);
  await expect(board(page, "家庭网络").getByRole("article")).toHaveCount(5);
});

test("sort only one category with buttons, keyboard and mouse or touch drag", async ({ page, isMobile }) => {
  const media = board(page, "影音娱乐");
  const storage = board(page, "存储备份");
  const before = ["Jellyfin", "qBittorrent", "Immich"];
  const sort = button(media, "排序 影音娱乐");
  await button(page, "编辑").click();
  await sort.click();
  await button(media, "上移 Immich").click();
  await expect(media.locator("strong")).toHaveText(["Jellyfin", "Immich", "qBittorrent"]);
  await button(page, "完成编辑").click();
  await expect(page.getByText("请先完成或取消当前排序。")).toBeVisible();
  await button(media, "取消").click();
  await expect(media.locator("strong")).toHaveText(before);
  await sort.click();
  const handle = button(media, "移动 Immich");
  await handle.press("ArrowUp");
  await expect(media.locator("strong")).toHaveText(["Jellyfin", "Immich", "qBittorrent"]);
  await page.keyboard.press("Escape");
  await expect(media.locator("strong")).toHaveText(before);
  await sort.click();
  await media.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const pos = await handle.boundingBox();
  const x = pos.x + pos.width / 2;
  const y = pos.y + pos.height / 2;
  if (isMobile) {
    const session = await page.context().newCDPSession(page);
    const touch = (type, dy) => session.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y - dy }],
    });
    await touch("touchStart", 0);
    await touch("touchMove", 38);
    await touch("touchMove", 90);
    await touch("touchEnd", 90);
    await button(media, "完成").tap();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 82, { steps: 8 });
    await page.mouse.up();
    await button(media, "完成").click();
  }
  await expect(sort).toBeVisible();
  await page.reload();
  await browse(page);
  await expect(media.locator("strong")).toHaveText(["Immich", "Jellyfin", "qBittorrent"]);
  await expect(storage.locator("strong")).toHaveText(["Immich", "Nextcloud", "TrueNAS"]);
});
test("the orz theme menu follows the OS, previews and remembers a manual pick", async ({ page, isMobile }) => {
  const root = page.locator("html");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveCSS("color-scheme", "light");
  await page.getByRole("button", { name: /切换主题/ }).click();
  await expect(page.getByRole("treeitem")).toHaveCount(16);
  if (!isMobile) {
    await page.getByRole("treeitem", { name: "绯红神社" }).hover();
    await expect(root).toHaveAttribute("data-theme", "torii");
    await expectScene(page, "tide", "light");
    await page.keyboard.press("Escape");
    await expect(root).toHaveAttribute("data-theme", "neon");
    await page.getByRole("button", { name: /切换主题/ }).click();
  }
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.getByRole("treeitem", { name: "极光冰川" }).click();
  await expect(root).toHaveAttribute("data-theme", "glacier");
  await page.reload();
  await expect(page.getByRole("button", { name: /切换主题，当前为极光冰川/ })).toBeVisible();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expectScene(page, "summit", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(6, 25, 31)");
  await expect(page.getByRole("button", { name: "编辑", exact: true })).toHaveCSS("background-color", "rgb(73, 255, 219)");
  const bar = await root.evaluate((el) => getComputedStyle(el).getPropertyValue("--orz-sidebar").trim());
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", bar);
  await page.getByRole("button", { name: /切换主题/ }).click();
  await page.getByRole("button", { name: "Mode options" }).click();
  await page.getByText("Use AMOLED", { exact: true }).click();
  await expect(page.locator("body")).toHaveCSS("background-image", "none");
  await expect(page.locator("body")).toHaveCSS("background-color", /^(rgb\(0, 0, 0\)|oklch\(0 0 0\))$/);
  await expectScene(page, "summit", "dark");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");
});

test("offline closes pending changes, restores the snapshot and remembers themes", async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
    }
  });
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  await page.getByLabel("服务名称").fill("Not saved");
  await context.setOffline(true);
  await expect(page.getByRole("alert")).toContainText("上次同步");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".mode, .board button")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("上次同步");
  await expect(page.getByRole("article")).toHaveCount(13);
  await expect(page.locator(".mode, .board button")).toHaveCount(0);
  await expect(dock(page).getByRole("link")).toHaveCount(3);
  await page.getByRole("button", { name: /切换主题/ }).click();
  await page.getByRole("treeitem", { name: "土星风暴" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "titan");
  await expectScene(page, "orbit", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectScene(page, "orbit", "dark");
  await page.evaluate((service) => {
    localStorage.setItem("dashell:catalog", JSON.stringify({ items: [{ ...service, category: "旧分类" }], version: "old" }));
  }, sample.items[0]);
  await page.reload();
  await expect(board(page, "旧分类").getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("alert")).toContainText("上次同步");
  await context.setOffline(false);
  await browse(page);
  await expect(page.getByRole("article")).toHaveCount(13);
  await expect(page.getByText("Not saved")).toHaveCount(0);
});

test("read-only refresh drops a pending order and keeps an empty list in browse mode", async ({ page }) => {
  await button(page, "编辑").click();
  await button(page, "排序 影音娱乐").click();
  await button(page, "上移 Immich").click();
  await page.route("**/api/services", (route) => route.fulfill({
    json: [], headers: { ETag: '"read"', "X-Read-Only": "true" },
  }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("暂无服务")).toBeVisible();
  await expect(page.locator(".connection")).toHaveText("只读模式");
  await expect(page.locator(".mode, .board button, .grip, .dock")).toHaveCount(0);
  await expect(button(page, "添加服务")).toHaveCount(0);
  await page.unroute("**/api/services");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await browse(page);
  await expect(board(page, "影音娱乐").locator("strong").last()).toHaveText("Immich");
});

test("conflicting edits keep the server's newer version and allow discarding the draft", async ({ page, request }) => {
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  await page.getByLabel("服务名称").fill("Local");
  await replaceCatalog(request, {
    ...sample, items: sample.items.map((item) => item.id === "jellyfin" ? { ...item, name: "Remote" } : item),
  });
  await button(page, "保存").click();
  await expect(page.getByRole("alert")).toContainText("其他设备");
  await expect(page.getByLabel("服务名称")).toHaveValue("Local");
  await page.keyboard.press("Escape");
  await button(page, "放弃更改").click();
  await expect(button(page, "编辑 Remote")).toBeVisible();
  await expect(button(page, "编辑 Local")).toHaveCount(0);
});

test("the Dock has no six-item limit, respects reduced motion and hides when empty", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate((ids) => localStorage.setItem("dashell:stars", JSON.stringify(ids)), [
    ...sample.items.map((item) => item.id), "immich", "missing",
  ]);
  await page.reload();
  await browse(page);
  await expect(dock(page).getByRole("link")).toHaveCount(12);
  if (isMobile) {
    const rail = page.locator(".dock-scroll");
    expect(await rail.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await rail.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(dock(page).getByRole("link").last()).toBeInViewport();
  } else {
    const initial = await dock(page).evaluate((el) => getComputedStyle(el).backgroundImage);
    await page.locator(".dock-item").first().hover();
    await expect(page.locator(".dock-icon").first()).toHaveCSS("transform", "none");
    await expect(dock(page)).toHaveCSS("background-image", initial);
  }
  await page.evaluate(() => localStorage.setItem("dashell:stars", '["immich"]'));
  await page.reload();
  await button(page, "编辑").click();
  await button(page, "取消收藏 Immich").first().click();
  await expect(dock(page)).toHaveCount(0);
});

test("legacy array migrates only on save and a rejected write exits edit mode", async ({ page, request }) => {
  const legacy = sample.items.slice(0, 3).map((item) => ({ ...item, category: item.id === "jellyfin" ? "B" : "A" }));
  await replaceCatalog(request, legacy);
  await page.reload();
  await browse(page);
  await expect(board(page, "A").locator("strong")).toHaveText(["Proxmox VE", "Home Assistant"]);
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  await page.getByRole("checkbox", { name: "A", exact: true }).check();
  expect(await (await request.get("/api/services")).json()).toEqual(legacy);
  await button(page, "保存").click();
  await expect(button(page, "编辑 Jellyfin")).toHaveCount(2);
  const saved = await (await request.get("/api/services")).json();
  expect(saved.categories).toEqual([{ name: "A", ids: ["pve", "ha", "jellyfin"] }, { name: "B", ids: ["jellyfin"] }]);
  await page.route("**/api/services", (route) => route.fulfill({ status: 405 }));
  await button(page, "编辑 Jellyfin").first().click();
  await page.getByLabel("服务名称").fill("Rejected");
  await button(page, "保存").click();
  await expect(page.locator(".connection")).toHaveText("只读模式");
  await expect(page.locator(".mode, .board button, [role=dialog]")).toHaveCount(0);
  await expect(page.getByText("Rejected", { exact: true })).toHaveCount(0);
  expect(await (await request.get("/api/services")).json()).toEqual(saved);
});

test("SVG and PNG icons preview, persist offline and can be replaced by a built-in icon", async ({ page, context, request }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  const file = page.locator('input[type="file"]');
  const preview = page.locator(".icon-preview img");
  const row = page.locator(".service-link img.logo");
  const favorite = dock(page).getByRole("link", { name: "Jellyfin" }).locator("img.logo");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><rect width="80" height="40" fill="teal"/></svg>');
  await file.setInputFiles({ name: "sample.svg", mimeType: "image/svg+xml", buffer: svg });
  await expect(preview).toHaveJSProperty("naturalWidth", 96);
  await expect(preview).toHaveJSProperty("naturalHeight", 48);
  const icon = await preview.getAttribute("src");
  expect(icon.startsWith("data:image/png;base64,")).toBe(true);
  await file.setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("invalid") });
  await expect(page.getByRole("alert")).toContainText("SVG 或 PNG");
  await expect(preview).toHaveAttribute("src", icon);
  await button(page, "保存").click();
  await expect(row).toHaveAttribute("src", icon);
  await expect(favorite).toHaveAttribute("src", icon);
  await button(page, "排序 影音娱乐").click();
  await expect(page.locator(".sort-row img")).toHaveAttribute("src", icon);
  await button(page, "取消").click();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("上次同步");
  await expect(row).toHaveJSProperty("naturalHeight", 48);
  await expect(favorite).toHaveAttribute("src", icon);
  await context.setOffline(false);
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  await file.setInputFiles("web/public/icon-192.png");
  await expect(preview).toHaveJSProperty("naturalHeight", 96);
  await button(page, "保存").click();
  await expect(row).toHaveJSProperty("naturalHeight", 96);
  await button(page, "编辑 Jellyfin").click();
  await button(page.getByRole("group", { name: "内置图标" }), "链接").click();
  await button(page, "保存").click();
  await expect(row).toHaveCount(0);
  await expect(favorite).toHaveCount(0);
  const saved = await (await request.get("/api/services")).json();
  expect(saved.items.find((s) => s.id === "jellyfin").icon).toBe("link");
});

test("App Store imports preview before saving and leave the service URL alone", async ({ page, request }) => {
  const dialog = page.getByRole("dialog");
  let count = 0;
  let respond;
  const ready = new Promise((resolve) => { respond = resolve; });
  await page.route("**/api/icons/**", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(new URL(route.request().url()).pathname).toBe("/api/icons/app-store/cn/123");
    if (++count === 1) return route.fulfill({ status: 404 });
    await ready;
    return route.fulfill({ path: "web/public/icon-192.png", contentType: "image/png" });
  });
  await button(page, "编辑").click();
  await button(page, "编辑 Jellyfin").click();
  const url = await page.getByLabel("服务地址").inputValue();
  await button(dialog, "App Store").click();
  const input = page.getByLabel("App Store 链接");
  await input.fill("https://example.org/app/id123");
  await button(dialog, "获取图标").click();
  await expect(dialog.getByRole("alert")).toContainText("应用 ID");
  expect(count).toBe(0);
  await input.fill("https://apps.apple.com/cn/app/sample/id123?l=en");
  await input.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("未找到");
  await expect(dialog.locator(".icon-preview img")).toHaveCount(0);
  await button(dialog, "获取图标").click();
  await expect(button(dialog, "保存")).toBeDisabled();
  respond();
  await expect(dialog.locator(".icon-preview img")).toHaveJSProperty("naturalWidth", 96);
  await expect(page.getByLabel("服务地址")).toHaveValue(url);
  const saved = await (await request.get("/api/services")).json();
  expect(saved.items.find((s) => s.id === "jellyfin").icon).toBe("jellyfin");
  await button(dialog, "保存").click();
  await page.locator(".service-link img").waitFor();
  await page.reload();
  await expect(page.locator(".service-link img")).toHaveJSProperty("naturalWidth", 96);
  expect(count).toBe(2);
});
