# Dashell

像素风格的 Homelab 导航页。Go 提供共享清单和静态文件，React 和 `@orz/ui` 负责界面。手机与电脑共享服务地址，每台设备独立保存主题、收藏和最近同步的清单。所有字体、图标和插画都由本站提供。

## 切换主题

点右上角的调色板，从 16 套主题里选一套。桌面端把鼠标停在主题名上就能预览，按 Esc 退出预览。默认用「霓虹夜城」，插画和界面跟随系统明暗模式（Auto）一起切换。也可以固定为白天（Light）或夜晚（Dark），在模式旁的下拉菜单里开启 AMOLED 纯黑背景。

| 像素场景 | 主题 |
| --- | --- |
| 城市 | 霓虹夜城、蓝电街机、酸雨禁区、黑金帝国 |
| 星环 | 土星风暴、超新星、深空脉冲、等离子海 |
| 雪岭 | 极光冰川、烈焰山脊、紫晶之巅、月白雪岭 |
| 鸟居 | 绯红神社、樱吹雪、碧海潮生、日蚀余烬 |

主题通过 `web/themes.js` 中的 `@orz/themes` 调色板和 `@orz/ui` 主题仓库管理，同一浏览器的标签页会同步选择。离线缓存就绪后，断网也能换主题。主题不会写入共享清单。

## 单文件部署

在 Git 仓库根目录使用已启用 flakes 的 Nix。第一次构建需要能访问 GitHub、Nix 缓存和 npm 仓库。

```sh
./scripts/nix-build
./result/bin/dashell
```

仓库采用 Git SHA-256 格式。部分 Nix 版本直接执行 `nix build .` 会提示 `unknown object format 'sha256'`。`./scripts/nix-build` 将 Git 已跟踪文件的工作区内容复制到临时目录，再通过 `path:` 构建，避免把本地的 `data/` 和 `.env` 等未跟踪文件复制到 Nix 存储。新增源文件请先用 `git add` 加入版本管理。

打开 <http://127.0.0.1:8080>。构建会先生成前端，再将网页、字体、图标、离线缓存脚本和示例清单嵌入 Go 程序。部署时只需复制 `result/bin/dashell`。默认在工作目录的 `data/services.json` 保存共享清单。升级时保持工作目录或 `-config` 路径不变，替换程序并重启。

## Docker

GitHub Actions 发布的镜像名为 `ghcr.io/<owner>/<repo>`，其中仓库所有者和仓库名均为小写。以下示例适用于 Linux 上的常规 Docker，使用本仓库的镜像。

```sh
mkdir -p data
docker run -d --name dashell --restart unless-stopped \
  --user "$(id -u):$(id -g)" --read-only \
  -v "$PWD/data:/data" -p 127.0.0.1:8080:8080 \
  ghcr.io/orz-slops/dashell:latest
```

镜像默认监听 `:8080`，把清单写入 `/data/services.json`。请挂载整个可写目录，保存时服务会在同一目录创建临时文件并原子替换清单。上例用宿主机当前用户写入目录。保留镜像默认用户时，请让容器内 UID/GID `65532:65532` 有权写入挂载目录。Docker 的 `--read-only` 只限制容器根文件系统。若要禁止编辑清单，在镜像名后追加程序参数 `-read-only`。

示例只将端口映射到本机。其他设备可通过可信的 HTTPS 反向代理访问。**默认没有登录验证，请勿直接将可写服务暴露到公网。**

### 在本地用 ko 构建

在已启动 Docker 的环境中运行以下命令。将 `linux/amd64` 换为 `linux/arm64` 即可为 ARM64 主机构建。

```sh
nix develop path:./.nix
pnpm install --frozen-lockfile
pnpm build
ko build --local --base-import-paths --platform=linux/amd64 --tags=latest .
```

将上面的 `docker run` 命令中的镜像名换成 `ko.local/dashell:latest` 即可使用本地镜像。`.ko.yaml` 固定基础镜像，并通过 Go 链接参数设置容器内的默认地址和清单路径。仍可使用 `-listen`、`-config` 覆盖。

### GitHub Actions

`.github/workflows/ci.yml` 在拉取请求、推送到 `main` 或推送匹配 `v[0-9]*` 的标签时，运行 Nix 构建、前后端测试、浏览器测试和 Docker 挂载写入检查。只有推送事件通过检查后才会发布 `linux/amd64` 和 `linux/arm64` 镜像。

| 触发事件 | GHCR 镜像标签 |
| --- | --- |
| 推送到 `main` | `latest` 和 `sha-<提交前 12 位>` |
| 推送版本标签，如 `v1.2.3` | `v1.2.3` 和 `sha-<提交前 12 位>` |

发布任务使用 GitHub 自动提供的凭据，并单独申请 `packages: write`。仓库或组织需允许 Actions 写入对应的 GHCR 包。推送镜像失败时会在 10 秒后重试一次。推送完成后，任务会比对两个标签的镜像清单，并分别拉取 AMD64 和 ARM64 镜像。私有镜像需要先登录 GHCR 才能拉取。

## 开发

```sh
nix develop path:./.nix
pnpm install --frozen-lockfile
pnpm build
go run .
```

直接执行 Go 编译、测试或 ko 构建前，先运行 `pnpm build` 生成 `dist/`。前端热更新可另开终端运行 `nix develop path:./.nix -c pnpm dev`，Vite 将 API 请求转给本地 8080 端口的 Go 服务。使用 `go run . -web dist` 可直接读取外部构建目录。更新嵌入资源时需重新构建前端并编译 Go 程序。

