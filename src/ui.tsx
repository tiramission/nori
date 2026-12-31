import { signal, Text, View } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { materialActive, ui } from "./store";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

export const monoFont = "Consolas, 'Cascadia Mono', 'JetBrains Mono', 'Microsoft YaHei', monospace";

/** Append an 8-bit alpha channel to a #RRGGBB color (NSH accepts #RRGGBBAA). */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)))
    .toString(16)
    .padStart(2, "0");
  return hex.length === 7 ? `${hex}${a}` : hex;
}

/**
 * Translucent variant of a theme color only while a system window backdrop
 * (Mica / Mica Alt) is active; otherwise returns the original opaque color so
 * the solid theme rendering is byte-for-byte unchanged.
 */
export function materialColor(hex: string, alpha: number): string {
  return materialActive() ? withAlpha(hex, alpha) : hex;
}

/** Themed desktop tooltip bubble for a Button/View `tooltip` prop (NSH expects a JSX element, never a raw string). */
export function tip(text?: string, placement: "top" | "bottom" | "left" | "right" = "bottom") {
  if (!text) return undefined;
  return (
    <Tooltip
      placement={placement}
      style={{
        backgroundColor: ui().elevated,
        borderColor: ui().border,
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 9,
        paddingTop: 5,
        paddingBottom: 5,
        flexDirection: "row",
        alignItems: "center",
        maxWidth: 320,
      }}
    >
      <Text style={{ fontSize: 11, color: ui().text, numberOfLines: 2 }}>{text}</Text>
    </Tooltip>
  );
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const h = hex.replace("#", "").slice(0, 6);
  if (h.length !== 6) return 0;
  const r = channel(parseInt(h.slice(0, 2), 16));
  const g = channel(parseInt(h.slice(2, 4), 16));
  const b = channel(parseInt(h.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Pick the most readable foreground (near-black or white) for a filled background. */
export function contrastText(bg: string): string {
  const dark = "#0B1220";
  return contrastRatio("#FFFFFF", bg) >= contrastRatio(dark, bg) ? "#FFFFFF" : dark;
}

export type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";

/**
 * Design-system button: pointer + keyboard activation (Enter/Space), hover/active/disabled
 * states and a visible focus ring. Wraps NSH's accessible <Button> so every action stays
 * reachable without a mouse.
 */
export function Btn(props: {
  label: string;
  testId?: string;
  icon?: IconName;
  onPress: () => void;
  variant?: BtnVariant;
  small?: boolean;
  disabled?: boolean;
  tooltip?: string;
  accessibilityLabel?: string;
  style?: Record<string, any>;
}) {
  const v = () => props.variant || "secondary";
  const hv = () => ui();
  const bg = () => {
    const u = hv();
    if (props.disabled) return v() === "primary" ? withAlpha(u.accent, 0.4) : u.surfaceAlt;
    switch (v()) {
      case "primary":
        return u.accent;
      case "ghost":
      case "dangerGhost":
        return "transparent";
      case "danger":
        return u.danger;
      default:
        return u.surfaceAlt;
    }
  };
  const fg = () => {
    const u = hv();
    if (props.disabled) return u.textMuted;
    switch (v()) {
      case "primary":
        return contrastText(u.accent) === "#FFFFFF" ? u.accentText || "#FFFFFF" : contrastText(u.accent);
      case "danger":
        return contrastText(u.danger);
      case "ghost":
        return u.textSecondary;
      case "dangerGhost":
        return u.danger;
      default:
        return u.text;
    }
  };
  const border = () => {
    const u = hv();
    switch (v()) {
      case "primary":
        return u.accent;
      case "danger":
        return u.danger;
      case "dangerGhost":
        return withAlpha(u.danger, 0.45);
      case "ghost":
        return "transparent";
      default:
        return u.border;
    }
  };
  const hoverBg = () => {
    const u = hv();
    switch (v()) {
      case "primary":
        return u.accent;
      case "ghost":
        return u.hover;
      case "danger":
        return u.danger;
      case "dangerGhost":
        return withAlpha(u.danger, 0.12);
      case "secondary":
        return u.hover;
      default:
        return u.accentSoft;
    }
  };
  return (
    <Button
      testID={props.testId}
      onPress={() => {
        if (!props.disabled) props.onPress();
      }}
      disabled={!!props.disabled}
      tooltip={tip(props.tooltip)}
      role="button"
      accessibilityLabel={props.accessibilityLabel || props.tooltip || props.label}
      hoverStyle={props.disabled ? undefined : { backgroundColor: hoverBg(), borderColor: border() }}
      activeStyle={props.disabled ? undefined : { opacity: 0.86 }}
      focusVisibleStyle={{ borderColor: ui().accent, outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.5), outlineOffset: 1 }}
      style={{
        height: props.small ? 26 : 32,
        paddingHorizontal: props.small ? 10 : 14,
        borderRadius: 7,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        backgroundColor: bg(),
        borderColor: border(),
        cursor: props.disabled ? "default" : "pointer",
        flexShrink: 0,
        ...(props.style || {}),
      }}
    >
      {props.icon ? (
        <Icon name={props.icon} size={props.small ? 12 : 13} color={fg()} style={{ marginRight: props.label ? (props.small ? 5 : 6) : 0 }} />
      ) : null}
      {props.label ? (
        <Text
          style={{
            fontSize: props.small ? 11 : 12,
            fontWeight: "600",
            color: fg(),
            numberOfLines: 1,
          }}
        >
          {props.label}
        </Text>
      ) : null}
    </Button>
  );
}

/** Square Lucide vector icon button (never a text character standing in for an icon). */
export function IconBtn(props: {
  icon: IconName;
  size?: number;
  testId?: string;
  onPress: (e?: any) => void;
  box?: number;
  active?: boolean;
  dangerHover?: boolean;
  tooltip?: string;
  accessibilityLabel?: string;
  style?: Record<string, any>;
}) {
  const hovered = signal(false);
  const size = props.box || 28;
  const iconColor = () =>
    hovered() && props.dangerHover
      ? contrastText(ui().danger)
      : props.active
        ? ui().accent
        : hovered()
          ? ui().text
          : ui().textSecondary;
  return (
    <Button
      testID={props.testId}
      onPress={props.onPress}
      tooltip={tip(props.tooltip)}
      role="button"
      accessibilityLabel={props.accessibilityLabel || props.tooltip || "操作"}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      hoverStyle={{ backgroundColor: props.dangerHover ? ui().danger : ui().hover }}
      activeStyle={{ opacity: 0.8 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.6), outlineOffset: -1 }}
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.active ? ui().accentSoft : "transparent",
        cursor: "pointer",
        flexShrink: 0,
        ...(props.style || {}),
      }}
    >
      <Icon name={props.icon} size={props.size ?? 13} color={iconColor()} />
    </Button>
  );
}

