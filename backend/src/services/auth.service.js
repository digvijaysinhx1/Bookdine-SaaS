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

export const register = async ({
  owner_name,
  owner_email,
  owner_phone,
  password,
  restaurant_name,
  restaurant_phone,
  restaurant_address,
}) => {
  await ensureEmailIsAvailable(owner_email);

  const baseSlug = slugify(restaurant_name);
  let tenant;
  let tenantError;
  // The unique database index is the concurrency guard. Retry only slug conflicts.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const slug = attempt === 0 ? baseSlug : `${baseSlug}-${randomUUID().slice(0, 8)}`;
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
    }).select("id").single();
    tenant = inserted.data;
    tenantError = inserted.error;
    if (!tenantError || tenantError.code !== "23505") break;
  }

  if (tenantError) {
    throw new Error(tenantError.message);
  }

  let authUser;
  let profile;
  try {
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
    const { error: tenantCleanupError } = await supabaseAdmin.from("tenants").delete().eq("id", tenant.id);
    if (tenantCleanupError) console.error("Could not clean up tenant after failed owner registration", tenantCleanupError);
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
