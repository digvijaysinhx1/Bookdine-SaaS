import { badRequest } from "../utils/httpError.js";
import { isValidSlug } from "../utils/slug.js";

const ACTOR_TYPES = new Set(["platform_admin", "restaurant_user", "system", "customer"]);
const ACTOR_ROLES = new Set(["owner", "manager", "staff"]);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const optionalText = (value, field, maxLength) => {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || value.length > maxLength) throw badRequest(`${field} is invalid`, "INVALID_AUDIT_FILTER");
  return value.trim();
};

const dateValue = (value, field) => {
  const date = optionalText(value, field, 10);
  if (!date) return "";
  const match = DATE_PATTERN.exec(date);
  if (!match) throw badRequest(`${field} must be a YYYY-MM-DD date`, "INVALID_AUDIT_DATE");
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw badRequest(`${field} must be a valid calendar date`, "INVALID_AUDIT_DATE");
  return date;
};

export const validatePlatformAuditFilters = (query = {}) => {
  const view = optionalText(query.view, "view", 20) || "all";
  if (!new Set(["all", "restaurant", "platform"]).has(view)) throw badRequest("view must be all, restaurant, or platform", "INVALID_AUDIT_VIEW");
  const actorType = optionalText(query.actor_type, "actor_type", 40);
  if (actorType && !ACTOR_TYPES.has(actorType)) throw badRequest("actor_type is not supported", "INVALID_AUDIT_ACTOR_TYPE");
  const actorRole = optionalText(query.actor_role, "actor_role", 20);
  if (actorRole && !ACTOR_ROLES.has(actorRole)) throw badRequest("actor_role is not supported", "INVALID_AUDIT_ACTOR_ROLE");
  const restaurant = optionalText(query.restaurant, "restaurant", 120);
  if (restaurant && !isValidSlug(restaurant)) throw badRequest("restaurant must be a valid restaurant slug", "INVALID_AUDIT_RESTAURANT");
  const from = dateValue(query.from, "from");
  const to = dateValue(query.to, "to");
  if (from && to && from > to) throw badRequest("from must be on or before to", "INVALID_AUDIT_DATE_RANGE");
  return {
    view,
    actor_type: actorType,
    actor_role: actorRole,
    restaurant,
    actor: optionalText(query.actor, "actor", 120),
    action: optionalText(query.action, "action", 120),
    resource_type: optionalText(query.resource_type, "resource_type", 80),
    from,
    to,
    page: query.page,
    page_size: query.page_size,
  };
};

export const auditDateBoundary = (value, { endExclusive = false } = {}) => {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + (endExclusive ? 1 : 0)));
  const localDate = date.toISOString().slice(0, 10);
  return `${localDate}T00:00:00.000+05:30`;
};
