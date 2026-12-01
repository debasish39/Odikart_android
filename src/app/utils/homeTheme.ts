// Shared Home -> FloatingTabBar color bridge. The Home screen publishes its
// current category/header accent; tab bar subscribers update immediately.
const DEFAULT_HOME_THEME = "#312E81";
let currentHomeTheme = DEFAULT_HOME_THEME;
const listeners = new Set<(color: string) => void>();

export function getHomeThemeColor() {
  return currentHomeTheme;
}

export function setHomeThemeColor(color: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color) || color === currentHomeTheme) return;
  currentHomeTheme = color;
  listeners.forEach((listener) => listener(currentHomeTheme));
}

export function subscribeHomeTheme(listener: (color: string) => void) {
  listeners.add(listener);
  listener(currentHomeTheme);
  return () => listeners.delete(listener);
}
