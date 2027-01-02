# Nori 架构说明

> 中文为主文档；英文版见 [ARCHITECTURE.en.md](ARCHITECTURE.en.md)。

## 总览

Nori 是基于 **NSH 0.12.0（Native 后端）** 的原生 Windows 终端模拟器，由两层组成：

- **工作台外壳（TypeScript / TSX）**：`App.tsx` 与 `src/*.tsx` 运行在 NSH 的 QuickJS 运行时中，直接跑在 Win32 原生宿主上。没有 React、没有 DOM，使用 NSH 的 `signal` / `computed` / `effect` 响应式图与原生控件（`<View>`、`<Text>`、`<Scroll>`、来自 `nsh/base` 的 `<Button>`/`<Input>`、来自 `nsh/desktop` 的原生 `Menu.popup`）。
- **终端核心（Rust `nshm` 扩展）**：`ext/nori-native` 编译进 Windows runner 并与 Win32 宿主直接链接，负责 ConPTY/回退管道会话、VT 解析、屏幕网格与回滚、编码、键盘/鼠标输入编码、Direct2D 终端画布绘制、配置与路径解析、进程树监控、资源管理器右键菜单注册以及签名自更新。

## 模块地图

```text
App.tsx                        入口挂载与顶层布局：标题栏、标签栏、工具栏、状态栏、空态与错误兜底
src/
  ui.tsx                       设计系统原语：Btn / IconBtn / ToolButton / Badge / Kbd / ToggleSwitch
                               以及 withAlpha、luminance、contrastRatio、contrastText、monoFont
  store.ts                     全局 signal：标签、活动标签/面板、配置、主题、浮层、会话元数据、
                               命令列表、toast（含语义色调）、设置页签与更新状态
  types.ts                     类型定义、快捷键显示、编码/参数解析、shortCwd 等纯函数辅助
  PaneView.tsx                 TerminalSurface 宿主：键盘/鼠标/IME 代理、面板标题栏、退出占位卡片
  SplitTreeView.tsx            二叉分屏递归渲染、可拖拽分隔条
  Overlays.tsx                 命令面板、回滚搜索栏、多行粘贴确认条、关闭确认框、欢迎卡片、toast
  SettingsView.tsx             设置中心：外观与字体（主题卡片/排版/光标）、Shell 配置（分段编码控件）、
                               终端行为、快捷键 JSON、系统与更新
  AboutView.tsx                关于页：Hero 版本信息、软件更新状态机、传输通道诊断与复制、开源许可
  testBridge.ts                测试桥（无头 host 通道 + 受限目录回环文件桥，仅测试时启用）
ext/nori-native/src/
  lib.rs                       native_module 注册、.CRT$XCU 早期日志与路径初始化
  paths.rs                     AppPaths（便携 vs 标准模式）与纯路径解析逻辑
  config.rs                    AppConfig / Profile、默认值、损坏配置恢复、原子 JSON 落盘与 sanitize
  palette.rs                   内置调色板与 WCAG AA 对比度单测
  grid.rs                      Cell / Row / Grid（主/副屏、回滚环、光标、SGR、宽字符、reflow、选区、搜索、OSC 133 提示符标记、OSC 8 链接表、DEC 2026 同步输出）
  vt.rs                        流式 VT/ANSI 状态机（Ground/ESC/CSI/OSC/DCS…），OSC 0/2/7/9;9/52/8/133
  boxdraw.rs                   U+2500–U+259F 框线/块元素矢量矩形几何
  links.rs                     外部 URL 安全校验（仅 http/https/mailto）
  encoding.rs                  UTF-8 流式解码、GBK (CP936)、Auto 滑窗评分、输入编码
  keys.rs                      键盘与鼠标转义序列编码（xterm 修饰键、SGR 鼠标、DEC 1004 焦点上报）
  pty.rs                       Windows ConPTY 启动/读写/调整大小、回退管道、进程树快照与终止、Shell 探测
  ssh.rs                       系统 OpenSSH 定位、SSH 主机清洗/参数构造与 ~/.ssh/config 导入
  shell_integration.rs         Nori 自有 OSC 133 PowerShell 脚本、追加参数构造与 Profile 信息（不读写启动文件）
  engine.rs                    会话注册表、读线程与帧预算脏行快照、搜索/选区/粘贴队列与预览格式化
  term.rs                      Term 原生模块 API（会话创建、写入、元数据、缓冲区导出等）
  split_tree.rs                纯二叉分屏树操作与相邻焦点导航
  surface.rs                   #[component] TerminalSurface：Direct2D 画布渲染 + 16ms 代际定时器
  updater.rs                   Ed25519/SHA256 清单与逐资产校验、下载、分渠道更新（portable/Inno/MSIX）
  sys.rs                       HKCU 资源管理器右键菜单开关（MSIX 下拒绝写入）、诊断信息、app.json 版本读取
ext/nori-context-menu/         独立 Rust COM cdylib：MSIX 的 Windows 11 新式文件夹右键菜单
  src/lib.rs                   IExplorerCommand + IObjectWithSite、目录解析、ShellExecuteExW 启动与参数转义
  build.rs                     Windows SDK rc.exe 编译 .rc，将 MSIX 身份清单链接进 PE 资源（RT_MANIFEST #1）
```

## 并发与背压模型

1. 每个 PTY 会话拥有独立的读线程，阻塞在 ConPTY 输出管道的 `ReadFile` 上。
2. 每次 `ReadFile` 批次（最多 64 KiB）经配置对应的流式解码器解码后，送入 VT 解析器并在短暂 `Mutex` 内写入 `Grid`。高吞吐输出被自然合并：UI 从不排队逐字节消息。
3. 网格维护有界回滚（`VecDeque<Row>`，上限为 `scrollbackLines`，默认 10,000 行），即使在 100,000+ 行洪泛下内存也有界；配置重载会即时应用到运行中会话。
4. 单调递增的 `generation: AtomicU64` 在任意可见变化时自增；`TerminalSurface` 以 16 ms 间隔（生命周期归属组件）仅在代际或光标闪烁相位变化时重绘。
5. 用户按键通过极小的代理 `<View>` → `Term.writeKey(...)` 或 `Term.writeText(...)` → 在写互斥锁保护下立即 `WriteFile` 到 PTY 输入管道；特殊键的转义编码在 Rust（`keys.rs`）完成。
6. TSX 仅对**可见标签页**以 250 ms 间隔轮询会话元数据（`Term.getMetaJson(sessionId)`：标题、cwd、前台进程、运行状态、退出码），用于更新标签与状态栏。

