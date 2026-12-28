import { defineConfig } from "vite";
import { orz } from "@orz/ui/vite";

export default defineConfig({
  root: "web",
  plugins: [orz({ unstyled: ["button"] })],
  build: { outDir: "../dist", emptyOutDir: true },
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
});
