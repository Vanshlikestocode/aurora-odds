// Token values for canvas and ECharts, which cannot read CSS variables. Mirrors globals.css.
export const NIGHT = {
  bg: "#05080f", surface: "#0b111c", raised: "#131b29", line: "#243044", edge: "#5d6f89",
  fg: "#e8eef4", muted: "#a6b3c4", faint: "#8593a6",
  aurora: "#7df09b", storm: "#ff6a55", wind: "#a79bff", you: "#f6b35e", cloud: "#9aa7b8",
};
export const RED: typeof NIGHT = {
  bg: "#000000", surface: "#0c0202", raised: "#180505", line: "#3a0c0c", edge: "#a33a30",
  fg: "#ff6b5e", muted: "#e0574b", faint: "#d65245",
  aurora: "#ff6b5e", storm: "#ff8a7a", wind: "#d9584c", you: "#ff9d8f", cloud: "#a8463d",
};
export const palette = (red: boolean) => (red ? RED : NIGHT);
