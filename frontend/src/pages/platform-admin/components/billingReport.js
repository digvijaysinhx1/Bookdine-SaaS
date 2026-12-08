export const localDateInput = (date) => {
  const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return copy.toISOString().slice(0, 10);
};

export const getBillingDateRange = (preset, now = new Date()) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = (days) => { const date = new Date(today); date.setDate(date.getDate() + days); return date; };
  if (preset === "today") return { from: localDateInput(today), to: localDateInput(today) };
  if (preset === "7d") return { from: localDateInput(offset(-6)), to: localDateInput(today) };
  if (preset === "30d") return { from: localDateInput(offset(-29)), to: localDateInput(today) };
  if (preset === "this_month") return { from: localDateInput(new Date(today.getFullYear(), today.getMonth(), 1)), to: localDateInput(today) };
  if (preset === "previous_month") return { from: localDateInput(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: localDateInput(new Date(today.getFullYear(), today.getMonth(), 0)) };
  return null;
};

export const formatMinor = (amountMinor, currency) => {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(amountMinor || 0) / 100); }
  catch { return `${currency || ""} ${(Number(amountMinor || 0) / 100).toLocaleString()}`.trim(); }
};

export const statusCount = (rows = [], status) => Number(rows.find((row) => row.status === status)?.count || 0);

export const statusLabel = (value) => String(value || "Unknown").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export const buildRevenueBuckets = (rows = [], currency = "INR", from, to) => {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const dayCount = (end - start) / 86400000;
  const groupBy = dayCount > 180 ? "month" : dayCount > 31 ? "week" : "day";
  const bucketKey = (date) => {
    if (groupBy === "month") return date.toISOString().slice(0, 7);
    if (groupBy === "week") date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  };
  const totals = new Map();
  for (const row of rows) if (row.currency === currency) {
    const key = bucketKey(new Date(`${row.date}T00:00:00Z`));
    totals.set(key, (totals.get(key) || 0) + Number(row.amount_minor || 0));
  }
  const keys = [];
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    const key = bucketKey(new Date(date));
    if (keys.at(-1) !== key) keys.push(key);
  }
  return { keys, values: keys.map((key) => (totals.get(key) || 0) / 100), unit: groupBy === "day" ? "Daily" : groupBy === "week" ? "Weekly" : "Monthly" };
};
