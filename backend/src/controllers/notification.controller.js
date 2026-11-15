import * as service from "../services/notification.service.js";

const wrap = (callback) => async (req, res, next) => {
  try { res.json({ success: true, data: await callback(req) }); }
  catch (error) { next(error); }
};
export const getNotificationRecipient = (req) => req.platformAdmin
  ? { recipientType: "platform_admin", recipientId: req.platformAdmin.id }
  : { recipientType: "restaurant_user", recipientId: req.user.id };

export const list = wrap((req) => service.getNotifications({ ...getNotificationRecipient(req), page: req.query.page }));
export const unreadCount = wrap((req) => service.getUnreadCount(getNotificationRecipient(req)));
export const markRead = wrap((req) => service.markNotificationRead({ ...getNotificationRecipient(req), id: req.params.id }));
export const markAllRead = wrap((req) => service.markAllNotificationsRead(getNotificationRecipient(req)));
