const escapeHtml = (value = "") => String(value).replace(/[&<>\"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[character]));

const dateLabel = (value) => {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(date);
};
const timeLabel = (value) => {
  const [hour, minute] = String(value || "").slice(0, 5).split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return value || "";
  const date = new Date(2000, 0, 1, hour, minute);
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date);
};

const layout = ({ heading, intro, rows, actionUrl, actionLabel, footer }) => {
  const safeRows = rows.map(([label, value]) => `<tr><td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0">${escapeHtml(label)}</td><td style="padding:10px 0;text-align:right;color:#0f172a;font-weight:600;border-bottom:1px solid #e2e8f0">${escapeHtml(value || "—")}</td></tr>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden"><tr><td style="background:#0f172a;padding:22px 28px;color:#fff;font-weight:700;letter-spacing:.04em">BOOKDINE</td></tr><tr><td style="padding:28px"><h1 style="margin:0 0 12px;font-size:24px">${escapeHtml(heading)}</h1><p style="margin:0 0 22px;color:#475569;line-height:1.6">${escapeHtml(intro)}</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${safeRows}</table>${actionUrl ? `<p style="margin:26px 0"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#166534;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(actionLabel)}</a></p>` : ""}<p style="color:#475569;font-size:14px;line-height:1.6">${escapeHtml(footer)}</p></td></tr><tr><td style="padding:18px 28px;background:#f8fafc;color:#64748b;font-size:12px">Sent by Bookdine · Please do not reply to this automated message.</td></tr></table></td></tr></table></body></html>`;
  const text = ["BOOKDINE", heading, "", intro, "", ...rows.map(([label, value]) => `${label}: ${value || "—"}`), "", actionUrl ? `${actionLabel}: ${actionUrl}` : "", footer, "", "Sent by Bookdine. Please do not reply to this automated message."].filter(Boolean).join("\n");
  return { html, text };
};

const reservationRows = (data) => [
  ["Restaurant", data.restaurantName],
  ...(data.restaurantAddress ? [["Location", data.restaurantAddress]] : []),
  ...(data.restaurantPhone ? [["Restaurant contact", data.restaurantPhone]] : []),
  ["Name", data.customerName],
  ["Date", dateLabel(data.date)],
  ["Time", timeLabel(data.time)],
  ["Guests", String(data.guests)],
  ...(data.tableNumber ? [["Table", data.tableNumber]] : []),
  ["Booking reference", data.bookingReference],
  ["Status", data.status],
];

const customerTemplates = {
  "reservation.confirmed": (data) => layout({ heading: "Reservation Confirmed", intro: `Your table at ${data.restaurantName} is confirmed.`, rows: reservationRows(data), actionUrl: data.manageUrl, actionLabel: "Manage reservation", footer: `To update or cancel your reservation, use the management page and verify your phone number. ${data.cancellationPolicy}` }),
  "reservation.updated": (data) => layout({ heading: "Reservation Updated", intro: `Your reservation at ${data.restaurantName} has been updated.`, rows: reservationRows(data), actionUrl: data.manageUrl, actionLabel: "Manage reservation", footer: `To make another change or cancel, verify your phone number on the management page. ${data.cancellationPolicy}` }),
  "reservation.cancelled": (data) => layout({ heading: "Reservation Cancelled", intro: `Your reservation at ${data.restaurantName} has been cancelled successfully.`, rows: reservationRows(data), actionUrl: data.manageUrl, actionLabel: "View reservation", footer: data.cancellationPolicy || "If you did not request this cancellation, please contact the restaurant." }),
};

const restaurantTemplates = {
  "restaurant.reservation.created": (data) => layout({ heading: "New Reservation", intro: `${data.customerName} made a reservation.`, rows: reservationRows(data), actionUrl: data.dashboardUrl, actionLabel: "Open reservations", footer: "This is an automated booking notification." }),
  "restaurant.reservation.updated": (data) => layout({ heading: "Reservation Updated", intro: `A reservation for ${data.customerName} was updated.`, rows: reservationRows(data), actionUrl: data.dashboardUrl, actionLabel: "Open reservations", footer: "This is an automated booking notification." }),
  "restaurant.reservation.cancelled": (data) => layout({ heading: "Reservation Cancelled", intro: `A reservation for ${data.customerName} was cancelled.`, rows: reservationRows(data), actionUrl: data.dashboardUrl, actionLabel: "Open reservations", footer: "This is an automated booking notification." }),
};

export const renderReservationEmail = ({ template, data }) => {
  const render = customerTemplates[template] || restaurantTemplates[template];
  if (!render) throw new Error(`Unsupported reservation email template: ${template}`);
  const rendered = render(data);
  return { subject: `${renderedSubject(template)} · ${data.restaurantName}`, ...rendered };
};

const renderedSubject = (template) => ({
  "reservation.confirmed": "Reservation confirmed",
  "reservation.updated": "Reservation updated",
  "reservation.cancelled": "Reservation cancelled",
  "restaurant.reservation.created": "New reservation",
  "restaurant.reservation.updated": "Reservation updated",
  "restaurant.reservation.cancelled": "Reservation cancelled",
})[template];

export const createReservationEmailData = ({ reservation, restaurant, publicAppUrl }) => {
  const baseUrl = String(publicAppUrl || "").replace(/\/$/, "");
  const time = String(reservation.start_time || "").slice(0, 5);
  return {
    restaurantName: restaurant.name,
    restaurantAddress: restaurant.address || "",
    restaurantPhone: restaurant.phone || "",
    customerName: reservation.customer_name,
    date: reservation.reservation_date,
    time,
    guests: reservation.guests,
    tableNumber: reservation.tenant_tables?.table_number || reservation.tenant_tables?.[0]?.table_number || "",
    bookingReference: reservation.customer_reference,
    status: String(reservation.status || "CONFIRMED").toUpperCase(),
    cancellationPolicy: "Reservations can be cancelled up to 1 hour before the reservation time.",
    manageUrl: baseUrl && restaurant.slug
      ? `${baseUrl}/manage/${encodeURIComponent(restaurant.slug)}?${new URLSearchParams({ reference: reservation.customer_reference || "" })}`
      : "",
    dashboardUrl: baseUrl ? `${baseUrl}/dashboard/reservations` : "",
  };
};
