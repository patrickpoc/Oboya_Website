import "server-only";
import { enqueueEmail } from "./enqueue.server";
import { windowDedupeKey } from "./policy";

const staffEmail = () => process.env.CUSTOMER_NOTIFY_STAFF_EMAIL?.trim() || null;
const adminPath = (orderId: string) => `/admin/orders/${orderId}`;

type Order = { id: string; reference: string };

/** Staff alerts only enqueue (never send inline) and are skipped when CUSTOMER_NOTIFY_STAFF_EMAIL is unset. */
export async function notifyStaffRfqReceived(o: Order) {
  const to = staffEmail();
  if (!to) return;
  await enqueueEmail({
    to, template: "staff_rfq_received", locale: "en",
    params: { reference: o.reference, path: adminPath(o.id) }, dedupeKey: `rfqStaff:${o.id}`,
  });
}

export async function notifyStaffCustomerAction(o: Order, action: string, stamp: string) {
  const to = staffEmail();
  if (!to) return;
  await enqueueEmail({
    to, template: "staff_customer_action", locale: "en",
    params: { reference: o.reference, path: adminPath(o.id), action }, dedupeKey: `transition:${action}:${o.id}:${stamp}`,
  });
}

/** One e-mail per order per window, however many messages the customer sends. */
export async function notifyStaffCustomerMessage(o: Order) {
  const to = staffEmail();
  if (!to) return;
  await enqueueEmail({
    to, template: "staff_message", locale: "en",
    params: { reference: o.reference, path: adminPath(o.id) }, dedupeKey: windowDedupeKey(`msgStaff:${o.id}`, new Date()),
  });
}
