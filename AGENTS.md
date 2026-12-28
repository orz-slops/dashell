# Dashell

- 在项目根目录运行 `nix develop`，使用同一套 Go、Node.js 和 pnpm 工具。
- 前端源文件在 `web/`，构建产物在 `dist/`。服务端从 `services.json` 内嵌示例清单，运行数据默认在 `data/`。
- 用 `gofmt -w main.go main_test.go` 格式化，再运行 `go vet ./...`、`go test ./...` 和 `go build ./...`。
- 运行 `pnpm test` 和 `pnpm build`。有 Chromium 时用 `pnpm test:e2e` 检查桌面和手机布局、清单编辑与离线重载。
- 测试和截图使用脱敏示例。真实清单、私钥和本地环境变量留在工作区外或被忽略的目录中。