/** Title-bar action pairing a Lucide icon with an optional concise label. */
export function ToolButton(props: {
  label: string;
  testId: string;
  icon?: IconName;
  hideLabel?: boolean;
  onPress: () => void;
  active?: boolean;
  tooltip?: string;
}) {
  const showLabel = () => !!props.label && !props.hideLabel;
  return (
    <Button
      testID={props.testId}
      onPress={props.onPress}
      tooltip={tip(props.tooltip)}
      role="button"
      accessibilityLabel={props.label || props.tooltip}
      hoverStyle={{ backgroundColor: props.active ? ui().accentSoft : ui().hover }}
      activeStyle={{ opacity: 0.82 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.6), outlineOffset: -1 }}
      style={{
        height: 28,
        minWidth: showLabel() ? 34 : 28,
        paddingHorizontal: showLabel() ? 9 : 7,
        borderRadius: 6,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.active ? ui().accentSoft : "transparent",
        marginRight: 3,
        flexShrink: 0,
        cursor: "pointer",
      }}
    >
      {props.icon ? (
        <Icon name={props.icon} size={13} color={props.active ? ui().accent : ui().textSecondary} />
      ) : null}
      {showLabel() ? (
        <Text
          style={{
            fontSize: 11,
            fontWeight: "600",
            color: props.active ? ui().accent : ui().textSecondary,
            numberOfLines: 1,
            marginLeft: props.icon ? 5 : 0,
          }}
        >
          {props.label}
        </Text>
      ) : null}
    </Button>
  );
}

