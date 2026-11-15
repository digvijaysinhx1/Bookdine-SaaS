export const initialSubscriptionCheckoutState = Object.freeze({ status: "idle", message: "" });
export const isSubscriptionCheckoutBusy = (status) => ["creating", "open", "verifying"].includes(status);
export const acquireSubscriptionCheckoutLock = (lock) => {
  if (lock.current) return false;
  lock.current = true;
  return true;
};

export const subscriptionCheckoutReducer = (state, action) => {
  switch (action.type) {
    case "checkout_started": return { status: "creating", message: "" };
    case "checkout_opened": return { status: "open", message: "Razorpay Checkout is open. Bookdine will confirm payment before changing your plan." };
    case "checkout_dismissed": return { status: "idle", message: "" };
    case "verification_started": return { status: "verifying", message: "Confirming your payment securely…" };
    case "verification_result":
      if (action.status === "captured") return { status: "succeeded", message: "Payment confirmed. Your subscription is active." };
      if (action.status === "failed") return { status: "failed", message: "The payment did not complete. You can start a new checkout." };
      return { status: "pending", message: "Payment is still being confirmed. Retry verification safely in a moment." };
    case "verification_unavailable": return { status: "pending", message: action.message || "Payment verification is delayed. Retry verification safely in a moment." };
    case "checkout_failed": return { status: "failed", message: action.message || "Checkout could not be started." };
    case "provider_payment_failed": return { status: "failed", message: "Payment was not completed. Your subscription has not changed." };
    default: return state;
  }
};
