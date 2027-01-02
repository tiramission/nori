# 常见问题 FAQ

### Nori 用的是什么界面技术？是套壳 Web 页面或 Electron 吗？

不是。Nori 只使用 **NSH 0.12.0 的 Native 后端**：真正的 Win32 窗口、原生 NSH 视图组件和自定义 `TerminalSurface` 原生组件（通过 Painter 接口走 **Direct2D/DirectWrite** 绘制）。没有 Electron、没有 Chromium Embedded Framework、没有 WebView2 应用壳。TSX 组件运行在嵌入式 QuickJS 上（`signal`/`computed`/`effect` 响应式），只在批量快照和指令边界与 Rust `nshm` 通信，绝不逐字符跨桥传输。

### 为什么状态栏显示「管道后备」而不是 `ConPTY`？

Nori 优先尝试 Windows 原生 ConPTY（`CreatePseudoConsole`）。在健康的 Windows 10/11 机器上走真实 ConPTY。但在部分虚拟机、沙箱或内核 `condrv` 驱动异常的机器上，`CreatePseudoConsole` 会返回 `0x80070006`（句柄无效）错误。与其直接报错打不开 Shell，Nori 会记录一条警告日志，并自动通过重定向管道拉起 Shell（传输层标识 `pipe-fallback`）：对 PowerShell 使用内置交互式循环，命令执行、ANSI 颜色、UTF-8 中文和 `Ctrl+C` 中断都能正常工作。只要回退到管道传输，状态栏就会诚实地显示「管道后备」。

在真实 ConPTY 通道下，ConPTY 按 Windows 设计会把控制台的 UTF-16 字符流转换成 UTF-8 字节流，因此 Nori 在 ConPTY 上**恒按 UTF-8 解码/编码线路数据**，即使子进程 `cmd.exe` 跑在 CP936 代码页下也不会出现乱码。

### 为什么 `ipconfig` 或 `ping` 的输出出现过乱码？

- 在管道后备模式（`pipe-fallback`）下，如果某个 Shell 配置编码设为 `utf8`（`powershell-7` 的默认值），而原生控制台工具绕过 PowerShell 字符串编码直接输出 GBK 原始字节，就可能出现乱码。可以到 **设置 → Shell 配置** 把该配置编码改成 `auto` 或 `gbk`，或者在 `cmd` 里执行 `chcp 65001` 切到 UTF-8 代码页。
- 在 ConPTY 通道下字节流按 Windows 契约恒为 UTF-8，中文 `ipconfig`/`ping` 输出会按 UTF-8 正确解码显示。

### 为什么在真实 ConPTY 下多行粘贴后没有直接执行最后一行？

这是标准终端的安全和 bracketed paste 行为：在启用了 bracketed paste 的 PSReadLine/readline 中，粘贴的换行会进入编辑器的多行缓冲，让你**先审阅要执行什么，再自己按回车确认**。Nori 在 ConPTY 上**故意不追加回车**，保证粘贴绝不盲目执行命令。开启 `pasteConfirmMultiline` 时，Nori 还会在发送前额外确认一次。而在管道回退模式（没有行编辑器、只有 `ReadLine()` 循环）下，粘贴会自动补末尾换行，使每一行都能完整执行。

### 安装 MSIX 报错 `0x800B0109`（证书链不受信任 / publisher certificate could not be verified）怎么办？

在侧载 `.msix` 之前，你需要把该 Release 附带的 `Nori.cer` 导入**当前用户的 `受信任的人`（TrustedPeople）**存储：

```powershell
Import-Certificate -FilePath .\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople
```

不导入时 Windows 不信任自签名证书安装的 MSIX。也可以双击 `Nori.cer` → 安装证书 → 当前用户 → 将所有证书放入下列存储 → **受信任的人**。

注意：**不要**导入到 **受信任的根证书颁发机构（Trusted Root Certification Authorities / Root）**——那会让这张自签名证书变成你系统的根 CA，是不必要的安全风险。详细说明见[安装与卸载](./installation.html)。

### Windows SmartScreen 弹出“Windows 已保护你的电脑”怎么办？

Nori 是开源项目，没有购买商业 EV/OV 代码签名证书，新版本没有积累 SmartScreen 信誉。请先对照 Release 页面上的 `SHA256SUMS.txt` 核对下载文件的 SHA256 值，确认无误后点击 **更多信息（More info）→ 仍要运行（Run anyway）**。Nori 绝不会引导你去关闭全局杀毒软件或 SmartScreen 防护。

### Nori 支持调整窗口背景透明度吗？

