import { defineConfig } from "vite";
import { orz } from "@orz/ui/vite";
import { themePaintGuardScript } from "@orz/ui/theme";
import { themeOptions } from "./web/themes.js";

// The Go server's CSP only runs scripts from this origin. Serve the library's
// pre-paint guard as a blocking local script, also cached by the offline shell.
function themeGuard() {
  const fileName = "theme-guard.js";
  const source = themePaintGuardScript(themeOptions);
  return {
    name: "dashell-theme-guard",
    configureServer(server) {
      server.middlewares.use("/" + fileName, (_req, res) => {
        res.setHeader("Content-Type", "text/javascript");
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName, source });
    },
    transformIndexHtml() {
      return [{ tag: "script", attrs: { src: "/" + fileName }, injectTo: "head-prepend" }];
    },
  };
}

export default defineConfig({
  root: "web",
  plugins: [orz(), themeGuard()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: "react", test: /node_modules\/(react|react-dom|scheduler)\// }],
        },
      },
    },
  },
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
});
