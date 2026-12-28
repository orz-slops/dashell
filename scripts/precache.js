import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

export async function buildWorker(dir) {
  const template = await readFile(new URL("./sw.js", import.meta.url), "utf8");
  const hash = createHash("sha256").update(template);
  const assets = [];
  const files = await readdir(dir, { withFileTypes: true, recursive: true });
  for (const file of files.filter((entry) => entry.isFile())) {
    const path = relative(dir, join(file.parentPath, file.name)).split(sep).join("/");
    // go:embed excludes hidden files and directories, including Vite's build metadata.
    if (path === "sw.js" || path.split("/").some((part) => /^[._]/.test(part))) continue;
    assets.push(path);
  }
  if (!assets.includes("index.html")) throw new Error("Missing index.html");
  for (const path of assets.sort()) hash.update(path).update(await readFile(join(dir, path)));
  const urls = assets.map((path) => path === "index.html" ? "/" : "/" + path);
  await writeFile(join(dir, "sw.js"), template
    .replace("__REVISION__", hash.digest("hex").slice(0, 16))
    .replace("__ASSETS__", JSON.stringify(urls)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildWorker("dist");
}
