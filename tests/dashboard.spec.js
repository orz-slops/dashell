import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "添加服务" })).toBeVisible();
});

test("search, filters and preferences survive a reload", async ({ page }) => {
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
  await page.getByRole("button", { name: "存储备份" }).click();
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
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "添加服务" })).toBeVisible();
});
