import { test } from "node:test";
import assert from "node:assert/strict";
import { appStorePath, fileIcon } from "../web/icons.js";

test("App Store links keep only the storefront and numeric app ID", () => {
  for (const [link, path] of [
    ["https://apps.apple.com/cn/app/示例/id123456?l=en#details", "cn/123456"],
    ["https://apps.apple.com/JP/app/id456/", "jp/456"],
    ["https://apps.apple.com/app/sample/id321", "us/321"],
    ["https://itunes.apple.com/us/app/id123?mt=8", "us/123"],
  ]) {
    assert.equal(appStorePath(link), "/api/icons/app-store/" + path);
  }
  for (const link of [
    "invalid", "http://apps.apple.com/app/id1", "https://example.org/app/id1",
    "https://apps.apple.com.example.org/app/id1", "https://apps.apple.com:8443/app/id1",
    "https://apps.apple.com/us/app/id12abc", "https://apps.apple.com/album/id1",
    "https://apps.apple.com/cn/app/sample?app=id1", "https://apps.apple.com/app/id0",
  ]) assert.throws(() => appStorePath(link), /App Store/);
});

test("oversized and invalid files are refused before image decoding", async () => {
  const file = (data) => new File([data], "test.png", { type: "image/png" });
  await assert.rejects(fileIcon(file(new Uint8Array(2 * 1024 * 1024 + 1))), /2 MB/);
  await assert.rejects(fileIcon(file("not an image")), /SVG 或 PNG/);
  const header = Buffer.alloc(24);
  header.write("89504e470d0a1a0a", "hex");
  header.writeUInt32BE(4097, 16);
  await assert.rejects(fileIcon(file(header)), /4096/);
});
