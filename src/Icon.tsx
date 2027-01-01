import { Image } from "nsh";
import type { ImageStyle } from "nsh";
import { ui as uiSig } from "./store";

import iPlus from "../assets/icons/lucide/plus.svg";
import iMinus from "../assets/icons/lucide/minus.svg";
import iX from "../assets/icons/lucide/x.svg";
import iSquare from "../assets/icons/lucide/square.svg";
import iCopy from "../assets/icons/lucide/copy.svg";
import iChevronDown from "../assets/icons/lucide/chevron-down.svg";
import iChevronUp from "../assets/icons/lucide/chevron-up.svg";
import iChevronLeft from "../assets/icons/lucide/chevron-left.svg";
import iChevronRight from "../assets/icons/lucide/chevron-right.svg";
import iColumns2 from "../assets/icons/lucide/columns-2.svg";
import iRows2 from "../assets/icons/lucide/rows-2.svg";
import iTerminal from "../assets/icons/lucide/terminal.svg";
import iSquareTerminal from "../assets/icons/lucide/square-terminal.svg";
import iCommand from "../assets/icons/lucide/command.svg";
import iSearch from "../assets/icons/lucide/search.svg";
import iSettings from "../assets/icons/lucide/settings.svg";
import iSettings2 from "../assets/icons/lucide/settings-2.svg";
import iInfo from "../assets/icons/lucide/info.svg";
import iCircleHelp from "../assets/icons/lucide/circle-help.svg";
import iPanelLeft from "../assets/icons/lucide/panel-left.svg";
import iServer from "../assets/icons/lucide/server.svg";
import iKey from "../assets/icons/lucide/key.svg";
import iArrowLeft from "../assets/icons/lucide/arrow-left.svg";
import iArrowRight from "../assets/icons/lucide/arrow-right.svg";
import iArrowUp from "../assets/icons/lucide/arrow-up.svg";
import iArrowDown from "../assets/icons/lucide/arrow-down.svg";
import iArrowDownToLine from "../assets/icons/lucide/arrow-down-to-line.svg";
import iChevronsDown from "../assets/icons/lucide/chevrons-down.svg";
import iCheck from "../assets/icons/lucide/check.svg";
import iCircleCheck from "../assets/icons/lucide/circle-check.svg";
import iCircleX from "../assets/icons/lucide/circle-x.svg";
import iTriangleAlert from "../assets/icons/lucide/triangle-alert.svg";
import iOctagonAlert from "../assets/icons/lucide/octagon-alert.svg";
import iRefreshCw from "../assets/icons/lucide/refresh-cw.svg";
import iRotateCw from "../assets/icons/lucide/rotate-cw.svg";
import iDownload from "../assets/icons/lucide/download.svg";
import iExternalLink from "../assets/icons/lucide/external-link.svg";
import iShieldCheck from "../assets/icons/lucide/shield-check.svg";
import iShield from "../assets/icons/lucide/shield.svg";
import iLock from "../assets/icons/lucide/lock.svg";
import iType from "../assets/icons/lucide/type.svg";
import iPencil from "../assets/icons/lucide/pencil.svg";
import iPalette from "../assets/icons/lucide/palette.svg";
import iSun from "../assets/icons/lucide/sun.svg";
import iMoon from "../assets/icons/lucide/moon.svg";
import iMonitor from "../assets/icons/lucide/monitor.svg";
import iSlidersHorizontal from "../assets/icons/lucide/sliders-horizontal.svg";
import iKeyboard from "../assets/icons/lucide/keyboard.svg";
import iCpu from "../assets/icons/lucide/cpu.svg";
import iFileText from "../assets/icons/lucide/file-text.svg";
import iSave from "../assets/icons/lucide/save.svg";
import iFolder from "../assets/icons/lucide/folder.svg";
import iFolderOpen from "../assets/icons/lucide/folder-open.svg";
import iClipboardPaste from "../assets/icons/lucide/clipboard-paste.svg";
import iTextSelect from "../assets/icons/lucide/text-select.svg";
import iScan from "../assets/icons/lucide/scan.svg";
import iMaximize2 from "../assets/icons/lucide/maximize-2.svg";
import iMinimize2 from "../assets/icons/lucide/minimize-2.svg";
import iMaximize from "../assets/icons/lucide/maximize.svg";
import iMinimize from "../assets/icons/lucide/minimize.svg";
import iEllipsis from "../assets/icons/lucide/ellipsis.svg";
import iEllipsisVertical from "../assets/icons/lucide/ellipsis-vertical.svg";
import iGripVertical from "../assets/icons/lucide/grip-vertical.svg";
import iGripHorizontal from "../assets/icons/lucide/grip-horizontal.svg";
import iZoomIn from "../assets/icons/lucide/zoom-in.svg";
import iZoomOut from "../assets/icons/lucide/zoom-out.svg";
import iExpand from "../assets/icons/lucide/expand.svg";
import iShrink from "../assets/icons/lucide/shrink.svg";
import iCornerDownLeft from "../assets/icons/lucide/corner-down-left.svg";
import iTextCursorInput from "../assets/icons/lucide/text-cursor-input.svg";
import iCaseSensitive from "../assets/icons/lucide/case-sensitive.svg";
import iBox from "../assets/icons/lucide/box.svg";
import iPower from "../assets/icons/lucide/power.svg";
import iCircleOff from "../assets/icons/lucide/circle-off.svg";
import iEye from "../assets/icons/lucide/eye.svg";
import iEyeOff from "../assets/icons/lucide/eye-off.svg";
import iTrash2 from "../assets/icons/lucide/trash-2.svg";
import iCode from "../assets/icons/lucide/code.svg";
import iCodeXml from "../assets/icons/lucide/code-xml.svg";
import iUndo2 from "../assets/icons/lucide/undo-2.svg";

