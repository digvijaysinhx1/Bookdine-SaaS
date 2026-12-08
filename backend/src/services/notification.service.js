import { supabaseAdmin } from "../db/index.js";
import { HttpError } from "../utils/httpError.js";

const fail = (error) => { if (error) throw new Error(error.message); };
const recipient = (type, id) => ({ recipient_type: type, recipient_user_id: id });

export const getNotifications = async ({ recipientType, recipientId, page = 1 } = {}) => {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const { data, error, count } = await supabaseAdmin.from("notifications")
    .select("id,notification_type,title,message,is_read,related_resource_type,related_resource_id,action_url,created_at,read_at", { count: "exact" })
    .match(recipient(recipientType, recipientId)).order("created_at", { ascending: false }).range((currentPage - 1) * 30, currentPage * 30 - 1);
  fail(error);
  const { count: unreadCount, error: unreadError } = await supabaseAdmin.from("notifications").select("id", { count: "exact", head: true }).match(recipient(recipientType, recipientId)).eq("is_read", false);
  fail(unreadError);
  return { items: data || [], unread_count: unreadCount || 0, total: count || 0, page: currentPage };
};

export const getUnreadCount = async ({ recipientType, recipientId } = {}) => {
  const { count, error } = await supabaseAdmin.from("notifications").select("id", { count: "exact", head: true }).match(recipient(recipientType, recipientId)).eq("is_read", false);
  fail(error); return { unread_count: count || 0 };
};

export const markNotificationRead = async ({ recipientType, recipientId, id } = {}) => {
  const { data, error } = await supabaseAdmin.from("notifications").update({ is_read: true, read_at: new Date().toISOString() }).eq("id", id).match(recipient(recipientType, recipientId)).select("id,is_read,read_at").maybeSingle();
  fail(error); if (!data) throw new HttpError(404, "Notification was not found", "NOTIFICATION_NOT_FOUND"); return data;
};

export const markAllNotificationsRead = async ({ recipientType, recipientId } = {}) => {
  const filter = recipient(recipientType, recipientId);
  const { count, error: countError } = await supabaseAdmin.from("notifications").select("id", { count: "exact", head: true }).match(filter).eq("is_read", false);
  fail(countError);
  const { error } = await supabaseAdmin.from("notifications").update({ is_read: true, read_at: new Date().toISOString() }).match(filter).eq("is_read", false);
  fail(error); return { marked_read: count || 0 };
};