`package.json` 用 npm 的 `master` 标签选择 `@orz/ui`。`pnpm-lock.yaml` 固定了本次验证的解析结果。两份 flake 已锁定同一版 nixpkgs。更新工具链时，请在全新检出的仓库中按顺序运行以下命令。`path:.` 会读取整个工作目录，包括 Git 忽略的文件，请勿在含有本地清单或凭据的目录中执行。

```sh
nix flake update nixpkgs --flake path:./.nix
nix flake update dev --flake path:.
./scripts/nix-build
```

只构建前端可用 `./scripts/nix-build frontend`。若依赖变动导致 Nix 报告 `dashell-pnpm-deps` 哈希不匹配，核对锁文件后更新 `flake.nix` 中的 `fetchPnpmDeps.hash` 并重新构建。

## 配置服务

初始的 12 个 `.home.arpa` 地址是示例。首页按分类展示所有服务。按 `/` 或 `Ctrl/⌘ K` 搜索，回车打开第一项，Esc 清空搜索。点底部收藏栏的图标也能打开服务，手机上可以左右滑动。

清单可写且在线时，点右上角「编辑」进入编辑模式。每次保存立即生效，点「完成编辑」或刷新页面返回浏览模式。编辑开关只控制页面操作，不能代替访问认证。

- 点「添加服务」新建入口，点服务旁的「⋯」修改服务或多选所属分类。每个服务至少保留一个分类，新加入的服务排在对应分类末尾。名称、地址、描述和图标在各分类中同步，删除服务会从所有分类移除。
- 点「管理分类」可以新建、改名或删除空分类。点分类标题旁的「排序」，通过拖动手柄、在手柄上按上下方向键或点上下按钮调整本分类。点「完成」保存，点「取消」或按 Esc 放弃排序。先清空搜索才能排序。
- 点星标可切换本机收藏。同一服务在底部只显示一次，收藏状态不会写入共享清单。
- 默认在首次保存时创建 `data/services.json`。也可参考根目录的 `services.json` 写好自己的文件，用 `-config /path/to/services.json` 指定。手工修改文件后重启服务。清单应由一个进程写入。
- 新格式的 `items` 包含唯一服务，`categories` 中每个分类的 `ids` 决定其显示顺序。旧版带 `category` 的服务数组和离线快照仍能读取，按分类首次出现的顺序分组，保留组内原顺序。读取不会改写旧文件，首次从新版页面保存清单时才转换。旧版程序无法读取新格式，计划回滚时请预先备份旧文件。
- 页面「已同步」表示清单读取成功。服务端不主动探测链接。其他设备每分钟和切回页面时刷新。如果保存时发生版本冲突，请关闭编辑窗口后重新打开，核对最新内容再保存。
- 清单只接受 HTTP / HTTPS 地址。请勿在地址中放入凭据或敏感查询参数。清单会缓存到当前浏览器，需要退出共享设备时请清除本站数据。

### 自定义服务图标

在「添加服务」或「编辑服务」中找到「服务图标」。左侧显示当前选择，点「保存」后才同步到其他设备。

- 点「上传图标」，也可以把 SVG 或 PNG 拖放到图标区域，或在该区域粘贴图片。文件最大 2 MiB，PNG 的宽和高各不超过 4096 像素。
- 点「App Store」，粘贴从 Apple App Store 分享的 HTTPS 应用链接，点「获取图标」。链接不含地区时默认查询美国区。此操作保留原来的服务地址，获取失败也会保留之前的图标。
- 点任一内置图标再保存，即可替换自定义图标。

浏览器按原比例把图片转成最长边 96 像素的 PNG 缩略图，存入共享清单的 `icon` 字段。原文件和商店链接不会保存。备份清单即可备份图标，离线重载也可显示。整份清单仍有 1 MiB 上限。回退到不支持自定义图标的版本前，请先换回内置图标。

只有手动取图时，Dashell 服务端才会用应用 ID 和地区查询 `itunes.apple.com`，并从 Apple 的 `mzstatic.com` 图片服务器下载图标。服务端需要能通过 HTTPS 访问这两个站点。只读模式下不提供取图接口。

## 在手机上安装

手机需要能够访问站点以及卡片中的内网地址。可通过可信的 HTTPS 反向代理转发到本机 8080 端口，保留原始 Host，使用独立域名的根路径。也可让 Go 直接加载手机信任的证书，证书域名应与访问地址一致。

```sh
./result/bin/dashell -listen :8443 -tls-cert /path/to/fullchain.pem -tls-key /path/to/key.pem
```

**默认无登录验证，任何能访问站点的设备均可读取并修改共享清单。** 仅在可信内网开放。需要限制写入时可启用 `-read-only`，或在反向代理添加认证。证书和清单请放在静态文件目录之外。

- Android 使用 Chrome，点导航页顶部的安装按钮，也可从浏览器菜单安装。
- iOS 使用 Safari，选择「分享」→「添加到主屏幕」，如有「作为网页 App 打开」请开启。
- 手机用普通 HTTP 内网 IP 访问时通常无法启用 Service Worker。第一次用 HTTPS 完整打开并同步成功后，可以离线搜索已缓存的清单、使用收藏栏和换主题。离线或只读时会退出编辑模式，未提交的更改会取消。访问服务仍需网络。

## 验证

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
go vet ./...
go test ./...
go build ./...
actionlint
pnpm exec playwright install chromium
pnpm test:e2e
```

已有 Chromium 时可将 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 设为其可执行文件路径，跳过 Playwright 浏览器下载。浏览器测试使用独立临时清单和 18981 端口，覆盖桌面和手机视口。Node 逻辑测试也可以直接运行 `node --test tests/*.test.js`。

## 许可

Dashell 的原创代码和资源通过 [CC0 1.0 Universal](LICENSE) 贡献给公共领域。第三方依赖、字体和图标仍适用各自的许可。
