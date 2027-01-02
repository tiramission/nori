# 安装与卸载

Nori 每次正式发布都在 [GitHub Releases](https://github.com/tiramission/nori/releases) 提供三种 Windows x64 包，**全部不需要管理员权限即可安装和运行**。

## 1. Inno Setup 安装版（`Nori-setup.exe`）

带版本号文件名为 `Nori-<版本>-setup.exe`（例如 `Nori-0.2.0-setup.exe`），同时发布固定名别名 `Nori-setup.exe` 供稳定下载链接使用。

### 安装

```powershell
# 按用户交互式安装（不弹 UAC）
.\Nori-0.2.0-setup.exe

# 静默安装到指定目录
.\Nori-0.2.0-setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR="C:\Tools\Nori"
```

关键特性：

- **权限：** `PrivilegesRequired=lowest`——普通用户令牌运行，绝不请求提权。
- **安装向导语言：** 简体中文为主（仓库 `installer/ChineseSimplified.isl` 提供 Inno Setup 6.5+ 官方简体中文语言文件），中文 Windows 上自动显示中文向导；其他系统语言可在启动时选择 English。
- **默认安装目录：** `{localappdata}\Programs\Nori`（即 `%LOCALAPPDATA%\Programs\Nori`）。
- **开始菜单：** 默认创建 `Nori` 开始菜单项与卸载入口。
- **桌面快捷方式：** 作为可选任务提供，默认不勾选。
- **资源管理器右键菜单：** 在 `HKCU\Software\Classes\Directory\shell\Nori` 与 `HKCU\Software\Classes\Directory\Background\shell\Nori` 写入 **在此处打开 Nori**。写入的是每用户 `HKCU` 注册表，无需管理员，执行命令为 `"{app}\Nori.exe" --cwd "%V"`。
- **PATH：** Nori 不修改系统或用户 `PATH` 环境变量。

### 卸载

可在 **Windows 设置 → 应用 → 安装的应用 → Nori**、开始菜单卸载项卸载，或命令行执行：

```powershell
& "$env:LOCALAPPDATA\Programs\Nori\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
```

- 默认卸载**保留**用户数据目录 `%APPDATA%\Nori`（含 `config.json` 与 `session.json`）。交互式卸载会询问是否删除配置文件。
- 卸载一定会清理开始菜单快捷方式与两个资源管理器右键菜单注册表键。
- `%LOCALAPPDATA%\Nori\logs` 下的日志默认保留，可手动删除。

## 2. 绿色便携版 `.zip`（`Nori-portable.zip`）

带版本号文件名：`Nori-<版本>-windows-x86_64.zip`。固定名别名：`Nori-portable.zip`。

1. 下载并解压到任意有写入权限的文件夹（如 `D:\Apps\Nori` 或 U 盘）。**不要**解压到 `C:\Program Files`（写该目录需要管理员权限）。
2. 压缩包根目录内有 `Nori.exe` 和一个空的标记文件 `portable.flag`。
3. 运行 `Nori.exe`。程序启动时检测到同级 `portable.flag`，自动进入 **Portable Mode（便携模式）**。

### Portable Mode 的硬保证

当 `<exe目录>\portable.flag` 存在时：

- 配置、会话恢复状态、日志与缓存**全部只写入** `<exe目录>\data\`：
  - `<exe目录>\data\config.json`
  - `<exe目录>\data\session.json`
  - `<exe目录>\data\logs\`
  - `<exe目录>\data\cache\`
- 便携模式下 Nori **绝不向 `%APPDATA%\Nori` 或 `%LOCALAPPDATA%\Nori` 写任何文件**。
- 便携模式下资源管理器右键菜单开关不可用（Nori 承诺便携模式绝不改注册表）。
- 删除 `portable.flag` 即可让程序切回标准模式（若之前已有 `data\` 目录，记得先把 `data\config.json` 拷到 `%APPDATA%\Nori\config.json` 以保留设置）。

卸载便携版：关闭 Nori（确认任务管理器无残留 `Nori.exe` 进程），直接删除整个解压目录即可，系统里没有留下任何东西。

## 3. MSIX 包（`Nori.msix`）

带版本号文件名：`Nori-<版本>-windows-x86_64.msix`。别名：`Nori.msix` 和 `Nori.cer`（公开代码签名证书）。MSIX 包标识 `io.github.tiramission.nori`，发布者 `CN=Nori`，版本号遵循 4 段数字规范（如 `0.2.0.0`）。

- **Windows 11 新式文件夹右键菜单：** MSIX 包内置 `NoriContextMenu.dll` COM 扩展，通过应用清单声明 `windows.comServer` 与 `windows.fileExplorerContextMenus`（`Directory` 和 `Directory\Background`），在 Windows 11 资源管理器右键菜单（含“显示更多选项”）中显示 **在此处打开 Nori**，并以 `Nori.exe --cwd "<目录>"` 打开目标文件夹。该渠道不写入 `HKCU` 注册表，设置页与命令面板中的 HKCU 右键菜单开关在 MSIX 下固定禁用；Windows 10 不支持新式菜单，如需资源管理器右键菜单请使用 Inno 安装版。

### 证书信任与 SmartScreen 诚实说明

**Nori 是个人开源项目，没有购买商业 EV/OV 代码签名证书。** Windows 要求 MSIX 包的签名证书链受系统信任才能侧载安装；没有知名 CA 信誉积累时 exe 安装包也可能触发 SmartScreen 蓝色拦截页。以下是诚实、清晰的操作步骤：

- **MSIX 自签名证书信任（仅当前用户 `TrustedPeople` 存储）：**

  ```powershell
  # 把同一个 Release 里的 Nori.msix 和 Nori.cer 下载到 C:\Temp\nori
  # 1. 建议先核对证书指纹/主题与压缩包哈希
  Get-PfxCertificate C:\Temp\nori\Nori.cer
  Get-FileHash C:\Temp\nori\Nori.msix -Algorithm SHA256
  # （与 Release 页面上的 SHA256SUMS.txt 对比）

  # 2. 只导入 CurrentUser\TrustedPeople —— 千万不要导入 Root（受信任的根证书颁发机构）
  Import-Certificate -FilePath C:\Temp\nori\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople

  # 3. 为当前用户安装 MSIX 包
  Add-AppxPackage -Path C:\Temp\nori\Nori.msix
  ```

  导入 `Cert:\CurrentUser\TrustedPeople` 只会为你这一个 Windows 账户信任这一张特定叶子证书，不会添加根 CA，也不允许该证书冒充其他发布者。**永远不要**把 Nori.cer 导入 `Cert:\CurrentUser\Root` 或 `Cert:\LocalMachine\Root`。

  以后想撤销信任并卸载：

  ```powershell
  Get-ChildItem Cert:\CurrentUser\TrustedPeople | Where-Object Subject -eq 'CN=Nori' | Remove-Item
  Get-AppxPackage *nori* | Remove-AppxPackage
  ```

> **从 0.1.0 MSIX 升级**：`0.1.0` 包标识为 `io.github.tiramission.mytermnsh`，自 `0.1.1` 起统一为 `io.github.tiramission.nori`。请先执行 `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage` 移除旧包，再安装新版 `.msix`（`%APPDATA%\Nori` 配置不受影响）。

> **0.1.8 起的 MSIX 行为说明**：MSIX 版在设置页显示并在实际读写中使用物理路径 `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\Nori\config.json`（即 Windows 虚拟化原本的落盘位置），外部记事本可直接打开同一文件；自更新在进程内调用 Windows 部署 API 并自动重启，不再卡在「更新中」，失败会在关于页给出原因。

> **0.1.11 修复了 MSIX 0.1.9 自更新地址错误**：0.1.9 在自更新时把 Windows `\\?\` 扩展路径编码成非法的 `file://%3F/...`，导致下载与校验通过后仍报 `HRESULT 0x80070057`。该问题已在 0.1.11 修复；若当前安装的是 MSIX 0.1.9，请手动安装一次新版 `0.2.0`（`Nori-0.2.0-windows-x86_64.msix` 或 `Nori-setup.exe` / 绿色 zip），之后即可正常应用内自更新；安装版与便携版不受影响。

- **Inno 安装版 / exe 的 SmartScreen 提示：** 因为没有商业 EV/OV 签名证书带来的 SmartScreen 信誉，Windows 可能弹出蓝色“Windows 已保护你的电脑（Windows protected your PC）”页面。请先核对文件名与 SHA256（`Get-FileHash .\Nori-setup.exe -Algorithm SHA256` 对照 `SHA256SUMS.txt`），然后点击 **更多信息（More info）→ 仍要运行（Run anyway）**。Nori 绝不会要求你全局关闭 Defender 或 SmartScreen。

## 校验下载完整性

每个 Release 都附带 `SHA256SUMS.txt`、`latest.json` 与 Ed25519 分离签名 `latest.json.sig`。PowerShell 校验：

```powershell
Get-FileHash .\Nori-0.2.0-setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```