## 渲染管线

- `TerminalSurface` 挂载填满父容器的 `canvas(painter)`。`.on_layout` 根据实测单元格尺寸计算整数 `cols`/`rows`，仅在维度变化时调用 `ResizePseudoConsole`。
- 每一帧依次绘制：
  1. 终端纯色背景。
  2. 逐行背景区间（合并背景色相同的相邻单元格）。
  3. 搜索命中高亮与活动选区高亮。
  4. 按（前景色、粗体、斜体）分组的文本 run，按 `col * cellWidth` 精确绘制，字体栈允许 DirectWrite 为 CJK 与 emoji 回退；宽字符占 2 格（`width = 2` 主格 + `width = 0` 续格）。
  5. 下划线/删除线、光标（块/竖线/下划线，失焦空心）、带下划线的 IME 组合串与视觉响铃闪烁。

## 视觉与交互设计系统（v0.1.4）

- **设计原语**：`src/ui.tsx` 统一封装按钮（primary / secondary / ghost / danger / dangerGhost）、图标按钮、标题栏文字按钮、Badge、Kbd、开关；所有可交互元素带悬停/按下/键盘聚焦（focusVisible）状态，并通过 `accessibilityLabel` 提供语义名称。
- **对比度守卫**：`themes/palettes.json` 中八套主题的 UI 配色（正文、次级、弱化文字、强调色、语义色、按钮文字）由 Rust `palette.rs` 的 `every_palette_ui_meets_wcag_aa_text_contrast` 单测按 WCAG AA（弱化文字 ≥ 4.5:1，正文 ≥ 7:1）强制校验；`contrastText()` 为强调/危险按钮自动选择可读前景色。
- **键盘可达性**：标签页选中区与关闭按钮为兄弟节点避免嵌套；标签、主题卡、编码分段控件、设置页签使用原生 `<Button role="tab|radio|option|switch">`；命令面板每次打开重置选中项并随键盘滚动，粘贴确认条支持 `Esc` 取消，关闭确认框支持点击遮罩取消。
- **信息层级**：标题栏动作使用 30×28 纯图标按钮（悬停 tooltip 与无障碍标签提供 侧栏 / 分屏 / 命令 / 搜索 / 设置 / 关于），新建标签为 `+` / `▾` 无边框图标组；工作区侧栏固定 208px，标签 32px / 分屏 26px / SSH 主机 30px 单行列表，完整路径与目标写入 tooltip；状态栏 26px、11px 字号并显示 `~` 家目录缩写；关于页将 `transportInfoJson` 解析为中文章节与 Badge；粘贴预览保留真实换行并展示总行数与目标 Shell。

## v0.1.5 交互与更新可靠性补强

- **自绘浮层菜单（`src/menu.ts` + `src/PopupMenu.tsx`）**：标题栏 Shell 下拉（`+ ▾` 统一按钮组）、标签页右键、终端面板右键共用一份 `PopupMenuState`（`profile` / `tab` / `terminal` 三种来源）与 `PopupMenuHost` 渲染器；浮层挂载在 `MainShell` 顶层，按窗口宽高 clamp 位置，带 `role="menu"` / `role="menuitem"`、遮罩点击与右键关闭、↑↓ 循环选择、Enter 执行、Esc 关闭；终端菜单的复制项依据 `Term.hasSelection` 禁用，危险项（关闭标签页/关闭面板）使用危险色。窗口尺寸变化时自动收起浮层。
- **标题栏窗口按钮**：`TitleBar` 中最小化/最大化（还原）/关闭为自绘矢量图形按钮（`Keyboard` 可聚焦、`focusVisible` 焦点环、关闭按钮悬停危险色并自动对比色前景）；`onModeChange` 与窗口状态同步最大化/还原图标。窗口关闭流程统一走 `store.requestWindowClose()`：无前台子进程时先释放会话再请求 `w.close()`；存在 `running && hasChild` 的会话时弹出窗口级关闭确认框，确认后走 `acceptCloseConfirm()` → `closeWindowCleanly()`，Esc 取消；测试通过 `installTestWindowCloseHook()` 拦截真实 `w.close()`。`nsh.json` 在 `capabilities` 中授予 `"application": true`（主窗口 `w.close()` 是 application 级桌面命令，缺省会被访问检查拒绝并留下隐藏窗口）并显式设置 `"application": { "quitMode": "lastWindowClosed" }`：NSH 的 JS 应用核心默认 `quitMode` 为 `explicit`，无窗口后事件循环不自行退出；改为 `lastWindowClosed` 后，主窗口关闭（标题栏关闭键、系统 `WM_CLOSE`、错误兜底页关闭）先 `Term.closeAllSessions()` 再 `w.close()` 移除窗口根节点，由核心发出 `DesktopCommand::Quit`，进程随最后一个窗口退出。
- **终端内边距与坐标换算（`src/PaneView.tsx`）**：`term-input` 容器增加左 12 / 右 4 / 上 10 / 下 8 px 内边距，`fitGrid` 用扣除内边距和滚动条宽度后的可用区域计算 `cols`/`rows`，`posToCell`、`updateImePosition` 与 IME 预览位置同步偏移，保证选区、鼠标上报和候选框锚点与 Direct2D 文本一致。
- **更新 HTTPS 与镜像（`ext/nori-native/src/updater.rs`、`config.rs`、`engine.rs`、`src/AboutView.tsx`）**：`http_agent()` 显式构建 `ureq::native_tls::TlsConnector`（Windows 使用系统 SChannel），修复 `ureq 2.x` 的 `native-tls` feature 不自动挂载连接器导致的 “no TLS backend is configured”。新增 `AppConfig.update_mirror_url`（`updateMirrorUrl`），`parse_update_mirror` 支持 `https://` 前缀（自动补尾 `/`）、含 `{url}` 的模板（原 URL 百分号编码）与完整 `latest.json` 清单地址；保存时由 `validate_update_mirror_setting` 拒绝非法值并返回中文错误提示；清单候选顺序为 `[主源, 自定义镜像, 官网镜像]` 去重，资产候选为 `[清单内官方 URL, 镜像改写 URL]`，逐源校验 SHA-256/大小并清理失败临时文件；Ed25519 清单签名与资产哈希验证语义不变。关于页新增镜像输入、保存、清空/恢复官方源按钮与说明，保存后立即写入配置并在下次检查更新时生效。

