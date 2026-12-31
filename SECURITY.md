# Nori 安全策略

> 中文为主版本；英文版见 [SECURITY.en.md](SECURITY.en.md)。

## 受支持版本

只有 [GitHub Releases](https://github.com/tiramission/nori/releases) 上发布的最新稳定版会获得安全修复。

| 版本 | 是否支持 |
| --- | --- |
| 0.1.x | 是 |

## 报告漏洞

请**不要**为安全漏洞提交公开的 GitHub Issue。

请通过本仓库的 [GitHub 私密漏洞报告](https://github.com/tiramission/nori/security/advisories/new)（Security → Advisories → Report a vulnerability）私下报告。

报告中请包含：

- 受影响的版本与包类型（Inno 安装版、便携 `.zip`、MSIX）。
- Windows 版本，以及当时生效的传输通道是 ConPTY（会话元数据 `transport`）还是管道回退。
- 清晰的复现步骤、概念验证字节/脚本（尤其是 VT 转义序列、OSC 序列或更新清单载荷），以及预期与实际影响。

我们力求在 72 小时内确认收到报告，并尽快发布修复或缓解措施。

## 范围与信任模型要点

- **终端转义序列与 OSC**：终端内容来自子进程，被视为不可信输入。OSC 52 剪贴板写入等能力保守处理。
- **粘贴保护**：多行粘贴内容默认被显式确认提示拦截，防止粘贴劫持攻击；确认条会标出目标 Shell，切换/关闭目标时取消待确认内容。
- **自更新信任**：更新清单与载荷必须通过内嵌在 Nori 中的公钥（`keys/release.pub`）的 Ed25519 签名校验以及 SHA256/大小校验。网络来源默认为 HTTPS GitHub Releases 与 HTTPS Pages 镜像；回环 HTTP 覆盖仅接受 `127.0.0.1`/`localhost` 用于测试。
- **零遥测**：Nori 不收集任何遥测。Nori 发起的唯一对外网络连接是更新检查/下载（启用或手动请求时）。
- **JS/TSX 沙箱最小权限**：TSX 没有网络能力。其唯一 `fs` 授权为 `${homeDir}/.nori-test-bridge`（读写），仅供 `nsh test` 期间的自动测试桥（`src/testBridge.ts`）使用。生产环境的 PTY、配置、注册表与更新器 I/O 全部在 Rust 扩展中执行。
- **发布签名**：`latest.json.sig` 为独立于清单字节的 Ed25519 分离签名，逐资产还带 SHA256 与签名；密钥绝不提交仓库或输出到日志。
