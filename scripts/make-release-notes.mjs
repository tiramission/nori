#!/usr/bin/env node
/**
 * 生成 GitHub Release Notes（中文优先，英文为折叠的次要摘要）。
 * 正文从 CHANGELOG.md 的对应版本节提取；英文摘要从 CHANGELOG.en.md 同名版本节提取。
 *
 * 用法：node scripts/make-release-notes.mjs --version=0.1.4 --tag=v0.1.4 --out=release-notes.md
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = {};
for (const a of process.argv.slice(2)) {
  const m = /^--([^=]+)=(.*)$/.exec(a);
  if (m) args[m[1]] = m[2];
}

const pkgVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, "nsh.json"), "utf8")).version;
const version = args.version || pkgVersion;
const tag = args.tag || `v${version}`;
const outPath = path.resolve(args.out || path.join(repoRoot, "dist", "release-notes.md"));

function readChangelogSection(file, ver) {
  const p = path.join(repoRoot, file);
  if (!fs.existsSync(p)) return "";
  const text = fs.readFileSync(p, "utf8");
  const re = new RegExp(`(^|\\n)##\\s+\\[?${ver.replace(/\./g, "\\.")}\\]?[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s+\\[|$)`);
  const m = re.exec(text);
  return m ? m[2].trim() : "";
}

const changelogZh = fs.readFileSync(path.join(repoRoot, "CHANGELOG.md"), "utf8");
const sectionZh = readChangelogSection("CHANGELOG.md", version) || `Nori ${version} 正式发布。`;
const sectionEn = readChangelogSection("CHANGELOG.en.md", version);

// 从更新日志的相邻版本推导 compare 链接。
const headingRe = /^##\s+\[?(\d+\.\d+\.\d+)\]?/gm;
const versions = [];
let hm;
while ((hm = headingRe.exec(changelogZh)) !== null) versions.push(hm[1]);
const prevVersion = versions[versions.indexOf(version) + 1] || "";
const changelogLink = prevVersion
  ? `https://github.com/tiramission/nori/compare/v${prevVersion}...${tag}`
  : `https://github.com/tiramission/nori/releases/tag/${tag}`;

const migrationNote =
  version === "0.1.1"
    ? `## 升级提示（MSIX 包标识）

从 \`0.1.1\` 起，Nori 的 App ID / MSIX 标识为 \`io.github.tiramission.nori\`（此前为 \`io.github.tiramission.mytermnsh\`）。若安装过 \`0.1.0\` MSIX，请先执行 \`Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage\`，再安装新版 MSIX；\`%APPDATA%\\Nori\` 配置会保留。便携 \`.zip\` 与 Inno \`setup.exe\` 的原地自更新可跨仓库自动重定向。

`
    : "";

const englishBlock = `<details>
<summary>English summary（英文次要版本，点击展开）</summary>

#### Nori ${version} — English summary

${sectionEn ? sectionEn.replace(/^### /gm, "#### ") : `Initial public release of Nori ${version}.`}

- Primary Chinese README: https://github.com/tiramission/nori/blob/main/README.md
- English README: https://github.com/tiramission/nori/blob/main/README.en.md
- English changelog: https://github.com/tiramission/nori/blob/main/CHANGELOG.en.md
- Website: https://tiramission.github.io/nori/ (中文) · https://tiramission.github.io/nori/en/ (English)

</details>`;

const text = `## Nori ${version}

Nori 是基于 **NSH 0.12.0（Win32 + Direct2D/DirectWrite）** 的原生 Windows 终端：TypeScript（TSX）工作台外壳 + 高性能 **Rust** 终端核心（VT 解析、屏幕网格、ConPTY / 管道回退、签名自更新），MIT 开源，零遥测。中文为首要呈现语言。

## 本次更新

${sectionZh}

---

## 下载与安装（Windows x64）

| 形态 | 文件名 | 适用场景 |
| --- | --- | --- |
| **安装版（推荐）** | \`Nori-${version}-setup.exe\` | 每用户 Inno Setup 安装版（中文优先向导，可选英文）。安装到 \`%LOCALAPPDATA%\\Programs\\Nori\`，**无需管理员权限**，创建开始菜单项、资源管理器「在此处打开 Nori」右键菜单，支持原地静默升级。 |
| **绿色便携版** | \`Nori-${version}-windows-x86_64.zip\` | 解压即运行 \`Nori.exe\`。内置 \`portable.flag\`：配置、日志与会话数据全部保存在同级 \`data\\\` 目录，不写 \`%APPDATA%\` 或注册表。 |
| **MSIX 应用包** | \`Nori-${version}-windows-x86_64.msix\` + \`Nori.cer\` | 需要包标识与系统包管理侧载的用户（自签名证书）。 |
| **更新元数据** | \`latest.json\`、\`latest.json.sig\`、\`SHA256SUMS.txt\` | Ed25519 分离签名清单、逐资产 SHA-256 校验和。 |

同时提供固定名别名 \`Nori-setup.exe\`、\`Nori-portable.zip\`、\`Nori.msix\`，方便稳定的直达下载链接。

${migrationNote}## 关于 SmartScreen 与代码签名（请阅读）

Nori 是独立开源项目，**未购买商业 EV/OV Authenticode 代码签名证书**。首次运行 \`setup.exe\` 或 \`Nori.exe\` 时，Windows SmartScreen 可能弹出蓝色「Windows 已保护你的电脑」。请先核对下方 SHA-256，再点击 **更多信息 → 仍要运行**。MSIX 包签名校验更严格，需要先信任随附的公开证书。

### 安装 MSIX 自签名证书

下载 \`Nori-${version}-windows-x86_64.msix\` 与**公开证书** \`Nori.cer\` 到同一目录，然后在 PowerShell 中**自行决定**执行（只写入当前用户的受信任人证书库，不关闭 Windows 安全机制；如需整机信任请由管理员导入 \`LocalMachine\\TrustedPeople\`）：

\`\`\`powershell
# 当前用户信任（无需管理员；部分 Windows 策略可能要求管理员）
Import-Certificate -FilePath .\\Nori.cer -CertStoreLocation Cert:\\CurrentUser\\TrustedPeople

# 可选：整机信任（需要管理员 PowerShell）
# Import-Certificate -FilePath .\\Nori.cer -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople

Add-AppxPackage -Path .\\Nori-${version}-windows-x86_64.msix
\`\`\`

之后如需撤销信任：\`Get-ChildItem Cert:\\CurrentUser\\TrustedPeople | Where-Object Subject -eq "CN=Nori" | Remove-Item\`。Nori 自身绝不修改证书库、注册表策略或系统 PATH。

## 自更新说明

- **便携版（zip）与安装版（setup.exe）**：启动时检查 \`latest.json\`（可在设置 → 系统关闭自动检查），并在改动任何文件前校验 **Ed25519 清单签名 + 逐资产 SHA-256 + 逐资产分离签名**。便携版更新完整保留 \`portable.flag\` 与整个 \`data\\\` 目录，先备份旧文件，失败自动回滚。
- **MSIX**：比较包版本后在进程内调用 Windows 部署 API（\`PackageManager.AddPackageByUriAsync\`，带 \`ForceTargetAppShutdown\` / \`ForceAppShutdown\`）安装已验签的本地 \`.msix\` 并自动重启，绝不直接覆盖沙盒内文件；失败会在关于页显示原因。

## 校验下载

\`\`\`powershell
Get-FileHash -Algorithm SHA256 .\\Nori-${version}-setup.exe
# 与本次 Release 附带的 SHA256SUMS.txt 对照。
# latest.json 的 Ed25519 分离签名（latest.json.sig）使用仓库内 keys/release.pub 校验。
\`\`\`

${englishBlock}

**完整变更对比（Full Changelog）**：${changelogLink}
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, text, "utf8");
console.log(`Wrote release notes: ${outPath} (${text.length} bytes)`);
