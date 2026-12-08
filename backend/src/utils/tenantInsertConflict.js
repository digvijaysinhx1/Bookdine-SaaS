import { conflict } from "./httpError.js";

export const classifyTenantUniqueViolation = (error) => {
  if (String(error?.code || "") !== "23505") return null;
  const source = [error.constraint, error.message, error.details].filter(Boolean).join(" ").toLowerCase();
  if (source.includes("tenants_slug") || /key \(slug\)=/.test(source)) return "slug";
  if (source.includes("tenants_phone") || /key \(phone\)=/.test(source)) return "phone";
  if (source.includes("tenants_email") || /key \(email\)=/.test(source)) return "email";
  return "duplicate";
};

export const tenantInsertConflict = (type) => {
  if (type === "phone") return conflict("This restaurant phone number is already registered. Sign in to its owner account or use a different restaurant contact number.", "DUPLICATE_RESTAURANT_PHONE");
  if (type === "email") return conflict("This restaurant contact email is already registered. Sign in to its owner account or use another contact email.", "DUPLICATE_RESTAURANT_EMAIL");
  if (type === "duplicate") return conflict("A restaurant account with these details already exists.", "DUPLICATE_RESTAURANT");
  return null;
};
