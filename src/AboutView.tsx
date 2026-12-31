import { Clipboard, Image, Text, View, Scroll } from "nsh";
import type { JSX } from "nsh";
import { Term } from "nori-native";
import iconSvg from "../assets/icon.svg";
import {
  appVersion,
  closeAbout,
  updateState,
  ui as uiSig,
  showToast,
  refreshUpdateState,
  applyUpdateNow,
} from "./store";

const U = () => uiSig();

function Card(props: { title: string; children?: JSX.Element }) {
  return (
    <View
      style={{
        backgroundColor: U().surface,
        borderWidth: 1,
        borderColor: U().border,
        borderRadius: 10,
        padding: 18,
        marginBottom: 16,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: "700", color: U().text, marginBottom: 10 }}>{props.title}</Text>
      {props.children}
    </View>
  );
}

function Btn(props: { label: string; testId: string; primary?: boolean; onPress: () => void }) {
  return (
    <View
      testID={props.testId}
      onPress={props.onPress}
      hoverStyle={{ opacity: 0.85 }}
      style={{
        backgroundColor: props.primary ? U().accent : U().surfaceAlt,
        borderWidth: props.primary ? 0 : 1,
        borderColor: U().border,
        borderRadius: 6,
        paddingHorizontal: 14,
        paddingVertical: 8,
        marginRight: 8,
        marginBottom: 6,
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "600",
          color: props.primary ? U().accentText : U().text,
        }}
      >
        {props.label}
      </Text>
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
    case "applying": return "正在安装更新…";
    case "error": return `更新检查失败：${st.error || "未知错误"}`;
    case "idle": return "点击“检查更新”查询官方稳定版";
    default: return st.latestVersion ? `正在处理更新（v${st.latestVersion}）…` : "正在处理更新…";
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
];

export function AboutView() {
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

  return (
    <View testID="about-view" style={{ flex: 1, backgroundColor: U().bg }}>
      <Scroll style={{ flex: 1 }}>
        <View style={{ padding: 28, maxWidth: 900 }}>
          {/* Brand hero */}
          <View
            style={{
              backgroundColor: U().surface,
              borderWidth: 1,
              borderColor: U().border,
              borderRadius: 12,
              padding: 24,
              marginBottom: 16,
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <Image src={iconSvg} style={{ width: 72, height: 72, marginRight: 20, flexShrink: 0 }} />
            <View style={{ flex: 1, minWidth: 180 }}>
              <Text style={{ fontSize: 28, fontWeight: "800", color: U().text }}>Nori</Text>
              <Text style={{ fontSize: 13, color: U().textSecondary, marginTop: 6 }}>
                基于 NSH Native 的 Windows 原生现代终端
              </Text>
              <Text testID="about-version-text" style={{ fontSize: 12, color: U().accent, marginTop: 8 }}>
                {`版本 ${appVersion} (build ${buildNum}) · ${Term.isMsix() ? "MSIX" : Term.isPortable() ? "便携版" : "安装版"} · ${engineInfo}`}
              </Text>
            </View>
            <Btn label="返回终端" testId="about-back-btn" onPress={() => closeAbout()} />
          </View>

          {/* Update section */}
          <Card title="软件更新">
            <Text testID="update-status-text" style={{ fontSize: 13, color: U().text, marginBottom: 6 }}>
              {updateStatusText()}
            </Text>
            <Text style={{ fontSize: 11, color: U().textMuted, marginBottom: 10 }}>
              更新包通过 SHA-256 与内嵌 Ed25519 公钥双重校验；主源为 GitHub Releases，官网提供清单镜像加速。
            </Text>
            {updateState().notes ? (
              <View
                style={{
                  backgroundColor: U().surfaceAlt,
                  borderRadius: 6,
                  padding: 10,
                  marginBottom: 10,
                  maxHeight: 160,
                }}
              >
                <Scroll style={{ maxHeight: 140 }}>
                  <Text style={{ fontSize: 11, color: U().textSecondary }}>{updateState().notes}</Text>
                </Scroll>
              </View>
            ) : null}
            {(updateState().status === "downloading") ? (
              <View
                style={{
                  height: 5,
                  backgroundColor: U().surfaceAlt,
                  borderRadius: 3,
                  overflow: "hidden",
                  marginBottom: 10,
                }}
              >
                <View style={{ width: `${Math.max(2, Math.min(100, updateState().progress || 0))}%`, height: 5, backgroundColor: U().accent }} />
              </View>
            ) : null}
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              <Btn
                label="检查更新"
                testId="about-check-updates"
                primary={updateState().status !== "ready"}
                onPress={() => {
                  Term.checkUpdates(true);
                  showToast("正在检查更新…");
                  setTimeout(() => refreshUpdateState(), 300);
                  setTimeout(() => refreshUpdateState(), 1500);
                  setTimeout(() => refreshUpdateState(), 3500);
                }}
              />
              {updateState().status === "ready" || updateState().status === "downloaded" || updateState().status === "readyToApply" || updateState().status === "available" ? (
                <Btn
                  label={
                    Term.isMsix()
                      ? "下载并安装 MSIX 更新"
                      : updateState().status === "available"
                        ? `下载并安装 v${updateState().latestVersion ?? "最新版"}`
                        : "重启并更新到最新版"
                  }
                  testId="about-apply-update"
                  primary={true}
                  onPress={() => applyUpdateNow()}
                />
              ) : null}
              <Btn
                label="刷新更新状态"
                testId="about-refresh-update"
                onPress={() => refreshUpdateState()}
              />
            </View>
          </Card>

          {/* Diagnostics */}
          <Card title="诊断与运行信息">
            <Text style={{ fontSize: 11, color: U().textSecondary, marginBottom: 6 }}>
              {`数据目录：${Term.dataDir()}`}
            </Text>
            <Text style={{ fontSize: 11, color: U().textSecondary, marginBottom: 6 }}>
              {`日志目录：${Term.logsDir()}`}
            </Text>
            <Text testID="about-transport-text" style={{ fontSize: 11, color: U().textSecondary, marginBottom: 10 }}>
              {`传输层：${Term.transportInfoJson()}`}
            </Text>
            <Btn
              label="一键复制诊断信息"
              testId="about-copy-diag"
              onPress={() => {
                Clipboard.writeText(Term.diagnosticsJson());
                showToast("诊断信息已复制到剪贴板");
              }}
            />
            <Text style={{ fontSize: 11, color: U().textMuted, marginTop: 6 }}>
              项目地址：https://github.com/tiramission/nori · 官网：https://tiramission.github.io/nori/
            </Text>
          </Card>

          {/* Open source licenses */}
          <Card title="第三方开源许可">
            <Text style={{ fontSize: 11, color: U().textSecondary, marginBottom: 10 }}>
              Nori 本体以 MIT 许可证开源。下列为本产品直接依赖的开源组件及其许可证：
            </Text>
            {LICENSES.map(([name, lic]) => (
              <View
                style={{
                  paddingVertical: 7,
                  borderBottomWidth: 1,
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
      </Scroll>
    </View>
  );
}
