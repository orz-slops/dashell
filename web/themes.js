import { composeTheme, defaultTheme, markerOf, selectionOf } from "@orz/themes";

function theme(id, label, scene, [lightHue, darkHue, saturation = 1], night, neon, day, ink) {
  function artwork(scheme, hue) {
    const path = "/scenes/" + scene + "-" + scheme;
    return {
      src: path + ".webp",
      mobile: path + "-mobile.webp",
      filter: `hue-rotate(${hue}deg) saturate(${saturation})`,
    };
  }
  return {
    ...composeTheme({
      id, label,
      dark: palette(night, neon, true),
      light: palette(day, ink, false),
    }, [defaultTheme]),
    artwork: { scene, light: artwork("light", lightHue), dark: artwork("dark", darkHue) },
  };
}

export const themes = [
  theme("neon", "霓虹夜城", "night", [0, 0], "#0b0c14", "#c0ff39", "#f2f1ff", "#5d32cf"),
  theme("titan", "土星风暴", "orbit", [0, 0], "#100d23", "#ffb357", "#fff3e5", "#a44005"),
  theme("glacier", "极光冰川", "summit", [0, 0], "#06191f", "#49ffdb", "#e1faf7", "#006b64"),
  theme("torii", "绯红神社", "tide", [0, 0], "#200c16", "#ff697c", "#fff0ee", "#b51337"),
  theme("arcade", "蓝电街机", "night", [-26, -57], "#080e2c", "#52dfff", "#e8f3ff", "#005dc9"),
  theme("nova", "超新星", "orbit", [-57, -63, 0.92], "#200c2b", "#ff8de8", "#ffeefa", "#ab1576"),
  theme("wildfire", "烈焰山脊", "summit", [175, 179, 0.94], "#200f0a", "#ff9051", "#fff1dc", "#aa3600"),
  theme("sakura", "樱吹雪", "tide", [-29, -19, 0.91], "#271422", "#ffbad3", "#fff3f8", "#a22d64"),
  theme("toxic", "酸雨禁区", "night", [-109, -140, 0.76], "#0b1b10", "#8aff62", "#ecfbdc", "#357400"),
  theme("quasar", "深空脉冲", "orbit", [-159, -149, 0.92], "#060f24", "#8bacff", "#eef1ff", "#314bd1"),
  theme("amethyst", "紫晶之巅", "summit", [77, 82, 0.93], "#180f29", "#c9a0ff", "#f8efff", "#7628bb"),
  theme("lagoon", "碧海潮生", "tide", [178, 174, 0.9], "#051c25", "#62eaff", "#e4faff", "#006887"),
  theme("gold", "黑金帝国", "night", [166, 134, 0.79], "#19150c", "#ffda53", "#fff8cf", "#845500"),
  theme("plasma", "等离子海", "orbit", [119, 118, 0.88], "#041d19", "#4cffa3", "#e5fff1", "#006b47"),
  theme("frost", "月白雪岭", "summit", [29, 32, 0.43], "#111a26", "#d6edff", "#edf5fa", "#3e5677"),
  theme("eclipse", "日蚀余烬", "tide", [25, 30, 0.9], "#211310", "#ffaf86", "#fcefe4", "#943e28"),
];

export const themeOptions = { storageKey: "dashell:theme", themes, persistCustomThemes: false };

// The store also resolves these colours for AMOLED and text contrast. Keep
// the palette in hex, since those calculations run outside the browser.
function mix(a, b, weight) {
  return "#" + [1, 3, 5].map((i) => {
    const start = parseInt(a.slice(i, i + 2), 16);
    const end = parseInt(b.slice(i, i + 2), 16);
    return Math.round(start + (end - start) * weight).toString(16).padStart(2, "0");
  }).join("");
}

function palette(background, primary, dark) {
  const foreground = dark ? mix("#ffffff", primary, 0.05) : mix("#10101b", primary, 0.18);
  const reverse = dark ? background : "#ffffff";
  const shade = (weight) => mix(background, foreground, weight);
  const accent = mix(background, primary, dark ? 0.16 : 0.12);
  const border = shade(dark ? 0.16 : 0.18);
  const tokens = {
    background, foreground, primary, border, accent, ring: primary,
    card: dark ? shade(0.069) : "#ffffff",
    popover: dark ? shade(0.102) : "#ffffff",
    muted: dark ? mix(background, "#000000", 0.28) : shade(0.056),
    sidebar: dark ? mix(background, "#000000", 0.18) : shade(0.035),
    secondary: accent, input: shade(0.48),
    "primary-foreground": reverse,
    "muted-foreground": shade(dark ? 0.69 : 0.68),
    "card-foreground": foreground, "popover-foreground": foreground,
    "accent-foreground": foreground, "secondary-foreground": foreground,
    "selection-foreground": foreground, "sidebar-foreground": foreground,
    "sidebar-accent": accent, "sidebar-accent-foreground": foreground,
    "sidebar-primary": primary, "sidebar-primary-foreground": reverse,
    "sidebar-border": border, "sidebar-ring": primary,
  };
  tokens.marker = markerOf(tokens);
  tokens.selection = selectionOf(tokens);
  return { base: { theme: defaultTheme.id }, tokens };
}