分两种：**0–100% 整窗数值调光不支持**——NSH 0.12 的 Win32 原生宿主没有暴露分层窗口 Alpha / 整窗不透明度接口，因此 Nori 不提供会骗人的不透明度滑块，`windowOpacity` 仅保留为旧配置兼容字段。**系统背景材质支持**——NSH 0.12.0 公开支持 Windows 11 的 DWM 系统材质（build 22621+），Nori 在 设置 → 外观与字体 提供 **实色（默认）/ Mica / Mica Alt** 三选一（`config.json` 的 `windowBackdrop`）：**Mica** 以桌面壁纸取色、着色更轻，适合作为窗口整体背景；**Mica Alt** 在同一壁纸上叠加更强的着色，原本用于带标签页层次的 WinUI 应用（标题栏与内容区有层次差），在 Nori 中表现为更浓、对比更强的材质底色。主窗口与次级普通窗口的材质覆盖标题栏、标签栏、状态栏、窗格标题、终端正文与设置/关于页背景；Quake 是无边框 `panel`，材质激活时改用视图级系统背景模糊；设置卡片、菜单与弹窗保持实色。终端正文另外支持 **终端背景遮罩**（`materialOverlayOpacity`，默认 50%）：把当前主题的终端背景色按所选不透明度叠在材质之上，0% 为纯材质，100% 等同实色终端背景，避免壁纸杂乱时文字难读。切换采用两阶段过渡，避免切回实色时背景闪烁。旧版 Windows 自动回退实色。

### 怎么添加自定义主题？

在配置同级的 `themes/` 目录（`%APPDATA%\Nori\themes`，便携版 `<exe目录>\data\themes`）放入一个 `.json` 文件即可，可以是单个主题对象或对象数组。推荐先在 设置 → 外观与字体 → 自定义主题 点击「导出当前主题模板」，基于生成的 `custom-theme.json` 修改 `id`、`name` 与颜色；`id` 只能用小写字母、数字、`-`、`_`，不能与内置主题重名。保存后后台每 1.8 秒检测一次变化并自动热加载，也可以点「重新加载」立即生效；格式错误会在诊断列表说明原因，不会影响其他主题。正在使用的自定义主题被删除或改坏时，Nori 自动回退 `system` 主题。

### SSH 功能需要安装什么？为什么不内置 SSH 协议？

Nori 的 SSH Phase 1 使用 Windows 可选功能「OpenSSH 客户端」（`ssh.exe`，Windows 10 1809+ 自带），在 设置 → 应用 → 可选功能 中启用即可。Nori 不内嵌 SSH 协议栈也不捆绑 `ssh.exe`：自研需要重做认证、known_hosts、2FA、ProxyJump、ssh_config 与 PTY/resize 等完整链路，安全与维护成本高；直接复用系统 OpenSSH 可以原生获得这些能力。Nori 只保存主机记录与启动参数，不保存密码、口令或私钥。如果提示找不到 `ssh.exe`，请先确认上述可选功能已启用。

### 侧栏怎么隐藏？快捷键是什么？

主窗口宽度 ≥ 860px 时默认显示工作区侧栏，点击标题栏最左侧的侧栏图标按钮（悬停提示「显示/隐藏工作区侧栏（Ctrl+Shift+B）」）或按 `Ctrl+Shift+B` 即可切换，状态持久化到 `config.json` 的 `sidebarVisible`。侧栏以单行列表显示标签与分屏窗格，下方是「远程主机」列表；窄窗口、设置/关于页与 Quake 面板会自动隐藏它以保留终端空间。

### 怎么在 Windows 资源管理器右键里打开 Nori？

- 如果你用的是 Inno Setup 安装版，右键任意文件夹或文件夹空白区域，点击 **在此处打开 Nori / Open in Nori** 即可。
- 如果你用的是 MSIX 包（Windows 11），资源管理器右键菜单（含“显示更多选项”）中的 **在此处打开 Nori** 由包内 `NoriContextMenu.dll` 与应用清单提供，无需也不支持 HKCU 注册表开关；Windows 10 请使用 Inno 安装版。
- 如果你用绿色便携版，或者之前关掉了右键菜单集成：标准模式下可在 **设置** 里一键开启“资源管理器右键菜单”，只写 `HKCU` 注册表，不需要管理员权限；**便携模式刻意不改注册表**，所以该开关在便携模式下禁用。

### 日志在哪里？怎么提交 Bug 反馈？

日志写入本地文本文件：标准模式在 `%LOCALAPPDATA%\Nori\logs`，便携模式在 `<exe目录>\data\logs`。打开顶部栏的 **关于** 页面，点击 **复制诊断信息**——它会把产品版本、构建信息、系统信息、传输通道（`ConPTY` 或 `管道后备` / `pipe-fallback`）、路径、字体配置和会话元数据复制到剪贴板。带着这份信息到 [tiramission/nori](https://github.com/tiramission/nori/issues) 提 Issue 即可。Nori 不会自动上传任何内容。