## v0.1.6 图标体系、分屏拖拽、本机字体与交互反馈完善

- **专用矢量图标层（`src/Icon.tsx` + `assets/icons/lucide/`）**：78 个官方 Lucide SVG 以静态 import 进入打包资源，`<Icon>` 通过 `<Image>` 绘制并以 `style.tintColor` 随主题着色（`pointerEvents: "none"` 写在 `style` 内，不产生文本节点，无障碍名称由宿主 `<Button accessibilityLabel>` 承担）。`profileVisual` / `commandIcon` 集中映射 Shell 与命令图标；Shell 下拉、标签右键、终端右键菜单统一使用 26px 图标列，不再用首字块；标题栏窗口三键（`minus` / `square` / `copy` / `x`）、标签页、面板头、搜索栏、确认条与 Toast 图标全部统一。
- **分屏原生手柄拖拽（`src/SplitTreeView.tsx`）**：不再在 `renderHandle` 中放百分比尺寸子 `View`（交叉轴无尺寸约束会塌缩为 0×0），改由 `ResizablePanelGroup` 原生手柄 `band` 承接交互（`handleAccessibilityLabel="拖动调整分屏 <id>"`、`handleClass` 轨道高亮、`handleThumbClass` 3px 指示条）。拖拽比例经 `0.15–0.85` 夹紧写入二叉分屏树并 `fitGrid` 更新 ConPTY/网格尺寸，`minSize={56}` 防止面板过小；双击分隔条恢复初始比例，全程不重建会话。
- **DirectWrite 字体枚举与 `FontPicker`**：`sys.rs` 用 DirectWrite 系统字体集合导出 `{ family, monospace }[]`（过滤 `@` 竖排与符号/图标字体，结合 `IDWriteFont1::IsMonospacedFont` 与等宽字体名判等宽，去重排序），导出 `Term.installedFontsJson()`。`FontPicker` 默认「等宽」视图便于终端字体挑选，输入搜索词时跨全部已安装字体匹配，点选后 `buildFontStack` 自动拼接 `Consolas, Cascadia Mono, Microsoft YaHei, monospace` 回退链并即时持久化。
- **Tooltip 与 Toast 命中规则**：`ui.tsx` `tip()` 返回 `nsh/base` `<Tooltip>` 元素给 `tooltip` 属性；`ToastBanner` 在 `style` 上设置 `pointerEvents: "none"`，保留 `role="status"` 朗读但永不拦截鼠标点击。
- **官网布局一致性**：下载卡底栏 `margin-top: auto` 压底对齐，链接行短标签单行不换行（完整文件名放 `title`）；下载卡在 >1024px 保持 3 列、≤1024px 直接 1 列（既避免 901–1024px 出现 2+1 落单，也避免窄卡链接挤压溢出）；新增 `12-font-picker.png` 截图页签，官网同步 7 张 Direct2D 截图与 `og-image.png`。

## v0.1.7 浮层菜单悬停反馈、方向键分发与官网首屏 Hero

- **浮层菜单高亮（`src/PopupMenu.tsx`）**：行项高亮背景统一由 `highlightBg()` 派生（普通项强调色 11% alpha、危险项危险色 13% alpha），同时写入 `hoverStyle.backgroundColor` 与内联 `style.backgroundColor`，二者都由 `hovered()` 响应式驱动。NSH 的 `hoverStyle` 在悬停时覆盖内联样式，因此必须随响应式更新保持同源；修复后鼠标移入立即高亮并熄灭旧行，键盘 ↑↓ 导航与指针悬停始终共享唯一高亮项。
- **按键分发（`src/PaneView.tsx`）**：`SPECIAL_KEYS` 同时接受 DOM 拼写 `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` 与旧短别名 `up`/`down`/`left`/`right`，经 `Term.encodeKey` 交给 Rust `keys.rs::encode_key` 输出 `ESC[A–D` 及带 Shift/Ctrl/Alt 修饰的 CSI `1;<mod>` 序列。`ext/nori-native/src/keys.rs` 无需改动。
- **官网首页首屏（`website/.vitepress/theme/LandingPage.vue`、`custom.css`）**：`index.md`/`en/index.md` 不再声明 VitePress 默认 `hero`/`features`，首页唯一首屏由 `.nori-hero` 自绘：左侧徽标、双行渐变标题、价值说明、三个 46px 等高按钮（安装版 / 便携 zip / 文档，内联 SVG 图标）、四条事实清单；右侧真实 `01-hero-dark.png` 实机截图（圆角边框与柔光阴影）及图注。`.VPHome > .vp-doc.container` 改为全宽零内边距，各区块自行限制 1152px 最大宽度并居中，消除 `100vw` 负边距在真实滚动条下的 8px 横向溢出。断点为 `≥1240px` 两栏、`≤1239px` 单列居中、`≤640px` 移动端纵向满宽按钮；`prefers-reduced-motion` 关闭位移动画。
- **测试与截图**：`App.test.tsx` 新增菜单悬停高亮（含键盘导航单一高亮）与方向键/修饰键 raw stdin 十六进制转义序列两个回归用例（共 15 项）；`NativeShot.test.tsx` 重新生成 12 张 `0.1.7` 截图为官网 7 张截图与 `og-image.png` 来源；版本号同步至 `0.1.7`。

## v0.1.8 选区拖拽状态机、MSIX 进程内更新与物理配置路径

