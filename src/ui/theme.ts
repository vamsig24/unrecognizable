export type Theme = "system" | "light" | "dark";
const KEY = "waypoint-theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export const getTheme = (): Theme => {
  const saved = localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
};
const apply = () => {
  const theme = getTheme();
  document.documentElement.dataset.theme = theme === "system" ? (media().matches ? "dark" : "light") : theme;
};
export const setTheme = (theme: Theme) => {
  localStorage.setItem(KEY, theme);
  apply();
};
export const startTheme = () => {
  apply();
  media().addEventListener("change", apply);
};
