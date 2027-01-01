import { Clipboard, Image, Scroll, Text, View, signal } from "nsh";
import type { JSX } from "nsh";
import { Input, TextView } from "nsh/base";
import { Term } from "nori-native";
import iconSvg from "../assets/icon.svg";
import {
  appVersion,
  closeAbout,
  config,
  savePatch,
  updateState,
  ui as uiSig,
  showToast,
  refreshUpdateState,
  applyUpdateNow,
  checkUpdatesManual,
  materialActive,
} from "./store";
import { Badge, Btn, monoFont, withAlpha } from "./ui";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

const U = () => uiSig();

function Card(props: { title: string; right?: JSX.Element; children?: JSX.Element }) {
  return (
    <View
      style={{
        backgroundColor: U().surface,
        borderWidth: 1,
        borderColor: U().border,
        borderRadius: 12,
        padding: 20,
        marginBottom: 18,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: U().text }}>{props.title}</Text>
        {props.right ?? null}
      </View>
      {props.children}
    </View>
  );
}

function updateStatusText(): string {
  const st = updateState();
  switch (st.status) {
    case "checking": return "正在检查更新…";
    case "up-to-date":
    case "upToDate":
    case "up_to_date": return `已是最新版本（v${st.currentVersion || appVersion}）`;
    case "available": return `发现新版本 v${st.latestVersion ?? ""}`;
    case "downloading": return `正在下载更新包… ${Math.round(st.progress || 0)}%`;
    case "verifying": return "正在验证签名与 SHA-256…";
    case "staging": return "正在校验并准备更新包…";
    case "ready":
    case "downloaded":
    case "ready-to-apply":
    case "readyToApply": return `v${st.latestVersion ?? ""} 已准备就绪，重启后完成更新`;
    case "applying": return "正在安装更新，应用将自动重启…";
    case "error": return `更新失败：${st.error || "未知错误"}`;
    case "idle": return "点击“检查更新”查询官方稳定版";
    default: return st.latestVersion ? `正在处理更新（v${st.latestVersion}）…` : "正在处理更新…";
  }
}

function updateStatusTone(): "neutral" | "accent" | "success" | "warning" | "danger" {
  const st = updateState().status;
  if (st === "error") return "danger";
  if (st === "available" || st === "downloading" || st === "verifying" || st === "staging" || st === "applying" || st === "checking") return "accent";
  if (st === "ready" || st === "downloaded" || st === "ready-to-apply" || st === "readyToApply" || st === "up-to-date" || st === "upToDate" || st === "up_to_date") return "success";
  return "neutral";
}

function updateStatusIcon(): IconName {
  const st = updateState().status;
  if (st === "error") return "triangle-alert";
  if (st === "checking") return "refresh-cw";
  if (st === "available") return "arrow-down-to-line";
  if (st === "downloading" || st === "verifying" || st === "staging" || st === "applying") return "download";
  if (st === "ready" || st === "downloaded" || st === "ready-to-apply" || st === "readyToApply" || st === "up-to-date" || st === "upToDate" || st === "up_to_date") return "circle-check";
  return "info";
}

function transportSummary(): { label: string; detail: string; kind: string } {
  try {
    const info = JSON.parse(Term.transportInfoJson()) as { channel?: string; fallbackReason?: string };
    const kind = info.channel || "";
    const label = kind === "conpty" ? "ConPTY 原生伪终端" : kind === "pipe-fallback" ? "管道后备（兼容模式）" : kind || "未知";
    return { label, detail: info.fallbackReason ? String(info.fallbackReason) : "", kind };
  } catch {
    return { label: Term.transportInfoJson(), detail: "", kind: "" };
  }
}

const LICENSES: [string, string][] = [
  ["NSH (Longbridge Native Shell) 0.12.0", "Apache-2.0 / MIT（NSH 运行库与原生组件框架）"],
  ["Rust 标准库与 rustc", "MIT OR Apache-2.0"],
  ["windows-rs 0.62", "MIT OR Apache-2.0（Win32 ConPTY / 注册表 / 系统接口绑定）"],
  ["serde / serde_json", "MIT OR Apache-2.0（配置与协议序列化）"],
  ["encoding_rs 0.8", "(Apache-2.0 OR MIT) AND BSD-3-Clause（UTF-8 / GBK 编码解码）"],
  ["unicode-width 0.2", "MIT OR Apache-2.0（CJK 宽字符宽度计算）"],
  ["base64 / sha2 / ed25519-dalek", "MIT OR Apache-2.0（SHA-256 哈希与 Ed25519 签名验签）"],
  ["zip 2.x / ureq 2.x", "MIT（便携包解压与 HTTPS 更新下载）"],
  ["log 0.4", "MIT OR Apache-2.0（结构化本地日志）"],
  ["Lucide Icons (lucide-static 1.98.0)", "ISC（界面矢量图标库，内置官方 SVG 图标资源）"],
];

