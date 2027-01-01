import { Application, Tray } from "nsh/desktop";
// PNG, not SVG: NSH on Windows treats SVG icons as monochrome templates painted
// in the taskbar text color, which turned the full-color app icon into a black
// rounded square in the notification area.
import trayPng from "../assets/tray.png";
import iTerminal from "../assets/icons/lucide/terminal.svg";
import iPlus from "../assets/icons/lucide/plus.svg";
import iSettings from "../assets/icons/lucide/settings.svg";
import iPower from "../assets/icons/lucide/power.svg";
import iEyeOff from "../assets/icons/lucide/eye-off.svg";
import { focusMainWindow, hideMainWindowToTray, openSettingsFromTray, openWindow, quitNori } from "./store";

/**
 * Install the system tray icon/menu and application lifecycle listeners.
 * Keeps one long-lived Nori process (with nsh.json singleInstance) so repeated
 * launches focus the existing window instead of competing for the Quake hotkey.
 */
export function installTray(): () => void {
  try {
    Tray.set({
      icon: trayPng,
      tooltip: "Nori — Windows 原生终端",
      onClick: () => focusMainWindow(),
      menu: [
        { label: "显示主窗口", icon: iTerminal, onSelect: () => focusMainWindow() },
        { label: "隐藏主窗口", icon: iEyeOff, onSelect: () => hideMainWindowToTray() },
        { label: "新建窗口", icon: iPlus, onSelect: () => { openWindow(); } },
        { label: "设置", icon: iSettings, onSelect: () => openSettingsFromTray() },
        { type: "separator" },
        { label: "退出 Nori", icon: iPower, onSelect: () => quitNori() },
      ],
    });
  } catch {
    // Tray unavailable (headless tests or hosts without a notification area).
  }
  const offReopen = Application.on("reopen", () => focusMainWindow());
  const offSecond = Application.on("secondInstance", () => focusMainWindow());
  return () => {
    try { offReopen(); } catch { /* already removed */ }
    try { offSecond(); } catch { /* already removed */ }
    try { Tray.set(null); } catch { /* already gone */ }
  };
}
