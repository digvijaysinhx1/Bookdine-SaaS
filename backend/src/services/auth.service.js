import { supabase, supabaseAdmin } from "../db/index.js";
import jwt from "jsonwebtoken";
import { isRestaurantRole, normalizeRole, toDatabaseRole, ROLES } from "../config/roles.js";
import { conflict, forbidden, unauthorized } from "../utils/httpError.js";
import { slugify } from "../utils/slug.js";
import { randomUUID } from "node:crypto";
import { isInactiveAccount } from "../utils/accountStatus.js";
import { createSupabaseAuthUser, createSupabasePasswordVerifier, deleteSupabaseAuthUser } from "./supabaseAuth.service.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { createAuthSessionClaims, readRefreshSessionClaims } from "../utils/authSession.js";
import { classifyTenantUniqueViolation, tenantInsertConflict } from "../utils/tenantInsertConflict.js";

const getJwtOptions = () => ({
  expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
  issuer: process.env.JWT_ISSUER || "bookdine-api",
  audience: process.env.JWT_AUDIENCE || "bookdine-restaurant",
});

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }

  return process.env.JWT_SECRET;
};

const isInactiveUser = (user) => isInactiveAccount(user.is_active);

const buildPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: normalizeRole(user.role),
});

const getUsersByEmail = async (email) => {
  const { data: users, error } = await supabaseAdmin
    .from("users")
    .select("*")
    .eq("email", email)
    .limit(2);

  if (error) {
    throw new Error(error.message);
  }

  if (!users?.length) {
    throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }

  if (users.length > 1) {
    throw conflict(
      "Multiple accounts use this email. Contact support to resolve account ownership.",
      "DUPLICATE_EMAIL"
    );
  }

  const [user] = users;
  return user;
};

const buildAuthResponse = (user, session = user.supabaseSession, { rememberMe = false, sessionStartedAt = Math.floor(Date.now() / 1000) } = {}) => {
  if (isInactiveUser(user)) {
    throw forbidden("Account is inactive", "ACCOUNT_INACTIVE");
  }

  if (!user.tenant_id) {
    throw forbidden("User is not assigned to a restaurant", "TENANT_REQUIRED");
  }

  if (!isRestaurantRole(user.role)) {
    throw forbidden("Role is not allowed for restaurant access", "ROLE_NOT_ALLOWED");
  }

  const accessToken = jwt.sign(
    createAuthSessionClaims({ userId: user.id, role: normalizeRole(user.role), rememberMe, sessionStartedAt }),
    getJwtSecret(),
    getJwtOptions()
  );

  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
    refresh_token: session?.refresh_token || null,
    user: buildPublicUser(user),
  };
};

const verifySupabasePassword = createSupabasePasswordVerifier({ authClient: supabase, profileClient: supabaseAdmin });

export const login = async ({ email, password, remember_me = false }) => {
  await getUsersByEmail(email);
  return buildAuthResponse(await verifySupabasePassword({ email, password }), undefined, { rememberMe: remember_me === true });
};

export const refresh = async ({ refresh_token, access_token }) => {
  const previousSession = readRefreshSessionClaims({ accessToken: access_token });
  const { data, error } = await supabase.auth.refreshSession({ refresh_token });
  if (error || !data?.user?.id || !data?.session) throw unauthorized("Your session has expired. Please sign in again.", "INVALID_REFRESH_TOKEN");
  const { data: profile, error: profileError } = await supabaseAdmin.from("users").select("*").eq("id", data.user.id).maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!profile) throw unauthorized("Account profile was not found", "USER_PROFILE_NOT_FOUND");
  if (String(profile.id) !== String(data.user.id) || String(previousSession.userId) !== String(data.user.id)) throw unauthorized("The login session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION");
  return buildAuthResponse(profile, data.session, previousSession);
};

const ensureEmailIsAvailable = async (email) => {
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id")
    .eq("email", email)
    .limit(1);

  if (error) {
    throw new Error(error.message);
  }

  if (data?.length) {
    throw conflict("An account with this email already exists", "DUPLICATE_EMAIL");
  }
};