/** Vendored official Lucide SVGs (lucide-static 1.98.0, ISC license). */
export const ICON_SOURCES = {
  "plus": iPlus,
  "minus": iMinus,
  "x": iX,
  "square": iSquare,
  "copy": iCopy,
  "chevron-down": iChevronDown,
  "chevron-up": iChevronUp,
  "chevron-left": iChevronLeft,
  "chevron-right": iChevronRight,
  "columns-2": iColumns2,
  "rows-2": iRows2,
  "terminal": iTerminal,
  "square-terminal": iSquareTerminal,
  "command": iCommand,
  "search": iSearch,
  "settings": iSettings,
  "settings-2": iSettings2,
  "info": iInfo,
  "circle-help": iCircleHelp,
  "panel-left": iPanelLeft,
  "server": iServer,
  "key": iKey,
  "arrow-left": iArrowLeft,
  "arrow-right": iArrowRight,
  "arrow-up": iArrowUp,
  "arrow-down": iArrowDown,
  "arrow-down-to-line": iArrowDownToLine,
  "chevrons-down": iChevronsDown,
  "check": iCheck,
  "circle-check": iCircleCheck,
  "circle-x": iCircleX,
  "triangle-alert": iTriangleAlert,
  "octagon-alert": iOctagonAlert,
  "refresh-cw": iRefreshCw,
  "rotate-cw": iRotateCw,
  "download": iDownload,
  "external-link": iExternalLink,
  "shield-check": iShieldCheck,
  "shield": iShield,
  "lock": iLock,
  "type": iType,
  "pencil": iPencil,
  "palette": iPalette,
  "sun": iSun,
  "moon": iMoon,
  "monitor": iMonitor,
  "sliders-horizontal": iSlidersHorizontal,
  "keyboard": iKeyboard,
  "cpu": iCpu,
  "file-text": iFileText,
  "save": iSave,
  "folder": iFolder,
  "folder-open": iFolderOpen,
  "clipboard-paste": iClipboardPaste,
  "text-select": iTextSelect,
  "scan": iScan,
  "maximize-2": iMaximize2,
  "minimize-2": iMinimize2,
  "maximize": iMaximize,
  "minimize": iMinimize,
  "ellipsis": iEllipsis,
  "ellipsis-vertical": iEllipsisVertical,
  "grip-vertical": iGripVertical,
  "grip-horizontal": iGripHorizontal,
  "zoom-in": iZoomIn,
  "zoom-out": iZoomOut,
  "expand": iExpand,
  "shrink": iShrink,
  "corner-down-left": iCornerDownLeft,
  "text-cursor-input": iTextCursorInput,
  "case-sensitive": iCaseSensitive,
  "box": iBox,
  "power": iPower,
  "circle-off": iCircleOff,
  "eye": iEye,
  "eye-off": iEyeOff,
  "trash-2": iTrash2,
  "code": iCode,
  "code-xml": iCodeXml,
  "undo-2": iUndo2,
} as const;

