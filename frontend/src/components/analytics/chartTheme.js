export const chartTheme = {
  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  text: "#0f172a",
  muted: "#475569",
  grid: "#e2e8f0",
  green: "#15803d",
  palette: ["#15803d", "#1d4ed8", "#a16207", "#6d28d9", "#be123c", "#0f766e", "#475569"],
  status: {
    pending: "#a16207",
    confirmed: "#15803d",
    completed: "#0f766e",
    seated: "#1d4ed8",
    cancelled: "#475569",
    no_show: "#b91c1c",
  },
};

export const baseChartOption = {
  animationDuration: 250,
  textStyle: { color: chartTheme.text, fontFamily: chartTheme.fontFamily },
  aria: { enabled: true, decal: { show: true } },
};

export const formatChartNumber = (value) => Number(value || 0).toLocaleString();

export const formatStatusLabel = (value) => String(value || "Unknown").replaceAll("_", " ");
