import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:18981";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  webServer: {
    command: "go run . -listen 127.0.0.1:18981 -config \"$DASHELL_TEST_PATH\"",
    env: { DASHELL_TEST_PATH: join(mkdtempSync(join(tmpdir(), "dashell-e2e-")), "services.json") },
    url: baseURL + "/api/services",
    timeout: 120000,
  },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