- **终端拖拽选区（`src/PaneView.tsx`）**：真实宿主同时派发 mouse 类型 touch 事件与 `onMouseMove`，且拖拽超过 press slop 会先触发 `onPressUp`。新增 `dragMoved`/`touchDragging`/`pageOrigin`/`touchToLocal()`/`finishSelection()`：`onPressUp` 只收尾无位移点击，真实释放由 `onMouseUp`/`onTouchEnd`/`onTouchCancel` 收尾，`onMouseMove` 在松开后指针回到视图时兜底收尾；`handleTouchMove` 仅在 `pointerType === "mouse"` 且非 mouse reporting 时扩展选区。`testBridge.ts` 新增 `selection`/`clearSelection` 测试动作，`App.test.tsx` 新增跨行拖拽选区回归（共 16 项）。
- **MSIX 自更新（`ext/nori-native/src/updater.rs`）**：删除隐藏 PowerShell `Add-AppxPackage` 子进程方案；`apply_msix_package_update()` 在当前进程内调用 `PackageManager::AddPackageByUriAsync` + `AddPackageOptions`（`ForceTargetAppShutdown`/`ForceAppShutdown`），更新前 `RegisterApplicationRestart(null, 0)` 注册重启，同步 `join()` 检查 `DeploymentResult` 并回写 `error` 状态；`path_to_file_uri()` 负责本地/UNC 路径到合法 `file:///` URI 的百分号编码。`run_download_and_apply` 的 MSIX 分支置 `applying`（progress 100）后部署、清理并退出。
- **MSIX 物理路径（`ext/nori-native/src/sys.rs`、`paths.rs`）**：`package_family_name()` 读取 `GetCurrentPackageFamilyName`；`AppPaths::resolve_with_msix()` 在非便携且有包身份时把配置/会话、日志与缓存解析到 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\{Roaming,Local}\Nori`，使设置页显示真实路径、外部记事本可打开，并与 Windows 虚拟化原本落盘位置一致；未打包环境与便携版解析保持不变。Rust 单测共 64 项通过（1 项既有 ignored）。
- **关于页文案**：`applying` 改为「正在安装更新，应用将自动重启…」，`error` 前缀改为「更新失败：」；`NativeShot.test.tsx` 重新生成 12 张 `0.1.8` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`。
## v0.1.11 MSIX 自更新 URI 的 Windows verbatim 路径修复

- **根因（`ext/nori-native/src/updater.rs`）**：`apply_msix_package_update()` 用 `fs::canonicalize()` 解析更新包绝对路径；Windows 上 Rust 标准库返回带 `\\?\` 前缀的 verbatim 扩展长度路径（MSIX 缓存目录本身也位于 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\...` 的深层路径）。旧 `path_to_file_uri()` 仅做 `\`→`/` 替换后按 `//host/tail` 解析，把 `?` 当成主机名并编码为 `%3F`，生成 `file://%3F/C:/...`，Windows `Uri::CreateUri` 以 `0x80070057` 拒绝。
- **修复**：`path_to_file_uri()` 在编码前剥离 verbatim 前缀：`\\?\C:\...`（及任意大小写盘符/斜杠）转换为 `file:///C:/...`，`\\?\UNC\server\share\...`（UNC 段大小写不敏感）转换为 `file://server/share/...`；其余路径继续按原有规则对空格、`#`、非 ASCII 字节做百分号编码。`apply_msix_package_update()` 的日志与错误提示继续记录该 URI 与原始 HRESULT。
- **测试**：`msix_file_uri_encodes_local_paths` 增加 `\\?\` 盘符、`\\?\UNC\`、小写盘符与空格/`#` 组合断言；新增 `canonicalized_windows_path_produces_valid_file_uri` 在 Windows 上对临时 `.msix` 文件真实调用 `fs::canonicalize()` 后校验 URI 以 `file:///` 开头且不含 `%3F`。Rust 单测合计 67 项通过（1 项既有 ignored）；自更新 E2E 以 `0.1.9 → 0.1.11` 回归。
- **升级路径**：由于缺陷位于 `0.1.9` 更新器内部，MSIX 0.1.9 需手动安装一次 0.1.11 才能恢复应用内自更新；安装版与便携版不受影响。
- **关闭主窗口退出进程（`nsh.json`、`src/store.ts`）**：NSH 的 JS 应用核心默认 `quitMode` 为 `explicit`（见 `nsh-core` `core/config.rs`），且主窗口的 `WindowRef.close()` 属于 application 级桌面命令，未在 `capabilities` 中声明 `"application": true` 时会被访问检查拒绝（应用日志记录 `the application (...) is not granted`），导致标题栏关闭键/`WM_CLOSE` 走 `requestWindowClose()` → `w.close()` 时只隐藏窗口、`<Window>` 根节点并未移除，无窗口后核心事件循环继续存活，进程残留并随多次开关累积。`nsh.json` 现显式声明 `"capabilities": { "application": true, ... }` 与 `"application": { "quitMode": "lastWindowClosed" }`：关闭最后一个窗口时核心发出 `DesktopCommand::Quit`，先 `Term.closeAllSessions()` 再 `w.close()`；窗口根节点移除后进程随最后一个窗口退出。`verify-local-packages.ps1` 的 `portable-close-main-window-exits-process` 检查会用解压后的便携版启动、等待主窗口稳定后发送 `WM_CLOSE` 并验证 5 秒内进程退出。

## v0.1.9 窗口背景材质与 NSH backdrop 接入

