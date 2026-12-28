# Dashell

- 在项目根目录运行 `nix develop path:./.nix`，使用同一套 Go、Node.js 和 pnpm 工具。
- 前端源文件在 `web/`。先运行 `pnpm install --frozen-lockfile` 和 `pnpm build`，再运行 Go 或 ko 命令。Go 嵌入 `dist/` 与 `services.json`，运行数据默认在本机 `data/` 或容器 `/data/`。
- 用 `gofmt -w main.go main_test.go` 格式化，再运行 `go vet ./...`、`go test ./...` 和 `go build ./...`。
- 运行 `pnpm test` 和 `./scripts/nix-build`。有 Chromium 时用 `pnpm test:e2e` 检查桌面和手机布局、清单编辑与离线重载。修改 GitHub Actions 后运行 `actionlint`。
- 测试和截图使用脱敏示例。真实清单、私钥和本地环境变量留在工作区外或被忽略的目录中。

## 任务完成后

除非用户另有说明，每次完成有文件改动的任务后，主动完成以下步骤，无需等用户再次提醒。

1. 运行相关验证，检查差异，只暂存本次任务的文件。运行 `git diff --cached --check` 后提交，保留用户的其他改动和本地 `HANDOFF.md`。
2. 每次提交前由本机 `.git/hooks/pre-commit` 从暂存区构建并更新 systemd 用户服务 `dashell.service`。不要用 `--no-verify` 跳过部署。若钩子缺失或更新失败，修复部署并确认本机运行的是本次提交对应的版本，保留 `~/.local/state/dashell/services.json`。
3. 提交后用 `systemctl --user is-active dashell.service` 检查服务，并确认 `http://127.0.0.1:8081/` 和 `/api/services` 均返回 HTTP 200。检查时不要输出清单内容。
4. 将当前分支推送到对应的远端分支，核对远端提交号与本地 `HEAD` 一致。向用户报告提交号、推送结果和本地部署状态。如有失败，说明具体原因和未完成的步骤。