export type IconName = keyof typeof ICON_SOURCES;

/**
 * Renders a tinted Lucide vector icon. Icons are images (never text nodes), so
 * they never pollute `app.texts(...)` and tint cleanly for light/dark themes.
 */
export function Icon(props: {
  name: IconName;
  size?: number;
  color?: string;
  style?: ImageStyle;
  testID?: string;
}) {
  const sz = () => props.size ?? 16;
  return (
    <Image
      src={ICON_SOURCES[props.name]}
      testID={props.testID}
      fadeDuration={0}
      style={{
        width: sz(),
        height: sz(),
        tintColor: props.color || uiSig().textSecondary,
        flexShrink: 0,
        pointerEvents: "none",
        ...(props.style || {}),
      }}
    />
  );
}

/** Stable visual pairing for a shell profile: dedicated vector icon + semantic tone. */
export function profileVisual(p: { icon?: string; command?: string }): { icon: IconName; color: string } {
  const hay = `${p.icon || ""} ${p.command || ""}`.toLowerCase();
  if (hay.includes("ssh") || hay.includes("server")) {
    return { icon: "server", color: uiSig().accent };
  }
  if (hay.includes("powershell") || hay.includes("pwsh")) {
    return { icon: "square-terminal", color: uiSig().accent };
  }
  if (hay.includes("wsl") || hay.includes("bash") || hay.includes("ubuntu") || hay.includes("zsh")) {
    return { icon: "terminal", color: uiSig().success };
  }
  if (hay.includes("cmd")) {
    return { icon: "terminal", color: uiSig().warning };
  }
  if (hay.includes("python") || hay.includes("node")) {
    return { icon: "code", color: uiSig().accent };
  }
  return { icon: "terminal", color: uiSig().textSecondary };
}

/** Maps command palette item ids to Lucide icons. */
export function commandIcon(id: string): IconName {
  if (id.startsWith("new-tab-profile:")) {
    return "square-terminal";
  }
  if (id.startsWith("ssh-host:") || id.startsWith("ssh-")) {
    return id === "ssh-manage-hosts" ? "key" : "server";
  }
  if (id.startsWith("theme:system")) return "monitor";
  if (id.startsWith("theme:")) return "palette";
  switch (id) {
    case "toggle-sidebar":
      return "panel-left";
    case "new-tab":
      return "plus";
    case "split-right":
      return "columns-2";
    case "split-down":
      return "rows-2";
    case "close-pane":
    case "close-tab":
      return "x";
    case "next-tab":
      return "arrow-right";
    case "prev-tab":
      return "arrow-left";
    case "search":
      return "search";
    case "export-buffer":
      return "save";
    case "restart-shell":
      return "rotate-cw";
    case "copy":
      return "copy";
    case "paste":
      return "clipboard-paste";
    case "settings":
      return "settings";
    case "about":
      return "info";
    case "back-terminal":
      return "terminal";
    case "check-updates":
      return "refresh-cw";
    case "welcome-toggle":
      return "circle-help";
    case "zoom-in":
      return "zoom-in";
    case "zoom-out":
      return "zoom-out";
    case "zoom-reset":
      return "undo-2";
    case "toggle-fullscreen":
      return "maximize-2";
    case "explorer-menu-toggle":
      return "folder";
    default:
      return "command";
  }
}