- **能力探测（`ext/nori-native/src/sys.rs`、`engine.rs`）**：`windows_build_number()` 读取 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion` 的 `CurrentBuildNumber`，`window_backdrop_supported()` 以 22621 为阈值（对齐 NSH `nsh-platform-windows` 中 Mica/Mica Alt 系统材质的最小 Windows 11 版本）；`load_config_state_json()` 输出 `backdropSupported`，设置页据此禁用旧系统上的材质选项并显示回退说明。
- **配置与状态（`src/config.rs`、`src/store.ts`、`src/types.ts`）**：`AppConfig.windowBackdrop`（`solid` 默认 / `mica` / `mica-alt`）由 Rust `sanitize()` 归一化；`windowOpacity` 仅作为旧 `config.json` 兼容字段保留，不再控制窗口。`store.ts` 派生 `windowBackdropChoice` 与 `backdropSupported`，并通过 `syncWindowBackdrop()` 两阶段同步原生 `windowBackdropAttr`（`mica → "window"`、`mica-alt → "sidebar"`、`solid → "none"`）与 `materialActive` 表面状态：进入材质时先挂载原生 backdrop、待宿主绘制后再让表面透明；切回实色时先重绘不透明表面、随后再移除 backdrop，避免 NSH 合成窗口在 backdrop 拆装瞬间闪出黑帧/底色。
- **窗口与材质着色（`App.tsx`、`src/ui.tsx`、`src/PaneView.tsx`、`src/SettingsView.tsx`、`src/AboutView.tsx`、`ext/nori-native/src/surface.rs`）**：`<Window backdrop={windowBackdropAttr()}>` 交给 NSH 原生 DWM 系统背景材质（Windows 11 build 22621+）。仅 `materialActive()` 为真时窗口根容器、设置/关于页根背景、工作区、终端输入宿主与原生终端画布转为透明（`TerminalSurface` 新增 `transparentBackground` 属性，材质激活时跳过默认背景的实色填充，让系统材质透出到终端正文），`materialColor(hex, alpha)` 为标题栏/状态栏（0.78）、窗格标题（0.72–0.78）、活动/悬停标签（0.58/0.55）追加 alpha；设置卡片、弹窗、菜单与命令面板保持实色，保证表单与浮层对比度不依赖壁纸。实色模式下所有颜色输出与旧版一致。
- **设置页**：外观与字体页在配色主题后新增「窗口背景材质」三卡单选（实色 / Mica / Mica Alt，含迷你材质预览、选中勾选、禁用态与说明）；系统页删除旧的固定 100% 静态卡片。
- **测试与截图**：Rust 66 项（新增配置归一化/旧字段兼容与系统阈值 2 项），`App.test.tsx` 17 项（新增背景材质设置持久化与 UI 回归）；`NativeShot.test.tsx` 重新生成 12 张 `0.1.9` 真实 Direct2D 截图并同步官网 7 张截图与 `og-image.png`。

## v0.2.0 终端兼容性与输入质量

- **语义提示符与超链接（`grid.rs`、`engine.rs`、`Term` 桥）**：回滚/主屏行记录 OSC 133 `PromptMark`（A/B/C/D、退出码、`aid`），备用屏隔离，裁剪与 reflow 保留标记；`Term.promptsJson` / `Term.jumpPrompt` 驱动命令面板与 `Ctrl+Shift+Up` / `Ctrl+Shift+Down` 跳转，状态栏展示最近退出码。OSC 8 链接按 URL 去重，快照按行合并可见区间（`RenderFrame.links`），悬停自绘完整 URL，`Ctrl+单击` 经确认框后调用 `Term.openExternalUrl`；`links.rs` 仅允许 `http`/`https`/`mailto`，拒绝控制字符、`file:`、`javascript:`、`ms-*:`、`data:`、UNC/盘符路径与畸形地址。
- **焦点与同步输出（`keys.rs`、`engine.rs`、`Term.setSessionFocus`）**：DEC 1004 按有效焦点变化发送 `ESC[I`/`ESC[O`；DEC 2026 同步输出批次内合并帧刷新，`CSI ? 2026 l` 或 150ms 超时强制最终重绘并清理状态。
- **渲染与编码（`boxdraw.rs`、`surface.rs`、`encoding.rs`）**：U+2500–U+259F 由纯 Rust `boxdraw.rs` 转换为单元格内几何图元，`surface.rs` 跳过字体文字直接矢量绘制；Auto 编码在 512 字节滑窗上对 UTF-8/GBK 评分并带滞回，跨块保留不完整前缀，非法字节替换为 U+FFFD。
- **窗口控件与全屏（`src/TitleBar.tsx`、`src/App.tsx`、`nsh.json`）**：窗口按钮改用 NSH `desktop={{ windowControl }}` 平台控件，最大化按钮悬停可触发 Windows 11 Snap Layouts；全屏隐藏标题栏与状态栏，`Esc` 或右上角“退出全屏”按钮退出（该模式约定占用终端 `Esc`）。
- **剪贴板策略**：`AppConfig.clipboardWrite`（`allow` 默认 / `deny`）经配置归一化，拒绝时引擎忽略 OSC 52 写入，设置页“允许 OSC 52 写入剪贴板”开关持久化。

## 验证与测试策略

- **纯 Rust 单测**（`ext/nori-native` 下 `cargo test`）：VT 序列、24-bit/256 色 SGR、CJK 宽度与组合字符、滚动区域、副屏、reflow、GBK/UTF-8 分块解码、键鼠编码、分屏树不变量、配置损坏恢复、窗口背景材质归一化与旧字段兼容、便携/MSIX 物理路径、调色板 WCAG AA 对比度、Ed25519 + SHA256 正反校验、分渠道更新计划、MSIX `file:///` URI 编码（含 Windows `\\?\` verbatim 路径与 `\\?\UNC\` 回归）、OSC 133 提示符标记与裁剪/reflow、OSC 8 链接与协议校验、DEC 1004/2026、`boxdraw.rs` 几何图元、Auto 编码滑窗评分、OSC 52 策略与粘贴预览格式化。
- **NSH 无头测试**（`nsh test App.test.tsx --headless`）：覆盖真实 PTY/管道会话、横纵双方向分屏拖拽与 PTY 网格同步、VT、IME 桥、粘贴保护、关闭确认、菜单与镜像持久化、命令面板、吞吐、窄窗口/关于页布局、Lucide 图标/无首字菜单/FontPicker 持久化、窗口背景材质设置持久化、终端跨行拖拽选区、字号缩放/网格重排、状态栏快捷菜单与 PowerShell 提示符集成，共 **20 个**端到端用例。
- **离屏真实原生截图**（`nsh test NativeShot.test.tsx --target windows --headless`）：应用运行在真实 Win32 宿主、真实 `nori-native` 与 Direct2D 合成上（窗口保持离屏不抢焦点）；`app.screenshot("docs/screenshots/...")` 生成 **14 张**真实截图（含 `13-status-quick-menu.png`、`14-shell-integration.png`），其中 **14 张**同步到官网并复用 `01-hero-dark.png` 作为 `og-image.png`。
- **打包与自更新 E2E 脚本**（`scripts/`）：
  - `verify-local-packages.ps1`：校验绿色包 `portable.flag`/`data\` 隔离与 `%APPDATA%` 零写入、Inno 静默安装/卸载与 HKCU 注册表清理、MSIX 解包身份 `io.github.tiramission.nori`。
  - `test-update-e2e.ps1`：在 `127.0.0.1` 临时 HTTP 服务器上跑 5 个自更新场景（正常升级保留 `data/`、篡改 zip、伪造签名、替换失败回滚、主源失败回退镜像）。

## v0.4.4 MSIX Windows 11 新式文件夹右键菜单

- **独立 COM 扩展（`ext/nori-context-menu/`）**：新增 Rust `cdylib` crate，输出 `nori_context_menu.dll`（打包为 `NoriContextMenu.dll`），实现 `IExplorerCommand` + `IObjectWithSite`（CLSID `7B3E2A6C-5D4F-4C8A-9E21-B6A0D83F4C71`，STA），导出 `DllGetClassObject` / `DllCanUnloadNow`。`GetTitle` 返回「在此处打开 Nori」；`GetState` 仅对多选返回 `ECS_HIDDEN`；`Invoke` 解析目标目录后以 `ShellExecuteExW` 启动同目录 `Nori.exe --cwd "<quoted>"`（参数按 `CommandLineToArgvW` 规则转义）。
- **目录解析**：`Directory` 项从 `IShellItemArray` 的唯一 `IShellItem` 读取 `SIGDN_FILESYSPATH` 并校验 `SFGAO_FOLDER|SFGAO_FILESYSTEM`；`Directory\Background` 或空/不可用项数组回退到 site → `IServiceProvider::QueryService(IID_IFolderView)` → `IFolderView::GetFolder()`；模块目录用 `GetModuleHandleExW(FROM_ADDRESS)` 获取，避免 surrogate 中拿不到自身路径。
- **PE 内嵌 MSIX 身份**：DLL 资源（`nori-context-menu.rc`，资源 ID 1 / RT_MANIFEST）内嵌 `nori-context-menu.manifest` 中的 `<msix publisher="CN=Nori" packageName="io.github.tiramission.nori" applicationId="App">`；`build.rs` 在 Windows 下调用 SDK `rc.exe` 编译并以 `cargo:rustc-link-arg` 链接，Explorer 只有检测到该身份资源才会加载包内 COM 类。
- **MSIX 打包注入（`scripts/build-windows.ps1`）**：先 `nsh package --format msix` 生成未签名包，再 `makeappx unpack`，复制 DLL 并向 `AppxManifest.xml` 注入 `com:Extension windows.comServer`（`SurrogateServer`/`com:Class`，STA）与 `desktop4:Extension windows.fileExplorerContextMenus`（`desktop5:ItemType` 的 `Directory` 与 `Directory\Background` 各一条 Verb），删除 `AppxBlockMap.xml` 后 `makeappx pack`，最后按 `-PfxPath` 用 `signtool` 签名。构建前校验内嵌身份清单与 `nsh.json` 一致；`verify-local-packages.ps1` 校验 DLL、扩展节点与 `mt.exe` 提取的内嵌身份。
- **MSIX 下关闭 HKCU 通道（`src/store.ts`、`src/SettingsView.tsx`、`ext/nori-native/src/sys.rs`）**：MSIX 运行时的设置页「Windows 集成」卡片显示为应用清单提供（开关固定选中并禁用），命令面板不再列出 HKCU 右键菜单项，`toggleExplorerMenu()` 与原生 `set_explorer_menu()` 均拒绝写入注册表。
- **验证**：`ext/nori-context-menu` `cargo fmt --check` / `cargo clippy --all-targets -- -D warnings` / `cargo test`（4 项通过）；`nsh check`、`nsh build`、`App.test.tsx`（20 passed）通过；本地 `build-windows.ps1`（含 Inno 编译）生成三种安装包并签名 92 文件 MSIX；`verify-local-packages.ps1` 9/9 通过（含 MSIX 扩展、CLSID、DLL 内嵌身份清单；便携版 WM_CLOSE 检查按托盘语义隐藏主窗口并保持进程存活）。决策见 ADR-049。

## v0.4.3 PowerShell shell 集成修复

- **提示符与输入（`ext/nori-native/src/shell_integration.rs`）**：`POWERSHELL_SCRIPT` 的 `prompt` 返回含可选 `133;D;exit=<退出码>`（仅提交过命令后的下一次提示符）、`133;A`、原 prompt 文本与 `133;B` 的完整字符串交 PSReadLine 渲染，不再直接写 `[Console]::Out` 并返回空串；`__NoriLineIsComplete` 用 `Parser.ParseInput` 的 `IncompleteInput` 判断非空且完整，`__NoriOnEnter` 仅在完整输入提交时发 `133;C` 并记录 `$LASTEXITCODE` / `$Error[0]` 快照；失败 cmdlet 按快照报 `1`、连续原生命令保留真实退出码，空 Enter/重绘不重复发 D；仅默认 `AcceptLine` Enter 绑定安装钩子，不覆盖自定义绑定。
- **加载与兼容**：启动命令改为 `try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本>') } catch { }`，无需修改默认 `Restricted` 执行策略即可加载；PSReadLine 缺失时优先从 `$PSHOME\Modules\PSReadLine` 或 Windows PowerShell 内置模块目录显式导入，避免 PowerShell 7 污染的 `PSModulePath`。`profileFilesTouched: false` 与不读写 `$PROFILE` / 注册表 `AutoRun` 的边界不变。
- **验证**：Rust 新增脚本断言与 PowerShell 5.1（`-ExecutionPolicy Restricted`）/ PowerShell 7 的提示符 A/B/D、退出码、多行完整性与自定义 Enter 保留回归；`cargo test` 108 passed / 1 ignored，`App.test.tsx` 20 passed、`NativeShot.test.tsx` 8 passed（`14-shell-integration.png` 更新并同步官网）。决策见 ADR-048。

## v0.4.2 侧栏入口、菜单高亮与截图重设计

- **标题栏与侧栏（`App.tsx`、`src/Sidebar.tsx`）**：主窗口宽度 ≥ 860px 时，`TitleBar` 左侧品牌区先渲染 `toolbar-sidebar`（`panel-left` 纯图标按钮，活动态 `sidebarVisible !== false`，`onPress` 调用 `toggleSidebar()`），再渲染 20px 品牌图标，位于标签条之前；右侧动作区不再重复放置侧栏按钮（`toolbar-split` 阈值仍为 ≥ 780）。侧栏移除顶部 26px 标题行与 `sidebar-close` 按钮，`paddingTop` 调整为 8，唯一开关为标题栏最左侧按钮；原 `Ctrl+Shift+B` 与 `sidebarVisible` 持久化不变。
- **标签页实时 cwd（`App.tsx`）**：`TabPill` 新增 `liveCwd()`，从 `collectLeaves(t.tree)[0]` 对应窗格元数据的 `cwd` 读取实时目录，回退 `t.cwd`；`label()` 与 `fullLabel()` 均改用该值，使后台标签 `cd` 后顶栏标签名与侧栏一致。
- **PopupMenu 无预选中（`src/menu.ts`、`src/PopupMenu.tsx`）**：共享 signal `popupMenuFocusIndex`（默认 `-1`）保存当前高亮行，`openPopupMenu()` 与 `closePopupMenu()` 均重置为 `-1`；`PopupMenuHost` 的 keybinding effect 只负责绑定 Esc/↑/↓/Enter，不再用定时器预选首个可用项。`moveFocus()` 在 `-1` 时向下一项落到首个可用项、向上落到最后一个可用项；悬停与键盘共用同一高亮索引，保持单行高亮。
- **截图 fixture 与验证（`NativeShot.test.tsx`、`tests/fixtures/`）**：重写 `shot-hero` / `shot-splits`（6 个 pane 场景）/ `shot-cjk` / `shot-logs` / `shot-narrow` / `nori-tui-demo`（文件浏览器 TUI），新增 `shot-paste` 干净 `git status` 背景，删除 `shot-setup-repo`；14 张 Direct2D 截图全部重新生成并同步官网与 `og-image.png`。`App.test.tsx` Lucide 回归断言 `toolbar-sidebar` 位于 `tab-strip` 左侧；弹出菜单回归断言打开无高亮、`↓` 高亮首个可用项、悬停与键盘保持单高亮。决策见 ADR-047。

## v0.4.1 标题栏纯图标与侧栏降噪

- **纯图标标题栏（`src/ui.tsx`、`App.tsx`）**：`ToolButton` 移除 `hideLabel` 与可见文字，固定 30×28（14px Lucide 图标、2px 间距、6px 圆角），`label` 仍作为 `accessibilityLabel` 与 tooltip；侧栏/分屏/命令/搜索/设置/关于全部改用图标按钮，活动态为柔和 `accentSoft` 底色。`TitleBar` 删除 20px 品牌图标旁的「Nori」文字与竖分隔线；新建标签组去掉圆角胶囊容器，改为 `new-tab-btn`（`+`，28×28，带 tooltip）与始终可见的 `new-tab-menu-btn`（`▾`，20×28，菜单打开时高亮）。
- **单行侧栏（`src/Sidebar.tsx`）**：宽度 `232px → 208px`；移除「工作区」「标签与分屏」标题与 `SectionTitle`。标签行由 46px 双行卡片改为 32px 单行（`--soft` 活动底色、无左侧强调条、按 Shell 显示 terminal / square-terminal / server 图标），分屏行改为 26px 缩进单行（状态圆点 + 短标签），SSH 主机行改为 30px 单行名称；短标签在非主目录取 cwd 叶名、主目录取 Profile 名、SSH 取主机名，完整标题/路径/目标通过 `paneTooltip` / tooltip 提供。仅单分组时不渲染分组标题；空态与 OpenSSH 缺失提示收短为无边框 ghost 操作与单行提示；全部既有 `testID` 保留。
- **验证与产物**：`App.test.tsx` 的 Lucide 回归断言 `new-tab-btn` / `new-tab-menu-btn` / `toolbar-*` 均无可见文字且侧栏不含「标签与分屏」标题；`NativeShot.test.tsx` 重新生成 14 张实机截图并同步官网 `website/public/screenshots/` 与 `og-image.png`；`README` 与 `website` 的 features / faq / roadmap 中英文同步更新（ADR-046）。

## v0.4.0 状态栏快捷设置、PowerShell 提示符集成与官网重设计

- **状态栏快捷菜单（`App.tsx`、`src/PopupMenu.tsx`、`src/menu.ts`、`src/store.ts`）**：状态栏右侧 `status-theme` / `status-font-size-label` / `status-material` / `status-more` 四个锚点通过 `ViewRef.measure()` 定位上弹菜单。`PopupMenu.tsx` 增加 `keepOpen` 模式与字号（`-` / `+` / 重置 14px）、主题（跟随系统 + 全部内置/自定义）、材质（实色 / Mica / Mica Alt，仅 `backdropSupported()` 可用；终端遮罩 0/25/50/75/100%）与更多（跳转设置页）四类条目；`keepOpen` 菜单使用 getter 实时读取标题与禁用态，并在焦点覆盖层绑定方向键，`App.tsx` 的 Escape 处理优先关闭活动菜单。
- **PowerShell 提示符集成（`ext/nori-native/src/shell_integration.rs`、`config.rs`、`engine.rs`、`pty.rs`、`paths.rs`、`term.rs`、`src/SettingsView.tsx`）**：`config.rs` 新增 `shell_integration: bool`（默认 false）。`POWERSHELL_SCRIPT` 为 Nori 自有脚本（`[char]27`/`[char]7` 兼容 PowerShell 5.1/7，输出 OSC 133 `A/B/C/D` 与退出码，不输出 OSC 7），写至 `<data_dir>/shell-integration/nori-powershell.ps1`（标准 `%APPDATA%\Nori\`，便携 `data\`）。脚本 `prompt` 返回完整的 OSC 字符串由 PSReadLine 渲染（不直接写 Console）；仅在默认 `AcceptLine` Enter 绑定上安装钩子，以 `Parser.ParseInput` 的 `IncompleteInput` 判断输入已完整后发 `133;C` 并记录 `$LASTEXITCODE` / `$Error[0]` 快照；下一次 `prompt` 仅在提交过命令时发 `133;D;exit=<退出码>`，用快照与是否新增 ErrorRecord 区分失败 cmdlet（`1`）与原生退出码，空 Enter 或提示符重绘不重复发 D。`prepare_profile` 仅在开关开启、Profile 为本地 PowerShell 且无自定义 `-Command/-c/-EncodedCommand/-File/-f` 参数时注入 `NORI_SHELL_INTEGRATION=1` 并追加 `-NoExit -Command "try { Invoke-Expression (Get-Content -Raw -LiteralPath '<脚本>') } catch { }"`（读取脚本内容执行，兼容默认 `Restricted` 执行策略且不修改执行策略；PSReadLine 优先从 `$PSHOME\Modules\PSReadLine` 或 Windows PowerShell 内置模块目录显式加载以避开被 PowerShell 7 污染的 `PSModulePath`）；已有自定义命令参数的 Profile 跳过并在 `info_json` 的 `profiles[]` 给出 reason。原始 `LiveSession.profile` 保留，不累积参数；`profileFilesTouched: false`，绝不读写 `$PROFILE`、`Microsoft.PowerShell_profile.ps1` 或注册表 `AutoRun`。`pty.rs` 管道回退 bootstrap 在环境变量开启时同样发送 OSC 133 并以 `$Error.Count` 增量与 `$LASTEXITCODE`/失败 cmdlet 计算退出码。设置页 Shell 配置页签顶部 `ShellIntegrationSection` 展示开关、状态、脚本路径与每个 Profile 的追加参数。
- **官网重设计（`website/.vitepress/theme/LandingPage.vue`、`custom.css`、`website/public/`）**：首页改为居中 Hero + 玻璃外框主截图、6 项截图展示（sticky 左侧分类 + 右侧大图/说明，支持方向键与 Home/End）、hairline 特性网格、下载 shelf、三列快捷键与底部开始使用区；双语、浅/深色、移动端与 `prefers-reduced-motion` 完整适配。截图采用即时加载并在切换页签时保留已验证的真实图。`NativeShot.test.tsx` 新增状态栏主题菜单与 Shell 集成设置卡两张实拍，并让 fixtures 通过 `Set-Location C:\dev\nori` 与 OSC 7 统一工作区元数据；14 张 `docs/screenshots/` 全部同步至 `website/public/screenshots/`，`og-image.png` 复用新 `01-hero-dark.png`。

## v0.3.1 字号缩放与网格重排修复

- **快捷键归一化（`App.tsx`）**：`normalizeKeymapStroke()` 将 `=`/`+`/`equal`/`plus` 统一映射为 NSH `keymap` 规范键名 `plus`，`-`/`minus` 映射 `minus`，`esc` 映射 `escape`，既兼容旧配置又让默认 `zoomIn` 真正注册生效。
- **字号变化后重排网格（`src/PaneView.tsx`）**：`cellSize()` 按当前配置字号与行高计算期望行高，仅当原生 `Term.cellMetricsJson()` 的行高与之匹配时才采用其实测单元格宽度，否则以 `fontSize * 0.6` 估算，避免画布尚未重绘时沿用旧行高；字号/行高/字体族/全屏变化 effect 在 0ms 与 80ms 各调用一次 `fitGrid()`（首次用精确行高立即重排，80ms 后在画布重绘得出新实测 cellWidth 再校正列数），并刷新分页原点与按需 IME 锚点；`fitGrid()` 行数上限由 200 提高到 500。`App.test.tsx` 新增回归用例覆盖 `Ctrl+=` 放大与 8px 网格铺底。

## v0.3.0 主题热加载、工作区侧栏、快照导出与 SSH Phase 1

- **动态主题注册表（`ext/nori-native/src/palette.rs`、`engine.rs`、`term.rs`）**：`bundled()` 提供 8 款只读内置主题，`reload()` 扫描 `runtime_themes_dir()/themes/*.json`（单对象或数组），校验 id 规则（小写字母数字 `-_`、≤64、不可覆盖内置或重复）、`#RRGGBB` 大写归一与 `appearance: light|dark`，坏文件隔离为 `ThemeDiagnostic`，低对比自定义主题警告；`ThemeState` 暴露 `dir/builtinIds/themes/diagnostics`，指纹由 `themes_fingerprint` 计算。TS `store.ts` 以响应式 `themeState` 取代旧静态缓存，1.8 秒 `pollThemesHotReload()` 轮询指纹；`reload_themes_json` 在当前主题失效时重置 `system` 并返回 `themeReset`。
- **工作区侧栏与侧栏状态（`src/Sidebar.tsx`、`App.tsx`、`config.rs`）**：主窗口终端视图且宽度 ≥ 860px 时渲染侧栏（v0.3.0 为 232px，v0.4.1 起为 208px 单行精简列表），`sidebarVisible`（默认 true）与 `toggleSidebar`（默认 `ctrl+shift+b`，总默认绑定 23 项）持久化；标签/窗格行复用 `selectTab`/`focusPane`，「远程主机」复用 `sshHosts()` 与 `newTab("ssh:<id>")`。设置/关于、窄窗口与 Quake 不渲染侧栏。
- **结构化回滚导出（`engine::export_buffer_info`、`src/store.ts`）**：内部 `build_export_buffer` 共享导出逻辑，`export_buffer_info` 返回 `{path, lines, bytes}`，`export_buffer` 保持旧路径契约；终端右键菜单新增「导出回滚快照」，toast 显示文件名/行数/字节数。`PopupMenuHost` 的键盘绑定 effect 不在同步阶段读取 tabs/config 相关条目，避免后台刷新重置高亮。
- **SSH Phase 1（`ext/nori-native/src/ssh.rs`、`config.rs`、`src/SettingsView.tsx`、`src/Overlays.tsx`）**：不内嵌 SSH 协议栈，`resolve_ssh_exe()` 定位系统 `ssh.exe`；`SshHost` 最多 64 条并经 `sanitize_hosts` 清洗/去重/端口钳制；`build_ssh_args` 支持 `sshConfigAlias` 或 `[-p port] [-i key] [user@]host`；`build_profile_with_exe` 生成 `Profile{id:"ssh:<id>", icon:"server"}` 交给 `create_session`；`parse_ssh_config` 导入静态 `Host` 块，`parse_ssh_target` 解析快速连接并拒绝危险参数，`ssh_public_key_text` 优先 `id_ed25519.pub`。TS `resolveLaunchProfile` 统一解析 SSH 标签/分屏并在缺失主机或 `ssh.exe` 时回退默认本地 Profile；会话恢复保留 SSH 语义，重启菜单显示「重新连接 SSH」。Nori 不保存密码、口令或私钥。