const ensureTenantContactsAreAvailable = async ({ email, phone }) => {
  const [emailResult, phoneResult] = await Promise.all([
    supabaseAdmin.from("tenants").select("id,slug").eq("email", email).limit(1),
    supabaseAdmin.from("tenants").select("id,slug").eq("phone", phone).limit(1),
  ]);
  if (emailResult.error) throw new Error(emailResult.error.message);
  if (phoneResult.error) throw new Error(phoneResult.error.message);
  const emailTenant = emailResult.data?.[0];
  const phoneTenant = phoneResult.data?.[0];
  if (emailTenant && phoneTenant && String(emailTenant.id) === String(phoneTenant.id)) {
    // A previous request may have inserted the tenant before failing. Reuse it
    // only when it has no owner profile, so signup can safely finish.
    const { data: owner, error } = await supabaseAdmin
      .from("users")
      .select("id")
      .eq("tenant_id", emailTenant.id)
      .limit(1);
    if (error) throw new Error(error.message);
    if (!owner?.length) return emailTenant;
  }
  if (emailTenant) throw tenantInsertConflict("email");
  if (phoneTenant) throw tenantInsertConflict("phone");
  return null;
};

export const register = async ({
  owner_name,
  owner_email,
  owner_phone,
  password,
  restaurant_name,
  restaurant_phone,
  restaurant_address,
  plan_slug = "starter",
  billing_interval = "monthly",
}) => {
  await ensureEmailIsAvailable(owner_email);
  const reusableTenant = await ensureTenantContactsAreAvailable({ email: owner_email, phone: restaurant_phone });

  if (!["starter", "growth"].includes(plan_slug) || !["monthly", "yearly"].includes(billing_interval)) throw conflict("The selected plan or billing interval is not available", "INVALID_SIGNUP_PLAN");
  const { data: selectedPlan, error: planError } = await supabaseAdmin.from("plans").select("id,slug,is_active").eq("slug", plan_slug).maybeSingle();
  if (planError) throw new Error(planError.message);
  if (!selectedPlan?.is_active) throw conflict("The selected plan is not available", "PLAN_INACTIVE");
  const { data: selectedPrice, error: priceError } = await supabaseAdmin.from("plan_pricing").select("amount_minor,currency,is_custom,is_active").eq("plan_id", selectedPlan.id).eq("billing_interval", billing_interval).maybeSingle();
  if (priceError) throw new Error(priceError.message);
  if (!selectedPrice?.is_active || selectedPrice.is_custom || selectedPrice.amount_minor == null || selectedPrice.currency !== "INR") throw conflict("Pricing is not available for the selected plan", "PRICING_UNAVAILABLE");

  const baseSlug = slugify(restaurant_name);
  let tenant = reusableTenant;
  let tenantError;
  let slug = reusableTenant?.slug;
  // The unique database index is the concurrency guard. Retry only slug conflicts.
  for (let attempt = 0; !tenant && attempt < 4; attempt += 1) {
    slug = attempt === 0 ? baseSlug : `${baseSlug}-${randomUUID().slice(0, 8)}`;
    const inserted = await supabaseAdmin.from("tenants").insert({
      name: restaurant_name,
      slug,
      email: owner_email,
      phone: restaurant_phone,
      address: restaurant_address,
      opening_time: "09:00",
      closing_time: "22:00",
      max_guest: 15,
      is_active: "active",
      onboarding_completed: false,
    }).select("id").single();
    tenant = inserted.data;
    tenantError = inserted.error;
    if (classifyTenantUniqueViolation(tenantError) !== "slug") break;
  }

  if (tenantError) {
    const type = classifyTenantUniqueViolation(tenantError);
    if (type !== "slug") throw tenantInsertConflict(type) || new Error("Tenant creation failed");
    throw new Error(tenantError.message);
  }

  let authUser;
  let profile;
  try {
    const { error: subscriptionError } = await supabaseAdmin.from("subscriptions").update({ plan_id: selectedPlan.id, billing_interval }).eq("tenant_id", tenant.id).eq("status", "trialing");
    if (subscriptionError) throw new Error(subscriptionError.message);
    authUser = await createSupabaseAuthUser({ adminClient: supabaseAdmin, email: owner_email, password, name: owner_name });
    const { data, error } = await supabaseAdmin.from("users").insert({
      id: authUser.id,
      tenant_id: tenant.id,
      name: owner_name,
      email: owner_email,
      phone: owner_phone,
      role: toDatabaseRole(ROLES.RESTAURANT_ADMIN),
      is_active: "active",
    }).select("*").single();
    if (error) {
      if (error.code === "23505") throw conflict("An account with this email already exists", "DUPLICATE_EMAIL");
      throw new Error(error.message);
    }
    profile = data;
    await emitDomainEvent({ tenantId: tenant.id, actorType: "restaurant_user", actorId: profile.id, action: "restaurant.registered", operation: "CREATE", resourceType: "restaurant", resourceId: tenant.id, after: { name: restaurant_name, slug }, notification: { type: "restaurant.registered", title: "New restaurant registered", message: `${restaurant_name} registered and may need review.`, actionUrl: `/platform-admin/restaurants/${slug}` }, notifyPlatformAdmins: true });
    const { error: activityError } = await supabaseAdmin.from("platform_activity").insert({
      actor_user_id: profile.id, action: "restaurant.registered", target_type: "restaurant", target_id: slug,
      details: { name: restaurant_name, slug },
    });
    if (activityError) console.error("Could not record restaurant registration activity", activityError);
    return buildAuthResponse(profile);
  } catch (error) {
    if (authUser?.id || profile?.id) {
      const { error: profileCleanupError } = await supabaseAdmin.from("users").delete().eq("id", authUser?.id || profile.id);
      if (profileCleanupError) console.error("Could not clean up failed owner profile creation", profileCleanupError);
    }
    if (authUser?.id) {
      try { await deleteSupabaseAuthUser(supabaseAdmin, authUser.id); }
      catch (cleanupError) { console.error("Could not clean up orphaned Supabase Auth user", cleanupError); }
    }
    // New tenant creation also creates a trial subscription. The FK from
    // subscriptions to tenants is NO ACTION, so remove that row before the
    // tenant or failed registrations leave unusable contact details behind.
    if (!reusableTenant) {
      const { error: subscriptionCleanupError } = await supabaseAdmin.from("subscriptions").delete().eq("tenant_id", tenant.id);
      if (subscriptionCleanupError) console.error("Could not clean up subscription after failed owner registration", subscriptionCleanupError);
      const { error: tenantCleanupError } = await supabaseAdmin.from("tenants").delete().eq("id", tenant.id);
      if (tenantCleanupError) console.error("Could not clean up tenant after failed owner registration", tenantCleanupError);
    }
    throw error;
  }
};

