# 自更新与隐私

## 自更新机制

Nori 实现的是**真正可用的应用内自更新**，而不是只放几个跳转链接。你可以在 **关于 → 检查更新**、**设置 → 更新** 或 **命令面板** 中手动触发检查。若 `autoCheckUpdates` 开启（默认开启），Nori 会在启动后于后台**静默检查一次**新版本，只在发现新版本时显示不打扰的横幅/角标——绝不会在启动时弹模态框抢焦点。

### 更新源与镜像回退

1. **主源（GitHub Releases）：**
   `https://github.com/tiramission/nori/releases/latest/download/latest.json`
2. **镜像源（GitHub Pages 静态镜像）：**
   `https://tiramission.github.io/nori/latest.json`

如果从主源拉取或解析清单失败（例如某些国内网络访问 `github.com` 不稳定，但 `*.github.io` 可访问），Nori 会自动回退到镜像 URL。分离签名文件 `latest.json.sig` 会从与清单同一个主机地址获取。HTTPS 请求由系统原生 TLS 后端（Windows SChannel）完成，不依赖额外证书包。

### 自定义 GitHub 镜像源

在 **关于 → 软件更新 → GitHub 镜像源** 中可填写自己的加速地址（保存到配置项 `updateMirrorUrl`，留空即仅使用官方源）。检查更新与下载安装包时按「官方源 → 自定义镜像 → 官网镜像」依次尝试，前一个源失败才尝试下一个；任何镜像下发的清单与资产仍须通过 Ed25519 签名与 SHA-256 校验，校验失败不会被采用。支持三种写法：

| 写法 | 示例 | 作用范围 |
| --- | --- | --- |
| 镜像前缀 | `https://ghproxy.net/` | 清单与 Release 资产都改写为 `<前缀><原始 GitHub URL>`（末尾自动补 `/`） |
| URL 模板 | `https://mirror.example/fetch?url={url}` | `{url}` 会被替换为百分号编码的原始 GitHub 地址 |
| 清单地址 | `https://mirror.example/nori/latest.json` | 仅作为清单候选源，资产仍从清单内的官方 URL 下载 |

地址必须以 `https://` 开头；填写非法地址会被设置页拒绝并提示原因。环境变量 `NORI_UPDATE_MIRROR_URL` 仍可用于本地测试（优先于配置项，按清单地址处理）。

### 密码学校验（绝不裸下载裸替换）

- **清单级 Ed25519 分离签名：** CI 在发布时用发布专用 Ed25519 私钥对 `latest.json` 的原始 UTF-8 字节签名，生成 Base64 签名发布为 `latest.json.sig`。客户端内嵌公开公钥（仓库 `keys/release.pub`），任何通过非可信镜像下发的被篡改 `latest.json` 都无法通过签名校验，会被直接拒绝。
- **资产级 SHA256 与签名：** `latest.json` 包含 `assets.portable`、`assets.inno` 和 `assets.msix` 三项，每项含 `{ url, sha256, size, signature? }`，顶层含从 `CHANGELOG.md` 提取的 `notes` 更新日志正文。
- 下载完成后，Nori 在显示“重启并更新”（或开始安装）之前先核对**文件大小**、**SHA256 哈希**和**签名**。安装包只要被改动一个字节，哈希或签名校验立即失败并**中止更新**，现有程序保持完好无损。

### 按安装渠道区分的更新策略

Nori 会根据当前进程的启动方式选择更新策略，绝不破坏对应渠道的包装载模型：

- **绿色便携 `.zip` 渠道（存在 `portable.flag`）：**
  1. 后台下载新版便携 zip（更新界面显示进度）。
  2. 校验 SHA256 和 Ed25519 签名。
  3. 点击 **重启并更新** 后解压到临时暂存目录，并释放/启动一个**隐藏窗口**的辅助更新进程（不弹黑框、不触发 UAC）。
  4. 辅助进程等待旧 `Nori.exe` 退出，把旧程序文件备份到临时回滚目录，再将新文件复制到安装目录——**跳过 `data\` 和 `portable.flag`**，所以你的配置、日志、缓存和会话状态 100% 保留。
  5. 启动新版 `Nori.exe`。若复制过程失败（例如文件被占用），辅助进程会**自动回滚**备份并重新启动你的旧版本。

- **Inno 安装版渠道（标准模式）：**
  1. 下载 `Nori-<版本>-setup.exe`，校验 SHA256 与签名。
  2. 确认后退出 Nori，以 `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART` 运行安装器原地升级当前目录。由于安装器本身是 `PrivilegesRequired=lowest`（默认装在 `%LOCALAPPDATA%\Programs\Nori`），整个升级过程**不需要 UAC**。

- **MSIX 渠道（运行时检测包身份）：**
  1. 下载新版 `.msix` 包，校验 SHA256 与签名，对比包版本号。
  2. 调起 Windows 包管理器安装该 `.msix`（侧载前提是你的 `TrustedPeople` 中已信任对应的 `Nori.cer`，见[安装指南](./installation.html)）。Nori **绝不会**对 MSIX 沙盒目录内的文件做裸 exe 覆盖替换。

### 本地测试环境的 URL 覆写

仅供本地端到端测试使用，Nori 支持环境变量 `NORI_UPDATE_MANIFEST_URL`、`NORI_UPDATE_MIRROR_URL`、`NORI_UPDATE_SIG_URL` 覆写更新地址。出于安全考虑，只接受 `https://` 地址或回环地址 `http://127.0.0.1` / `http://localhost`，拒绝任何指向远程主机的明文 HTTP 降级。

## 隐私承诺

Nori 的原则是：**不收集任何关于你的数据**。

- **零遥测：** 没有使用统计、功能计数、会话时长上报、键盘记录、命令追踪或设备指纹采集。
- **零崩溃自动上传：** 错误或异常只写在你本地的日志文件里。你可以手动到 **关于** 页点击 **复制诊断信息**，自行决定是否粘贴到 GitHub Issue。
- **正常使用时唯一的外部网络请求：** 在开启更新检查的情况下，Nori 向 `github.com`（仅失败时回退 `tiramission.github.io`）发起 HTTPS GET 请求获取 `latest.json`，并在你选择更新时从 `github.com` 下载 Release 资产。把 `autoCheckUpdates` 设为 `false` 后，除非你手动点“检查更新”，Nori 本身不会发起任何网络连接。
- **子 Shell 进程的网络行为：** 你在终端里运行的 `pwsh`、`cmd`、`wsl` 或脚本会按它们自身的策略访问网络——这是终端工具的本职工作，不是 Nori 遥测。
- **本地数据完全留在本地：** 配置、会话状态、导出的缓冲和结构化日志都是磁盘上的普通文本/JSON 文件，具体位置见[配置文件参考](./configuration.html)。便携模式把一切数据留在 `<exe目录>\data\` 内。