export function Badge(props: { label: string; tone?: "neutral" | "accent" | "success" | "warning" | "danger"; style?: Record<string, any> }) {
  const tone = () => props.tone || "neutral";
  const fg = () => {
    const u = ui();
    switch (tone()) {
      case "accent":
        return u.accent;
      case "success":
        return u.success;
      case "warning":
        return u.warning;
      case "danger":
        return u.danger;
      default:
        return u.textSecondary;
    }
  };
  const bg = () => {
    const u = ui();
    switch (tone()) {
      case "accent":
        return u.accentSoft;
      case "success":
        return withAlpha(u.success, 0.14);
      case "warning":
        return withAlpha(u.warning, 0.16);
      case "danger":
        return withAlpha(u.danger, 0.14);
      default:
        return u.surfaceAlt;
    }
  };
  return (
    <View
      style={{
        height: 20,
        paddingHorizontal: 7,
        borderRadius: 5,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg(),
        borderWidth: 1,
        borderColor: tone() === "neutral" ? ui().border : withAlpha(fg(), 0.28),
        flexShrink: 0,
        ...(props.style || {}),
      }}
    >
      <Text style={{ fontSize: 10, fontWeight: "600", color: fg(), numberOfLines: 1 }}>{props.label}</Text>
    </View>
  );
}

export function Kbd(props: { label?: string; icon?: IconName }) {
  return (
    <View
      style={{
        minWidth: 20,
        height: 20,
        paddingHorizontal: props.icon ? 4 : 5,
        borderRadius: 4,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: ui().surfaceAlt,
        borderWidth: 1,
        borderColor: ui().border,
        flexShrink: 0,
      }}
    >
      {props.icon ? (
        <Icon name={props.icon} size={11} color={ui().textSecondary} />
      ) : (
        <Text style={{ fontSize: 10, fontWeight: "600", color: ui().textSecondary, fontFamily: "Consolas, 'Cascadia Mono', monospace" }}>
          {props.label || ""}
        </Text>
      )}
    </View>
  );
}

/** Accessible switch (role=switch) with keyboard activation and focus ring. */
export function ToggleSwitch(props: { value: boolean; testId?: string; onChange: (next: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <Button
      testID={props.testId}
      onPress={() => {
        if (!props.disabled) props.onChange(!props.value);
      }}
      disabled={!!props.disabled}
      role="switch"
      selected={props.value}
      accessibilityLabel={props.label}
      hoverStyle={props.disabled ? undefined : { borderColor: ui().accent }}
      activeStyle={props.disabled ? undefined : { opacity: 0.85 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.6), outlineOffset: 2 }}
      style={{
        width: 40,
        height: 22,
        borderRadius: 11,
        padding: 2,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: props.value ? "flex-end" : "flex-start",
        backgroundColor: props.value ? ui().accent : ui().surfaceAlt,
        borderWidth: 1,
        borderColor: props.value ? ui().accent : ui().textMuted,
        opacity: props.disabled ? 0.5 : 1,
        cursor: props.disabled ? "default" : "pointer",
        flexShrink: 0,
      }}
    >
      <View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: "#FFFFFF",
          boxShadow: "0 1px 2px rgba(0,0,0,0.35)",
        }}
      />
    </Button>
  );
}
