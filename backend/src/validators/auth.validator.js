import { badRequest } from "../utils/httpError.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export const validateEmail = (email) => {
  if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
    throw badRequest("A valid email address is required", "INVALID_EMAIL");
  }

  return email.trim().toLowerCase();
};

export const validatePassword = (password) => {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw badRequest(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      "INVALID_PASSWORD"
    );
  }

  return password;
};

export const validateLoginRequest = (req, res, next) => {
  try {
    if (req.body?.remember_me != null && typeof req.body.remember_me !== "boolean") {
      throw badRequest("remember_me must be a boolean", "INVALID_REMEMBER_ME");
    }
    req.body = {
      email: validateEmail(req.body?.email),
      password: validatePassword(req.body?.password),
      remember_me: req.body?.remember_me === true,
    };

    next();
  } catch (err) {
    next(err);
  }
};

export const validateRefreshRequest = (req, res, next) => {
  const token = req.body?.refresh_token;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) {
    return next(badRequest("refresh_token is required", "INVALID_REFRESH_TOKEN"));
  }
  const accessToken = req.body?.access_token;
  if (typeof accessToken !== "string" || accessToken.length > 8192 || accessToken.split(".").length !== 3) {
    return next(badRequest("access_token is required", "INVALID_REFRESH_SESSION"));
  }
  req.body = { refresh_token: token, access_token: accessToken };
  return next();
};

export const validatePasswordResetDestinationRequest = (req, res, next) => {
  const token = req.body?.access_token;
  if (typeof token !== "string" || token.length > 8192 || token.split(".").length !== 3) {
    return next(badRequest("A recovery session is required", "INVALID_RECOVERY_SESSION"));
  }
  req.body = { access_token: token };
  return next();
};

const validateText = (value, field, { max = 120 } = {}) => {
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest(`${field} is required`, "VALIDATION_ERROR");
  }

  const trimmed = value.trim();

  if (trimmed.length > max) {
    throw badRequest(`${field} must be ${max} characters or fewer`, "VALIDATION_ERROR");
  }

  return trimmed;
};

export const validateRegisterRequest = (req, res, next) => {
  try {
    const planSlug = req.body?.plan_slug ?? "starter";
    const billingInterval = req.body?.billing_interval ?? "monthly";
    if (!["starter", "growth"].includes(planSlug)) throw badRequest("Choose Starter or Growth to create an account. Enterprise is managed by Bookdine.", "INVALID_SIGNUP_PLAN");
    if (!["monthly", "yearly"].includes(billingInterval)) throw badRequest("billing_interval must be monthly or yearly", "INVALID_BILLING_INTERVAL");
    req.body = {
      owner_name: validateText(req.body?.owner_name ?? req.body?.name, "owner_name"),
      owner_email: validateEmail(req.body?.owner_email ?? req.body?.email),
      owner_phone: validatePhone(req.body?.owner_phone ?? req.body?.phone, "owner_phone"),
      password: validatePassword(req.body?.password),
      restaurant_name: validateText(
        req.body?.restaurant_name ?? req.body?.tenant_name,
        "restaurant_name"
      ),
      restaurant_phone: validatePhone(req.body?.restaurant_phone ?? req.body?.owner_phone ?? req.body?.phone, "restaurant_phone"),
      restaurant_address: validateText(req.body?.restaurant_address ?? req.body?.address, "restaurant_address", { max: 300 }),
      plan_slug: planSlug,
      billing_interval: billingInterval,
    };

    next();
  } catch (err) {
    next(err);
  }
};

const validatePhone = (phone, field) => {
  if (typeof phone !== "string" || phone.trim().length < 5 || phone.trim().length > 30) {
    throw badRequest(`${field} is required and must be 5 to 30 characters`, "INVALID_PHONE");
  }
  return phone.trim();
};
