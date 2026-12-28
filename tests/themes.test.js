import { test } from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { resolvePalette, TOKEN_NAMES } from "@orz/themes";
import { themes } from "../web/themes.js";

function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((value) => {
    const channel = parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

test("all 16 themes have local artwork, two distinct palettes and an AMOLED mode", async () => {
  assert.equal(themes.length, 16);
  assert.equal(new Set(themes.map((theme) => theme.id)).size, themes.length);
  const palettes = new Set();
  for (const theme of themes) {
    assert.notEqual(theme.artwork.light.src, theme.artwork.dark.src);
    assert.notEqual(theme.artwork.light.mobile, theme.artwork.dark.mobile);
    for (const scheme of ["light", "dark"]) {
      const { src, mobile } = theme.artwork[scheme];
      assert.notEqual(src, mobile);
      for (const path of [src, mobile]) await access(new URL("../web/public" + path, import.meta.url));
      const { tokens } = resolvePalette(theme, scheme);
      for (const key of TOKEN_NAMES) assert.ok(tokens[key], theme.id + " " + key);
      palettes.add(tokens.background + tokens.primary);
      for (const [text, surface] of [
        ["primary-foreground", "primary"], ["foreground", "background"],
        ["muted-foreground", "card"], ["muted-foreground", "muted"], ["muted-foreground", "popover"],
      ]) {
        const a = luminance(tokens[text]) + 0.05;
        const b = luminance(tokens[surface]) + 0.05;
        assert.ok(Math.max(a / b, b / a) >= 4.5, [theme.id, scheme, text, surface].join(" "));
      }
    }
    assert.ok(resolvePalette(theme, "dark", undefined, { amoled: true }).amoled);
  }
  assert.equal(palettes.size, 2 * themes.length);
});
