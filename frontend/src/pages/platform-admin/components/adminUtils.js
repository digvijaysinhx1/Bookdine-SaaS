export const isRestaurantActive = (value) => value === true || String(value ?? "").toLowerCase() === "active";
