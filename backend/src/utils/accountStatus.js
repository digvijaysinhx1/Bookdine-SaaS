export const isActiveAccount = (value) =>
  value === true || String(value || "").toLowerCase() === "active";

export const isInactiveAccount = (value) =>
  value === false || ["inactive", "suspended", "disabled", "false"].includes(String(value || "").toLowerCase());