export function AboutView() {
  const mirrorDraft = signal(config().updateMirrorUrl || "");
  const engineInfo = (() => {
    try {
      const raw = JSON.parse(Term.nativeEngineInfo());
      return typeof raw === "string" ? raw : JSON.stringify(raw);
    } catch {
      return Term.nativeEngineInfo();
    }
  })();
  const buildNum = (() => {
    try { return Term.buildNumber(); } catch { return 1; }
  })();
  const transport = transportSummary();
  const toneColor = (tone: ReturnType<typeof updateStatusTone>) => {
    switch (tone) {
      case "danger": return U().danger;
      case "accent": return U().accent;
      case "success": return U().success;
      case "warning": return U().warning;
      default: return U().textMuted;
    }
  };

  const canApplyUpdate = () =>
    ["ready", "downloaded", "ready-to-apply", "readyToApply", "available"].includes(updateState().status);

  return (
    <View testID="about-view" style={{ flex: 1, backgroundColor: materialActive() ? "transparent" : U().bg }}>
      <Scroll style={{ flex: 1, width: "100%" }}>
        <View style={{ width: "100%", alignItems: "center", paddingVertical: 28 }}>
        <View style={{ width: "100%", maxWidth: 952, paddingHorizontal: 26 }}>
          {/* Brand hero */}
          <View
            style={{
              backgroundColor: U().surface,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 14,
              padding: 24,
              marginBottom: 18,
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              overflow: "hidden",
              position: "relative",
            }}
          >
            <View
              style={{
                position: "absolute",
                top: -70,
                right: -40,
                width: 190,
                height: 190,
                borderRadius: 95,
                backgroundColor: withAlpha(U().accent, 0.07),
              }}
            />
            <Image src={iconSvg} style={{ width: 68, height: 68, marginRight: 20, flexShrink: 0 }} />
            <View style={{ flex: 1, minWidth: 220 }}>
              <Text style={{ fontSize: 30, fontWeight: "800", color: U().text, lineHeight: 34 }}>Nori</Text>
              <Text style={{ fontSize: 13, color: U().textSecondary, marginTop: 5 }}>
                基于 NSH Native 的 Windows 原生现代终端
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                <Text testID="about-version-text" style={{ fontSize: 12, fontWeight: "600", color: U().text }}>
                  {`版本 ${appVersion} · build ${buildNum}`}
                </Text>
                <Badge
                  label={Term.isMsix() ? "MSIX 包" : Term.isPortable() ? "绿色便携版" : "标准安装版"}
                  tone="accent"
                  style={{ marginLeft: 10 }}
                />
              </View>
              <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 6, numberOfLines: 1 }}>{engineInfo}</Text>
            </View>
            <Btn icon="arrow-left" label="返回终端" testId="about-back-btn" onPress={() => closeAbout()} />
          </View>

          {/* Update section */}
          <Card
            title="软件更新"
            right={<Badge label={updateStatusTone() === "danger" ? "需要处理" : updateStatusTone() === "success" ? "已就绪" : "稳定版通道"} tone={updateStatusTone() === "neutral" ? "neutral" : updateStatusTone()} />}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 8 }}>
              <Icon name={updateStatusIcon()} size={15} color={toneColor(updateStatusTone())} style={{ marginRight: 9 }} />
              <Text testID="update-status-text" style={{ fontSize: 13, fontWeight: "600", color: U().text, flex: 1 }}>
                {updateStatusText()}
              </Text>
            </View>
            <Text style={{ fontSize: 11, color: U().textMuted, marginBottom: 12, lineHeight: 18 }}>
              更新包通过 SHA-256 与内嵌 Ed25519 公钥双重校验；主源为 GitHub Releases，官网提供清单镜像加速。
            </Text>
            <View
              style={{
                backgroundColor: U().surfaceAlt,
                borderWidth: 1,
                borderColor: U().border,
                borderRadius: 8,
                padding: 11,
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: U().text }}>GitHub 镜像源（可选）</Text>
              <Text style={{ fontSize: 10.5, color: U().textMuted, marginTop: 3, marginBottom: 8, lineHeight: 16 }}>
                检查更新与下载安装包时按「官方源 → 自定义镜像 → 官网镜像」依次尝试；镜像内容仍须通过 Ed25519 签名与 SHA-256 校验。支持镜像前缀（如 https://ghproxy.net/）、含 {"{url}"} 的模板，或完整 latest.json 地址。
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Input
                  testID="update-mirror-input"
                  value={mirrorDraft()}
                  placeholder="https://ghproxy.net/"
                  onChange={(e) => mirrorDraft.set(e.value)}
                  style={{
                    flex: 1,
                    height: 30,
                    fontSize: 12,
                    fontFamily: monoFont,
                    color: U().text,
                    backgroundColor: U().bg,
                    borderWidth: 1,
                    borderColor: U().border,
                    borderRadius: 6,
                    paddingHorizontal: 9,
                  }}
                />
                <Btn
                  label="保存镜像"
                  icon="check"
                  testId="update-mirror-save"
                  small
                  onPress={() => {
                    const value = mirrorDraft().trim();
                    if (savePatch({ updateMirrorUrl: value })) {
                      showToast(value ? "更新镜像已保存，下次检查更新时生效" : "已清除自定义更新镜像", "success");
                    }
                  }}
                  style={{ marginLeft: 8 }}
                />
                {mirrorDraft() || config().updateMirrorUrl ? (
                  <Btn
                    label={config().updateMirrorUrl ? "恢复官方源" : "清空"}
                    testId="update-mirror-clear"
                    variant="ghost"
                    small
                    onPress={() => {
                      if (config().updateMirrorUrl) {
                        if (savePatch({ updateMirrorUrl: "" })) {
                          mirrorDraft.set("");
                          showToast("已恢复官方更新源", "success");
                        }
                      } else {
                        mirrorDraft.set("");
                      }
                    }}
                    style={{ marginLeft: 6 }}
                  />
                ) : null}
              </View>
            </View>
            {updateState().notes ? (
              <View
                style={{
                  backgroundColor: U().surfaceAlt,
                  borderWidth: 1,
                  borderColor: U().border,
                  borderRadius: 8,
                  padding: 11,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 11, color: U().textMuted, marginBottom: 5 }}>更新说明</Text>
                <Scroll style={{ maxHeight: 180 }}>
                  <TextView
                    testID="update-notes-markdown"
                    markdown={updateState().notes || ""}
                    selectable
                    options={{ math: false, html: false }}
                    style={{ width: "100%" }}
                    styles={{
                      root: { fontSize: 12, color: U().textSecondary, lineHeight: 19 },
                      paragraph: { marginTop: 4, marginBottom: 4 },
                      heading: { color: U().text, fontWeight: "700", marginTop: 8, marginBottom: 4 },
                      heading1: { fontSize: 15, lineHeight: 20 },
                      heading2: { fontSize: 14, lineHeight: 19 },
                      heading3: { fontSize: 13, lineHeight: 18 },
                      heading4: { fontSize: 12, lineHeight: 18 },
                      list: { marginTop: 3, marginBottom: 4 },
                      listItem: { marginTop: 1, marginBottom: 1 },
                      code: { fontFamily: monoFont, fontSize: 11, color: U().text },
                      codeBlock: { fontFamily: monoFont, fontSize: 11, color: U().text },
                      link: { color: U().accent },
                      strong: { color: U().text, fontWeight: "700" },
                    }}
                  />
                </Scroll>
              </View>
            ) : null}
            {(updateState().status === "downloading") ? (
              <View style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                  <Text style={{ fontSize: 10, color: U().textMuted }}>下载进度</Text>
                  <Text style={{ fontSize: 10, color: U().accent, fontWeight: "600" }}>
                    {`${Math.round(updateState().progress || 0)}%`}
                  </Text>
                </View>
                <View
                  style={{
                    height: 6,
                    backgroundColor: U().surfaceAlt,
                    borderRadius: 3,
                    overflow: "hidden",
                  }}
                >
                  <View style={{ width: `${Math.max(2, Math.min(100, updateState().progress || 0))}%`, height: 6, backgroundColor: U().accent }} />
                </View>
              </View>
            ) : null}
            {updateState().status === "error" ? (
              <View
                style={{
                  backgroundColor: withAlpha(U().danger, 0.1),
                  borderWidth: 1,
                  borderColor: withAlpha(U().danger, 0.32),
                  borderRadius: 8,
                  padding: 10,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 11, color: U().danger, lineHeight: 18 }}>
                  可稍后重试，或前往 GitHub Releases 手动下载安装包；已签名清单与校验和可在官网下载区核对。
                </Text>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              <Btn
                label="检查更新"
                icon="refresh-cw"
                testId="about-check-updates"
                variant={!canApplyUpdate() && updateState().status !== "downloading" ? "primary" : "secondary"}
                onPress={() => {
                  showToast("正在检查更新…");
                  checkUpdatesManual();
                }}
                style={{ marginRight: 8, marginBottom: 6 }}
              />
              {canApplyUpdate() ? (
                <Btn
                  label={
                    Term.isMsix()
                      ? "下载并安装 MSIX 更新"
                      : updateState().status === "available"
                        ? `下载并安装 v${updateState().latestVersion ?? "最新版"}`
                        : "重启并更新到最新版"
                  }
                  testId="about-apply-update"
                  icon="download"
                  variant="primary"
                  onPress={() => applyUpdateNow()}
                  style={{ marginRight: 8, marginBottom: 6 }}
                />
              ) : null}
              <Btn
                label="刷新更新状态"
                icon="rotate-cw"
                testId="about-refresh-update"
                onPress={() => refreshUpdateState()}
                style={{ marginBottom: 6 }}
              />
            </View>
          </Card>

          {/* Diagnostics */}
          <Card
            title="诊断与运行信息"
            right={
              <Badge
                label={transport.kind === "conpty" ? "原生 ConPTY" : transport.kind === "pipe-fallback" ? "兼容模式" : "运行信息"}
                tone={transport.kind === "conpty" ? "success" : transport.kind === "pipe-fallback" ? "warning" : "neutral"}
              />
            }
          >
            <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 }}>
              <Text style={{ fontSize: 11, color: U().textMuted }}>数据目录</Text>
              <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 3, fontFamily: monoFont, numberOfLines: 1 }}>
                {Term.dataDir()}
              </Text>
            </View>
            <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 }}>
              <Text style={{ fontSize: 11, color: U().textMuted }}>日志目录</Text>
              <Text style={{ fontSize: 12, color: U().textSecondary, marginTop: 3, fontFamily: monoFont, numberOfLines: 1 }}>
                {Term.logsDir()}
              </Text>
            </View>
            <View style={{ backgroundColor: U().surfaceAlt, borderWidth: 1, borderColor: U().border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 }}>
              <Text style={{ fontSize: 11, color: U().textMuted }}>终端传输通道</Text>
              <Text testID="about-transport-text" style={{ fontSize: 12, color: U().text, fontWeight: "600", marginTop: 3 }}>
                {`传输层：${transport.label}`}
              </Text>
              {transport.detail ? (
                <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 3, lineHeight: 16 }}>
                  {`回退说明：${transport.detail}`}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", marginTop: 14 }}>
              <Btn
                label="一键复制诊断信息"
                icon="copy"
                testId="about-copy-diag"
                onPress={() => {
                  Clipboard.writeText(Term.diagnosticsJson());
                  showToast("诊断信息已复制到剪贴板", "success");
                }}
              />
            </View>
            <View style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 11, color: U().textMuted, lineHeight: 18 }}>
                项目仓库：github.com/tiramission/nori
              </Text>
              <Text style={{ fontSize: 11, color: U().textMuted, lineHeight: 18 }}>
                官方网站：tiramission.github.io/nori/
              </Text>
            </View>
          </Card>

          {/* Open source licenses */}
          <Card title="第三方开源许可">
            <Text style={{ fontSize: 12, color: U().textSecondary, marginBottom: 10, lineHeight: 19 }}>
              Nori 本体以 MIT 许可证开源。下列为本产品直接依赖的开源组件及其许可证：
            </Text>
            {LICENSES.map(([name, lic], idx) => (
              <View
                style={{
                  paddingVertical: 8,
                  borderBottomWidth: idx === LICENSES.length - 1 ? 0 : 1,
                  borderBottomColor: U().border,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: U().text }}>{name}</Text>
                <Text style={{ fontSize: 11, color: U().textSecondary, marginTop: 2 }}>{lic}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 10 }}>
              Copyright (c) 2026 tiramission. Released under the MIT License.
            </Text>
          </Card>
        </View>
        </View>
      </Scroll>
    </View>
  );
}