export const logout = async ({ refresh_token } = {}) => {
  if (typeof refresh_token === "string" && refresh_token.length > 20) {
    try {
      const { data } = await supabase.auth.refreshSession({ refresh_token });
      if (data?.session?.access_token) await supabaseAdmin.auth.admin.signOut(data.session.access_token, "local");
    } catch { /* Local logout still succeeds if the remote session is already expired. */ }
  }
  return { message: "Logged out successfully." };
};

export const createPasswordResetDestinationResolver = ({ authClient = supabase, profileClient = supabaseAdmin } = {}) => async (accessToken) => {
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !authData?.user?.id) throw unauthorized("The password recovery session is invalid or expired", "INVALID_RECOVERY_SESSION");
  const [restaurantProfile, platformProfile] = await Promise.all([
    profileClient.from("users").select("id").eq("id", authData.user.id).maybeSingle(),
    profileClient.from("platform_admins").select("id").eq("id", authData.user.id).maybeSingle(),
  ]);
  if (restaurantProfile.error || platformProfile.error) throw new Error("Could not resolve the account login page");
  if (platformProfile.data) return { login_path: "/platform-admin/login" };
  if (restaurantProfile.data) return { login_path: "/login" };
  throw unauthorized("The account profile was not found", "USER_PROFILE_NOT_FOUND");
};

export const getPasswordResetDestination = createPasswordResetDestinationResolver();
