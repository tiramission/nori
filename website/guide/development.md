# 开发与贡献指南

欢迎各种规模的贡献：附带诊断信息的 Bug 反馈、文档勘误、配色主题、VT 边界用例测试或核心引擎优化。也欢迎阅读 GitHub 上的 [`CONTRIBUTING.md`](https://github.com/tiramission/nori/blob/main/CONTRIBUTING.md)。

## 架构总览

Nori 是从零编写的 NSH **Native** 应用，严格遵守 **“TSX 管壳，Rust 管核”** 的边界：

```
┌─────────────────────────────────────────────────────────────┐
│ TSX / QuickJS 壳层 (App.tsx, src/*.tsx, store.ts)            │
│ • 自绘命令栏、标签栏、分屏布局容器                            │
│ • 设置中心、命令面板、搜索条、关于/更新弹窗                   │
│ • 多行粘贴确认条、进程退出占位卡、关闭确认弹窗                │
│ • signal / computed / effect 驱动 UI；调用 nshm 接口          │
└──────────────────────┬──────────────────────────────────────┘
                       │ nshm 模块调用（批量快照、命令、事件）
┌──────────────────────▼──────────────────────────────────────┐
│ Rust nshm 扩展 (ext/nori-native)                             │
│ • engine.rs : 会话注册表、读取线程、帧预算合并、脏行推送      │
│ • pty.rs    : Win32 ConPTY + 自动 PipeFallback 管道传输       │
│ • grid.rs   : 屏幕网格、Alt 屏幕、滚动区域、24bit/256 色、     │
│               CJK 宽字符与组合字符、Scrollback                │
│ • vt.rs     : 增量 VT/ANSI 状态机（CSI / OSC / DCS）          │
│ • encoding.rs : 流式 UTF-8 / GBK(CP936) / auto 解码器         │
│ • keys.rs   : 按键/鼠标/粘贴编码、bracketed-paste 防逃逸      │
│ • config.rs : JSON 配置、快捷键、默认值合并与容错             │
│ • paths.rs  : portable.flag 与 %APPDATA% 双模式路径解析       │
│ • updater.rs: Ed25519 + SHA256 验签、镜像回退、分渠道更新     │
│ • sys.rs    : Shell/WSL 探测、HKCU 右键菜单、诊断、日志       │
│ • TerminalSurface (Painter): Direct2D/DirectWrite 网格绘制   │
└─────────────────────────────────────────────────────────────┘
```

### 架构硬约束

- **只用 Native：** 不面向 GPUI、TUI 或 Web 编译 Nori。开发运行用 `nsh dev`、`nsh build`，测试用 `nsh test --target windows --headless`，打包只用 `nsh package --target windows`。
- **禁止逐字符跨 JS 桥通信：** Rust 在后台线程读取并解析 PTY 字节流，按帧预算合并高频突发输出，把脏行/可视区快照推给原生绘制表面。TSX 绝不创建上万个 `<Text>` 节点来拼字符格。
- **公开依赖：** 所有依赖来自 crates.io / 公开 git 或本仓库源码，不依赖、不提交任何本机私有 `.lib` 或绝对路径 DLL。

## 本地开发环境

已验证工具链：

- **NSH CLI 0.12.0 (`7b4d3a7`)** 并安装 `windows-linker` 组件（位于 `%LOCALAPPDATA%\nsh`）。
- **Rust stable MSVC**（开发测试于 Rust 1.101.0 `x86_64-pc-windows-msvc`），含 `rustfmt` 和 `clippy`。
- **Visual Studio Build Tools 2022**（MSVC 14.44 + Windows SDK 10.0.26100 或更新）。普通 PowerShell 直接 `cargo build` 即可自动找到 MSVC 链接器，无需手动跑 `vcvars`。
- **libclang**（配置 `LIBCLANG_PATH` 指向 `libclang.dll` 所在目录）。
- **Inno Setup 6.7+**（`ISCC.exe`），用于生成安装版 `.exe`。
- **Node.js 22+**，用于构建文档官网和运行发布清单脚本。

### Windows 短路径硬性要求

请把项目放在**短路径**下，例如 `C:\dev\nori` 或 `C:\mt`。NSH 的 native crate 构建会为每个依赖生成 `target/debug/build/<crate>/<hash>/out` 目录并拼入大量 `-L` 参数，路径太深会让链接器命令行突破 Windows 32,767 字符上限，报 `nsh rustc-cache: failed to run rustc ... (os error 2)`。

## 常用开发命令

在仓库根目录（`C:\dev\nori`）执行：

```powershell
# 1. Rust 单元测试（56 个：VT 解析、宽字符、编码、回滚、分屏、配置、便携路径、
#    更新签名正负例、回滚与镜像回退、管道中断与退出可靠性）
cargo test --manifest-path ext/nori-native/Cargo.toml
cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/nori-native/Cargo.toml --all -- --check

# 2. TSX/TS 类型检查（离线命中本地缓存 TypeScript 7.1.2）
$env:NSH_RUSTC_CACHE = "0"
nsh check --format json

# 3. 构建原生宿主可执行程序（不打包安装器）
nsh build

# 4. 运行无头原生集成测试（windows target，真实创建会话、app.press / app.keyboard.press 等）
$env:APPDATA = "C:\dev\nori-test-appdata"
$env:NORI_UPDATE_MIRROR_URL = ""
nsh test App.test.tsx --reporter default

# 5. 健康内核上的真实 ConPTY 验证（ConPTY 损坏的内核会跳过或报错）
$env:NORI_REQUIRE_REAL_CONPTY = "1"
cargo test --manifest-path ext/nori-native/Cargo.toml --lib conpty_ -- --test-threads=1
```

> **不要在同一个工作目录并发跑多个 `cargo` 或 `nsh` 构建**——它们会互相等待 `target/` 目录锁，看起来像卡死。首次 `nsh test` 编译原生依赖链约需 4–10 分钟，后续增量很快。Windows 上建议设置 `NSH_RUSTC_CACHE=0` 避免 rustc 包装器路径异常。

## 本地打包三产物

生成自签名开发证书（只放在 `Cert:\CurrentUser\My`，绝不自动导入任何信任库，`.pfx`/`.cer` 输出到仓库外目录）：

```powershell
.\scripts\new-dev-cert.ps1
```

一键构建安装版 + 绿色便携版 + MSIX：

```powershell
.\scripts\build-windows.ps1 -OutDir "C:\dev\nori\dist\windows"
```

只构建便携包（自更新 E2E 测试用，速度快很多）：

```powershell
.\scripts\build-windows.ps1 -OnlyPortable -OutDir "C:\dev\nori\dist\windows"
```

运行本地 `127.0.0.1` HTTP 自更新端到端测试（例如 `0.1.11 → 0.2.0` 正常更新且保留 `data/`，以及篡改压缩包、伪造签名、复制失败回滚、主源失败回退镜像共 5 个用例）：

```powershell
.\scripts\test-update-e2e.ps1
```

## 目录结构

```
C:\dev\nori
├── App.tsx                     # 根 TSX 组件
├── App.test.tsx                # 无头原生端到端测试（17 个场景）
├── nsh.json                    # NSH 应用清单（id、version、capabilities、windows）
├── ext/nori-native/            # Rust nshm 原生扩展
├── src/                        # TSX 壳组件、store、设计系统原语 ui.tsx、types、testBridge
├── assets/                     # SVG 应用图标源文件
├── themes/                     # 调色板定义
├── keys/release.pub            # 自更新公开验签公钥（公开文件！）
├── scripts/                    # 构建、打包、签名清单、证书与 E2E 测试脚本
├── docs/                       # ARCHITECTURE.md、DECISIONS.md (ADR)、STATUS.md、screenshots/
├── .github/workflows/          # ci.yml、release.yml、pages.yml、release-cache.yml
└── website/                    # VitePress 中英文双语官网（base /nori/）
```

## 沙箱权限（Capabilities）

`nsh.json` 给 JS/TSX 侧声明了受严格约束的最小权限：

```json
{
  "windows": { "kinds": ["normal"], "max": 4 },
  "clipboard": true,
  "homeDir": true,
  "fs": { "read": ["${homeDir}/.nori-test-bridge"], "write": ["${homeDir}/.nori-test-bridge"] },
  "host": ["nori-*"]
}
```

生产环境的文件读写、网络下载、注册表 `HKCU` 操作和子进程拉起全部在 Rust 原生扩展里执行，JS 沙箱**没有任何网络权限**。唯一窄化的文件目录授权 `${homeDir}/.nori-test-bridge` 专用于跨进程测试桥：无头模式 `App.test.tsx` 使用 `host.on("nori-test", ...)`；而在 `nsh test --target windows --headless` 下运行的 `NativeShot.test.tsx` 通过该目录里的原子 JSON 请求/响应文件驱动离屏 Direct2D 应用（平台 target 不支持 `host.handlers`）。正常双击启动时没有任何外部请求写入该目录，桥处于空闲状态。

## CI 与发布流水线

- **CI（`.github/workflows/ci.yml`）：** PR（仅 `base=main`、非 draft，新提交会取消旧的运行）与 push 到 `main` 时先运行轻量 `changes` job 按改动路径分类：仅文档/官网改动（`*.md`、`docs/`、`website/`、Issue/PR 模板等）跳过 Windows 构建，只运行 Ubuntu 上的 `docs` job（VitePress 构建 + 死链检查）；涉及代码或工作流时才在 `windows-latest` 并行运行 `windows-rust`（`cargo fmt --check`、`clippy -D warnings`、`cargo test` 与严格真实 ConPTY 测试）和 `windows-nsh`（用 `scripts/install-nsh.ps1` 下载并校验 SHA256 后安装官方 NSH 0.12.0 与 `windows-linker`，绝不调用 `install.ps1` 或 `nsh upgrade`，再执行 `nsh check`（断言 0 error 0 warning）、`nsh build` 和 `nsh test App.test.tsx`）；`workflow_dispatch` 强制运行全部 job。各 Windows job 先把代码复制到短路径 `C:\mt` 再恢复缓存（`actions/cache` v6，全部 action 运行在 Node 24 运行时），缓存键取自去除自身版本号后的 `ext/nori-native/Cargo.lock` 归一化哈希（版本升级不换键，依赖变更才换键），分层缓存 Cargo registry、`ext/nori-native/target`、根 `target\{debug,describe,runner}` 与 TypeScript 7.1.2；精确命中时跳过重复保存。PR 只恢复缓存、不保存缓存，缓存仅由 `main` 上的代码运行写入；release runner 缓存预热拆到独立 `.github/workflows/release-cache.yml`（依赖/打包/发布工作流变更 push 到 `main` 或手动触发），PR 不再显示被跳过的 job，tag 触发的 Release 仍从 `main` 恢复同名缓存。CI 走 crates.io 和 npmjs 官方源，不配置国内镜像。
- **Release（`.github/workflows/release.yml`）：** 推送 `v*` tag 触发（也支持 `workflow_dispatch` 指定 tag，并可勾选 `dry_run` 演练：完整构建、签名、暂存 `latest.json(.sig)` 与 Release Notes 但不发布），先核对 tag 版本与 `nsh.json` 及 `ext/nori-native/Cargo.toml` 版本一致，再从默认分支（`main`）恢复 NSH 与 release-runner 缓存、构建三包、用 Secrets 里的 `MSIX_CERT_PFX_BASE64` + `MSIX_CERT_PASSWORD` 给 MSIX 签名、用 `NORI_UPDATE_SIGNING_KEY` 生成 `latest.json` 和 `latest.json.sig`、生成 `SHA256SUMS.txt`，由 `scripts/make-release-notes.mjs` 生成中文优先 Release Notes（附英文折叠摘要）并发布**非 draft、非 prerelease** 正式 Release（含带版本号资产和固定名别名资产）。Release 发布会触发 `pages.yml` 把 `latest.json` 和 `.sig` 镜像部署到官网根目录。
- **Pages（`.github/workflows/pages.yml`）：** push 到 `main` 且命中官网路径、Release 发布或手动触发时，用 `actions/setup-node@v7` 的 npm 缓存与 `npm ci`（官方 npm 源）安装依赖，镜像 `latest.json(.sig)` 后构建 VitePress 并运行 `scripts/check-links.mjs` 校验站内链接、锚点与资源，再上传并部署 GitHub Pages。

更多设计取舍与架构决策记录见仓库 [`docs/DECISIONS.md`](https://github.com/tiramission/nori/blob/main/docs/DECISIONS.md)。
