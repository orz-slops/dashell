# Dashell

像素夜城风格的 Homelab 导航页。Go 提供共享清单和静态文件，React 负责界面。手机与电脑共享服务地址，每台设备独立保存星标、视图和最近同步的清单。所有字体、图标和插画都由本站提供。

## 启动

在项目根目录使用已启用 flakes 的 Nix。第一次需要能访问 GitHub、Nix 缓存和提供 `@orz/ui` 的 npm 仓库。

```sh
nix develop
pnpm install --frozen-lockfile
pnpm build
go run .
```

打开 <http://127.0.0.1:8080>。前端热更新可另开终端运行 `nix develop -c pnpm dev`，Vite 将 API 请求转给本地 8080 端口的 Go 服务。生产环境使用 `pnpm build` 生成的 `dist/`，其中包含离线缓存所需的 Service Worker。

`package.json` 用 npm 的 `master` 标签选择 `@orz/ui`。`pnpm-lock.yaml` 固定了本次验证的解析结果。两份 flake 已锁定同一版 nixpkgs。更新工具链时按顺序运行以下命令。

```sh
nix flake update nixpkgs --flake ./.nix
nix flake update dev
nix build
```

`nix build` 只构建服务端。部署时复制 `result/bin/dashell` 和已生成的 `dist/`，从含有 `dist/` 的目录启动，或用 `-web` 指定目录。也可在开发环境中运行 `go build -o bin/dashell .`。

## 配置服务

- 初始的 12 个 `.home.arpa` 地址是示例。用每张卡片的「⋯」修改或删除服务，右上角「添加服务」可新建入口。分类可以手动输入。按 `/` 或 `Ctrl/⌘ K` 搜索，回车打开第一项。
- 默认在首次保存时创建 `data/services.json`。也可先参考根目录的 `services.json` 写好自己的文件，再用 `-config /path/to/services.json` 指定。手工修改文件后重启服务。清单应由一个进程写入。
- 页面「已同步」表示清单读取成功。服务端不主动探测链接。其他设备每分钟和切回页面时刷新。如果保存时发生版本冲突，请关闭编辑窗口后重新打开，核对最新内容再保存。
- 清单只接受 HTTP / HTTPS 地址。请勿在地址中放入凭据或敏感查询参数。清单会缓存到当前浏览器，需要退出共享设备时请清除本站数据。

## 在手机上安装

手机需要能够访问站点以及卡片中的内网地址。可通过可信的 HTTPS 反向代理转发到本机 8080 端口，保留原始 Host，使用独立域名的根路径。也可让 Go 直接加载手机信任的证书，证书域名应与访问地址一致。

```sh
./bin/dashell -listen :8443 -tls-cert /path/to/fullchain.pem -tls-key /path/to/key.pem
```

**默认无登录验证，任何能访问站点的设备均可读取并修改共享清单。** 仅在可信内网开放。需要限制写入时可启用 `-read-only`，或在反向代理添加认证。证书和清单请放在静态文件目录之外。

- Android 使用 Chrome，点导航页顶部的安装按钮，也可从浏览器菜单安装。
- iOS 使用 Safari，选择「分享」→「添加到主屏幕」，如有「作为网页 App 打开」请开启。
- 手机用普通 HTTP 内网 IP 访问时通常无法启用 Service Worker。第一次用 HTTPS 完整打开并同步成功后，可以离线搜索已缓存的清单、切换视图和管理本机收藏。访问服务仍需网络。

## 验证

```sh
go test ./...
go vet ./...
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

已有 Chromium 时可将 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 设为其可执行文件路径，跳过 Playwright 浏览器下载。浏览器测试使用独立临时清单和 18981 端口，覆盖桌面和手机视口。Node 逻辑测试也可以直接运行 `node --test tests/*.test.js`。
