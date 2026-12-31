/* eslint-disable import/extensions -- Also loaded directly by Node's ESM test runner. */
import { getThemeDefinition } from './themes.js';

export default function changeTheme(newTheme) {
  const root = document.documentElement;
  const theme = getThemeDefinition(newTheme);
  const link = document.querySelector("link[rel~='icon']");
  link.href = theme.isDark ? '/favicon-dark.ico' : '/favicon.ico';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.themeColor);
  root.className = theme.id;
  localStorage.setItem('theme', theme.id);
}
