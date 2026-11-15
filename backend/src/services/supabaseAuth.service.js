import { conflict, unauthorized } from "../utils/httpError.js";

const isDuplicateEmailError = (error) =>
  ["email_exists", "user_already_exists", "23505"].includes(String(error?.code || "").toLowerCase()) ||
  /already (?:been )?(?:registered|exists)|email.*(?:already|exists)/i.test(String(error?.message || ""));

export const createSupabaseAuthUser = async ({ adminClient, email, password, name }) => {
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });

  if (error) {
    if (isDuplicateEmailError(error)) throw conflict("An account with this email already exists", "DUPLICATE_EMAIL");
    throw new Error(error.message || "Supabase Auth account creation failed");
  }
  if (!data?.user?.id) throw new Error("Supabase Auth did not return a user ID");
  return data.user;
};

export const deleteSupabaseAuthUser = async (adminClient, userId) => {
  const { error } = await adminClient.auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message || "Supabase Auth account cleanup failed");
};

export const createSupabasePasswordVerifier = ({ authClient, profileClient }) => async ({ email, password }) => {
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error || !data?.user?.id) throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");

  const { data: userById, error: idError } = await profileClient
    .from("users").select("*").eq("id", data.user.id).maybeSingle();
  if (idError) throw new Error(idError.message);
  if (userById) {
    Object.defineProperty(userById, "supabaseSession", { value: data.session, enumerable: false });
    return userById;
  }
  throw unauthorized("Account profile was not found", "USER_PROFILE_NOT_FOUND");
};
