import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "添加服务" })).toBeVisible();
});

test("search, filters and preferences survive a reload", async ({ page, isMobile }) => {
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(12);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", await page.evaluate(() => document.documentElement.clientWidth));
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("8096");
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole("link")).toHaveAttribute("href", "http://jellyfin.home.arpa:8096");
  await search.press("Escape");
  if (isMobile) await page.getByRole("button", { name: "更多分类" }).click();
  await page.getByRole(isMobile ? "menuitem" : "button", { name: "存储备份" }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: "收藏 Immich", exact: true }).click();
  await page.getByRole("button", { name: "列表视图" }).click();
  await page.reload();
  await page.getByRole("button", { name: "我的收藏" }).click();
  await expect(cards).toHaveCount(4);
  await expect(page.getByRole("button", { name: "列表视图" })).toHaveAttribute("aria-pressed", "true");
});

test("create, edit, and remove a shared link", async ({ page }) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("添加服务").click();
  await page.getByLabel("服务名称").fill("Test NAS");
  await page.getByLabel("服务地址").fill("https://nas-test.home.arpa");
  await button("保存").click();
  await expect(button("编辑 Test NAS")).toBeVisible();
  await page.reload();
  await button("编辑 Test NAS").click();
  await page.getByLabel("服务名称").fill("Updated NAS");
  await button("保存").click();
  await button("编辑 Updated NAS").click();
  await button("删除").click();
  await page.getByRole("dialog", { name: "删除服务" }).getByRole("button", { name: "取消" }).click();
  await expect(page.getByLabel("服务名称")).toHaveValue("Updated NAS");
  await button("删除").click();
  await button("确认删除").click();
  await expect(page.getByRole("article")).toHaveCount(12);
});

test("first install, then offline reload uses the last snapshot", async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("上次同步");
  await expect(page.getByRole("article")).toHaveCount(12);
  await expect(page.getByRole("button", { name: "添加服务" })).toHaveCount(0);
  await page.getByRole("button", { name: /切换主题/ }).click();
  await page.getByRole("treeitem", { name: "土星风暴" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "titan");
  await expect(page.locator(".scenery")).toHaveAttribute("src", "/orbit.png");
  await expect(page.locator(".scenery")).toHaveJSProperty("naturalWidth", 840);
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "添加服务" })).toBeVisible();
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
  await expect(page.locator(".scenery")).toHaveAttribute("src", "/summit.png");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(6, 25, 31)");
  await expect(page.getByRole("button", { name: "添加服务" })).toHaveCSS("background-color", "rgb(73, 255, 219)");
  const bar = await root.evaluate((el) => getComputedStyle(el).getPropertyValue("--orz-sidebar").trim());
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", bar);
  await page.getByRole("button", { name: /切换主题/ }).click();
  await page.getByRole("button", { name: "Mode options" }).click();
  await page.getByText("Use AMOLED", { exact: true }).click();
  await expect(page.locator("body")).toHaveCSS("background-image", "none");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#000000");
});
