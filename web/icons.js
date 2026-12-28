const pngPrefix = "data:image/png;base64,";

export function customIcon(name) {
  return typeof name === "string" && name.startsWith(pngPrefix);
}

// Keep the original file in an isolated image context. Only pixels drawn on the
// canvas go into the catalog, so SVG markup never becomes part of the page.
async function thumbnail(blob) {
  const image = new Image();
  try {
    image.src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error();
    const canvas = document.createElement("canvas");
    const scale = 96 / Math.max(width, height);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    throw new Error("无法读取图标，请换一张有效的 SVG 或 PNG 图片。");
  }
}

export async function fileIcon(file) {
  if (file.size > 2 * 1024 * 1024) throw new Error("图标文件不能超过 2 MB。");
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (header.byteLength === 24 && header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a) {
    if (header.getUint32(16) > 4096 || header.getUint32(20) > 4096) {
      throw new Error("PNG 的宽和高不能超过 4096 像素。");
    }
    return thumbnail(file.slice(0, file.size, "image/png"));
  }
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    return thumbnail(file.slice(0, file.size, "image/svg+xml"));
  }
  throw new Error("请选择 SVG 或 PNG 图片。");
}

export function appStorePath(value) {
  const invalid = new Error("请粘贴包含应用 ID 的 App Store 链接。");
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw invalid;
  }
  const match = /^\/(?:([a-z]{2})\/)?app\/(?:[^/]+\/)?id([1-9]\d{0,14})\/?$/i.exec(url.pathname);
  if (!match || url.protocol !== "https:" || url.username || url.password ||
    !["apps.apple.com", "itunes.apple.com"].includes(url.host)) throw invalid;
  return `/api/icons/app-store/${match[1]?.toLowerCase() ?? "us"}/${match[2]}`;
}

export async function appStoreIcon(value, signal) {
  const path = appStorePath(value);
  const failed = new Error("暂时无法获取图标，请稍后重试或上传图片。");
  let response;
  try {
    response = await fetch(path, { method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
  } catch {
    throw failed;
  }
  if (response.status === 404) throw new Error("该地区的 App Store 未找到此应用，请检查链接。");
  if (!response.ok) throw failed;
  return thumbnail(await response.blob());
}
