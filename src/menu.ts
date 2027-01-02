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

export function openPopupMenu(state: PopupMenuState): void {
  activePopupMenu.set(state);
}

export function closePopupMenu(): void {
  activePopupMenu.set(null);
}
