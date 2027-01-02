# 快捷键

Nori 默认内置 23 组快捷键，存放在 `config.json` 的 `keybindings` 字段中。所有快捷键都可以在 **设置 → 快捷键（Shortcuts）** 中可视化查看和修改，也可以直接编辑 JSON。保存后立即对所有会话生效。

## 默认快捷键一览

| 动作 ID | 默认按键 | 功能说明 |
| --- | --- | --- |
| `newTab` | `Ctrl+Shift+T` | 用默认 Profile 新建标签页 |
| `closePane` | `Ctrl+Shift+W` | 关闭当前焦点面板（若有活跃子进程会先确认） |
| `closeTab` | `Ctrl+Shift+F4` | 关闭当前标签页 |
| `splitRight` | `Ctrl+Shift+D` | 向右水平分屏 |
| `splitDown` | `Alt+Shift+D` | 向下垂直分屏 |
| `commandPalette` | `Ctrl+Shift+P` | 打开命令面板 |
| `search` | `Ctrl+F` | 打开回滚区搜索 |
| `copy` | `Ctrl+Shift+C` | 复制当前选中文本到剪贴板 |
| `paste` | `Ctrl+Shift+V` | 从剪贴板粘贴（带多行保护确认） |
| `nextTab` | `Ctrl+Tab` | 切换到下一个标签页 |
| `prevTab` | `Ctrl+Shift+Tab` | 切换到上一个标签页 |
| `focusLeft` | `Alt+Left` | 将焦点移到左侧分屏面板 |
| `focusRight` | `Alt+Right` | 将焦点移到右侧分屏面板 |
| `focusUp` | `Alt+Up` | 将焦点移到上方分屏面板 |
| `focusDown` | `Alt+Down` | 将焦点移到下方分屏面板 |
| `settings` | `Ctrl+Alt+S` | 打开设置中心 |
| `zoomIn` | `Ctrl+=` | 增大字体字号 |
| `zoomOut` | `Ctrl+-` | 减小字体字号 |
| `zoomReset` | `Ctrl+0` | 字号恢复默认（14） |
| `toggleFullscreen` | `Alt+Enter` | 切换窗口全屏（全屏时 `Esc` 或右上角按钮退出） |
| `previousPrompt` | `Ctrl+Shift+Up` | 跳转到上一个 OSC 133 提示符 |
| `nextPrompt` | `Ctrl+Shift+Down` | 跳转到下一个 OSC 133 提示符 |
| `toggleSidebar` | `Ctrl+Shift+B` | 切换工作区侧栏显示（主窗口终端视图，宽度 ≥ 860px） |

> 除快捷键外，也可以直接点击底部状态栏右侧的字号、主题、材质与「更多」按钮打开快捷菜单；状态栏的 PowerShell 提示符集成入口位于设置 → Shell 配置，默认关闭且绝不修改 `$PROFILE`（详见 [Shell 与提示符集成](./shell-integration.html)）。

## 终端内部的按键编码

当焦点在终端面板内时，除上面已绑定的产品快捷键外，按键由 Rust 层直接映射并按 VT/ANSI 规则发给 PTY：

- **普通字符与 IME 上屏文本：** 通过文本输入回调送入，按会话线路编码发送（ConPTY 恒为 UTF-8；管道回退按 Profile 编码 UTF-8 / GBK / auto）。
- **特殊键：** `Enter`（`CR`）、`Backspace`（`0x7F`）、`Tab`（`Tab` 字符）、`Shift+Tab`（`ESC[Z`）、`Esc`、`↑`/`↓`/`←`/`→`（普通模式 `ESC[A` 等；application cursor 模式下 `ESC O A` 等）、`Home`/`End`、`PageUp`/`PageDown`、`Insert`/`Delete`、`F1`–`F12`。
- **修饰键组合：** `Ctrl+A`..`Ctrl+Z` 映射为 `0x01`..`0x1A` 控制码；`Ctrl+Space` 为 `0x00`（NUL）；`Alt+<key>` 前置 `ESC`（`0x1B`）作为 Meta 键传给 Shell 行编辑器。
- **`Ctrl+C` 行为：**
  - 智能 `Ctrl+C` 开启且有选中文本时：`Ctrl+C` 复制选区并清空选区。
  - 无选中文本时：`Ctrl+C` 通过 `writeKey` 发送控制字符 `0x03`（`^C`）。在 `pipe-fallback` 通道下，Nori 还会同时直接终止前台子进程树，确保 `ping` 或长脚本立刻停止，且不会在下一行输入里残留 `0x03` 字节。在 ConPTY 通道下，控制台宿主会把 `0x03` 转成标准的 `CTRL_C_EVENT` 信号。

## 自定义快捷键

在 `config.json` 中的写法示例：

```json
{
  "keybindings": {
    "newTab": "ctrl+shift+t",
    "closePane": "ctrl+shift+w",
    "commandPalette": "ctrl+k",
    "focusLeft": "alt+h",
    "focusRight": "alt+l"
  }
}
```

修饰键名不区分大小写：`ctrl`、`alt`、`shift`、`meta`（Windows 上不建议把 `Win` 键用作 `meta`，系统保留组合键会优先拦截）。按键名使用标准小写名称：`a`–`z`、`0`–`9`、`f1`–`f12`、`tab`、`space`、`equal`、`minus` 等。

想恢复全部默认快捷键，点击 **设置 → 快捷键** 里的 **恢复默认配置** 按钮，或从 `config.json` 删除对应 `keybindings` 字段。

若两个动作绑定了相同按键，动作解析顺序中排在前面的动作优先执行。快捷键匹配不依赖美式键盘布局的输入法状态，在非英文键盘布局下同样可用。
