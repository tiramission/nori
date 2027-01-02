import { signal } from "nsh";

export type PopupMenuState =
  | { kind: "profile"; x: number; y: number }
  | { kind: "tab"; x: number; y: number; tabKey: string }
  | { kind: "terminal"; x: number; y: number; tabKey: string; paneId: string; sessionId: number }
  | { kind: "status-font"; x: number; y: number }
  | { kind: "status-theme"; x: number; y: number }
  | { kind: "status-material"; x: number; y: number }
  | { kind: "status-more"; x: number; y: number };

/** Single active custom popup/context menu, rendered above the app shell. */
export const activePopupMenu = signal<PopupMenuState | null>(null);
/** Highlighted row index inside the active popup menu; -1 means no row is preselected. */
export const popupMenuFocusIndex = signal(-1);

export function openPopupMenu(state: PopupMenuState): void {
  popupMenuFocusIndex.set(-1);
  activePopupMenu.set(state);
}

export function closePopupMenu(): void {
  popupMenuFocusIndex.set(-1);
  activePopupMenu.set(null);
}
