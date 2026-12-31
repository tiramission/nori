import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Term } from "nori-native";
import { ui } from "./store";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { IconBtn, tip, withAlpha } from "./ui";

export interface FontOption {
  family: string;
  monospace: boolean;
}

const MAX_VISIBLE_ROWS = 64;
const ROW_HEIGHT = 38;

/** Filesystem/UI-stable testID suffix for a font family (e.g. "Microsoft YaHei" -> "microsoft-yahei"). */
export function fontSlug(family: string): string {
  return (
    family
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9一-龥]+/g, "-")
      .replace(/^-+|-+$/g, "") || "font"
  );
}

/** Extracts the first concrete family name from a comma-separated font stack. */
export function primaryFontFamily(stack: string): string {
  const parts = (stack || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return "Consolas";
  return parts[0].replace(/^['"]+|['"]+$/g, "") || "Consolas";
}

/** Builds a safe comma-separated terminal stack with Latin + CJK + generic fallbacks. */
export function buildFontStack(family: string): string {
  const clean = family.trim().replace(/^['"]+|['"]+$/g, "");
  if (!clean) return "Consolas, Microsoft YaHei, monospace";
  const candidates = [clean, "Consolas", "Cascadia Mono", "Microsoft YaHei", "monospace"];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(c);
    }
  }
  return out.join(", ");
}

/** Pure list filter: non-empty query searches ALL installed fonts; otherwise mono/all applies. */
export function filterFontOptions(list: FontOption[], query: string, mode: "mono" | "all"): FontOption[] {
  const q = query.trim().toLowerCase();
  let base: FontOption[];
  if (q) {
    base = list.filter((f) => f.family.toLowerCase().includes(q));
  } else if (mode === "mono") {
    base = list.filter((f) => f.monospace);
  } else {
    base = [...list];
  }
  return [...base].sort((a, b) => {
    if (mode === "all" && a.monospace !== b.monospace) return a.monospace ? -1 : 1;
    return a.family.toLowerCase().localeCompare(b.family.toLowerCase());
  });
}

/** Fallback if DirectWrite enumeration ever returns empty: availableFontsJson plus current font. */
function fallbackFonts(currentPrimary: string): FontOption[] {
  let mono: string[] = [];
  try {
    const parsed = JSON.parse(Term.availableFontsJson());
    if (Array.isArray(parsed)) mono = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    // ignore malformed JSON
  }
  const names = new Set<string>([currentPrimary, ...mono, "Consolas", "Microsoft YaHei"]);
  return [...names]
    .filter((n) => !!n && n.trim().length > 0)
    .map((n) => ({
      family: n,
      monospace: !["microsoft yahei", "微软雅黑", "arial", "segoe ui"].includes(n.toLowerCase()),
    }));
}

export function FontPicker(props: {
  /** Current fontFamily draft (may be a comma-separated stack). */
  value: string;
  /** Called immediately when a font is chosen. */
  onChange: (stack: string) => void;
}) {
  const open = signal(false);
  const query = signal("");
  const mode = signal<"mono" | "all">("mono");
  const fonts = signal<FontOption[]>([]);

  const loadFonts = () => {
    try {
      const parsed = JSON.parse(Term.installedFontsJson());
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean: FontOption[] = [];
        for (const item of parsed) {
          if (item && typeof item.family === "string" && item.family.trim()) {
            clean.push({ family: item.family.trim(), monospace: !!item.monospace });
          }
        }
        if (clean.length > 0) {
          fonts.set(clean);
          return;
        }
      }
    } catch {
      // fall through to fallbackFonts
    }
    fonts.set(fallbackFonts(primaryFontFamily(props.value)));
  };

  loadFonts();

  const currentPrimary = () => primaryFontFamily(props.value);
  const isSelected = (family: string) =>
    family.toLowerCase() === currentPrimary().toLowerCase();

  const monoCount = () => fonts().filter((f) => f.monospace).length;
  const filtered = () => filterFontOptions(fonts(), query(), mode());
  const visible = () => filtered().slice(0, MAX_VISIBLE_ROWS);
  const listHeight = () =>
    Math.min(268, Math.max(ROW_HEIGHT + 10, visible().length * ROW_HEIGHT + 10));

  const choose = (family: string) => {
    const next = buildFontStack(family);
    props.onChange(next);
    open.set(false);
    query.set("");
  };

  return (
    <View style={{ width: "100%" }}>
      {/* Combobox trigger: Lucide type icon tile + live primary font name + chevron well */}
      <Button
        testID="font-picker-trigger"
        accessibilityLabel="选择终端字体"
        tooltip={tip("从本机已安装字体中选择（支持搜索与等宽筛选）")}
        onPress={() => {
          if (!open()) loadFonts();
          open.set(!open());
        }}
        hoverStyle={{ backgroundColor: open() ? ui().surfaceAlt : ui().hover }}
        activeStyle={{ opacity: 0.9 }}
        focusVisibleStyle={{ outlineWidth: 2, outlineColor: withAlpha(ui().accent, 0.7), outlineOffset: 2 }}
        style={{
          width: "100%",
          height: 50,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: open() ? ui().accent : ui().border,
          backgroundColor: open() ? ui().surfaceAlt : ui().surface,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 11,
          cursor: "pointer",
        }}
      >
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 7,
            backgroundColor: ui().accentSoft,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="type" size={16} color={ui().accent} />
        </View>
        <View style={{ flex: 1, marginLeft: 11, minWidth: 0 }}>
          <Text style={{ fontSize: 11, color: ui().textSecondary, numberOfLines: 1 }}>
            点击选择本机已安装字体（支持搜索、等宽筛选）
          </Text>
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: "600",
              color: ui().text,
              fontFamily: currentPrimary(),
              marginTop: 2,
              numberOfLines: 1,
            }}
          >
            {currentPrimary()}
          </Text>
        </View>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            backgroundColor: ui().surface,
            borderWidth: 1,
            borderColor: ui().border,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginLeft: 8,
          }}
        >
          <Icon name={open() ? "chevron-up" : "chevron-down"} size={14} color={ui().textSecondary} />
        </View>
      </Button>

      {open() ? (
        <View
          testID="font-picker-panel"
          style={{
            marginTop: 8,
            borderWidth: 1,
            borderColor: ui().border,
            borderRadius: 9,
            backgroundColor: ui().surfaceAlt,
            padding: 9,
            width: "100%",
          }}
        >
          {/* Search input row */}
          <View
            style={{
              height: 36,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: ui().border,
              backgroundColor: ui().bg,
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 10,
              paddingRight: query().length > 0 ? 4 : 10,
            }}
          >
            <Icon name="search" size={14} color={ui().textSecondary} />
            <Input
              testID="font-picker-search"
              value={query()}
              onChange={(e) => query.set(e.value)}
              onSubmit={() => {
                const first = visible()[0];
                if (first) choose(first.family);
              }}
              placeholder="搜索字体名称（输入关键字时跨全部字体查找）…"
              style={{
                flex: 1,
                marginLeft: 8,
                fontSize: 12,
                color: ui().text,
                backgroundColor: "transparent",
              }}
            />
            {query().length > 0 ? (
              <IconBtn
                icon="x"
                testId="font-clear-search"
                size={12}
                box={26}
                tooltip="清空搜索"
                accessibilityLabel="清空字体搜索"
                onPress={() => query.set("")}
              />
            ) : null}
          </View>

          {/* Filter segmented control + count + refresh */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginTop: 8,
              marginBottom: 6,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                backgroundColor: ui().bg,
                borderWidth: 1,
                borderColor: ui().border,
                borderRadius: 7,
                padding: 2,
                flexShrink: 0,
              }}
            >
              <SegmentTab
                testId="font-filter-mono"
                label={`等宽字体 ${monoCount()}`}
                icon="terminal"
                active={mode() === "mono"}
                onPress={() => mode.set("mono")}
              />
              <SegmentTab
                testId="font-filter-all"
                label={`全部 ${fonts().length}`}
                icon="type"
                active={mode() === "all"}
                onPress={() => mode.set("all")}
              />
            </View>
            <Text style={{ flex: 1, fontSize: 11, color: ui().textSecondary, textAlign: "right", marginRight: 4, numberOfLines: 1 }}>
              {query().trim()
                ? `跨全部字体匹配 ${filtered().length} 个`
                : mode() === "all"
                  ? `等宽优先，共 ${filtered().length} 个`
                  : `显示 ${filtered().length} 个已安装等宽字体`}
            </Text>
            <IconBtn
              icon="refresh-cw"
              testId="font-refresh-btn"
              size={13}
              box={28}
              tooltip="重新枚举系统字体"
              accessibilityLabel="刷新字体列表"
              onPress={() => loadFonts()}
            />
          </View>

          {/* Font option rows */}
          {filtered().length === 0 ? (
            <View
              style={{
                height: 108,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 16,
              }}
            >
              <Icon name="search" size={20} color={ui().textSecondary} />
              <Text
                testID="font-empty"
                style={{ fontSize: 12, color: ui().text, marginTop: 8, numberOfLines: 1 }}
              >
                未找到匹配「{query()}」的已安装字体
              </Text>
              <Text style={{ fontSize: 11, color: ui().textSecondary, marginTop: 4, numberOfLines: 1 }}>
                可缩短关键字重试，或在下方手动输入字体栈
              </Text>
            </View>
          ) : (
            <Scroll testID="font-picker-list" style={{ height: listHeight() }}>
              {visible().map((f) => {
                const selected = isSelected(f.family);
                return (
                  <Button
                    testID={`font-option-${fontSlug(f.family)}`}
                    accessibilityLabel={`选择字体 ${f.family}`}
                    onPress={() => choose(f.family)}
                    hoverStyle={{ backgroundColor: selected ? ui().accentSoft : ui().hover }}
                    activeStyle={{ opacity: 0.85 }}
                    focusVisibleStyle={{ outlineWidth: 2, outlineColor: ui().accent, outlineOffset: -2 }}
                    style={{
                      height: ROW_HEIGHT - 2,
                      marginBottom: 2,
                      paddingHorizontal: 9,
                      borderRadius: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      backgroundColor: selected ? ui().accentSoft : "transparent",
                      cursor: "pointer",
                      width: "100%",
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 12.5,
                        fontWeight: selected ? "600" : "400",
                        color: selected ? ui().accent : ui().text,
                        fontFamily: f.family,
                        numberOfLines: 1,
                      }}
                    >
                      {f.family}
                    </Text>
                    {f.monospace ? (
                      <View
                        style={{
                          paddingHorizontal: 5,
                          paddingVertical: 1,
                          borderRadius: 4,
                          backgroundColor: ui().surface,
                          borderWidth: 1,
                          borderColor: ui().border,
                          marginRight: 8,
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ fontSize: 10, color: ui().textSecondary, numberOfLines: 1 }}>等宽</Text>
                      </View>
                    ) : null}
                    <Text
                      style={{
                        width: 92,
                        textAlign: "right",
                        fontSize: 12,
                        color: ui().textSecondary,
                        fontFamily: f.family,
                        flexShrink: 1,
                        marginRight: 7,
                        numberOfLines: 1,
                      }}
                    >
                      Aa 12 中文
                    </Text>
                    <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {selected ? <Icon name="check" size={14} color={ui().accent} /> : null}
                    </View>
                  </Button>
                );
              })}
            </Scroll>
          )}

          {filtered().length > MAX_VISIBLE_ROWS ? (
            <Text style={{ fontSize: 11, color: ui().textSecondary, marginTop: 5, numberOfLines: 1 }}>
              仅预览前 {MAX_VISIBLE_ROWS} 项，输入名称可精确定位其余 {filtered().length - MAX_VISIBLE_ROWS} 个字体
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function SegmentTab(props: {
  testId: string;
  label: string;
  icon: IconName;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      testID={props.testId}
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: props.active ? ui().accentSoft : ui().hover }}
      activeStyle={{ opacity: 0.85 }}
      focusVisibleStyle={{ outlineWidth: 2, outlineColor: ui().accent, outlineOffset: -1 }}
      style={{
        height: 26,
        paddingHorizontal: 8,
        borderRadius: 5,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.active ? ui().accentSoft : "transparent",
        cursor: "pointer",
      }}
    >
      <Icon name={props.icon} size={12} color={props.active ? ui().accent : ui().textSecondary} />
      <Text
        style={{
          fontSize: 11,
          fontWeight: props.active ? "600" : "400",
          color: props.active ? ui().accent : ui().textSecondary,
          marginLeft: 5,
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
    </Button>
  );
}
