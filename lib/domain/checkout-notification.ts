import type { OrderPaymentStatus } from "@/components/ui/StatusBadge";

export type CheckoutReturnVerifyStatus =
  | "paid"
  | "unpaid"
  | "mismatch"
  | "unavailable"
  | "error";

export type CheckoutNoticeKind =
  | "paid"
  | "cancelled"
  | "failed"
  | "verification_error"
  | "pending";

export interface ResolvedCheckoutNotice {
  kind: CheckoutNoticeKind;
  variant: "success" | "warning" | "error";
  title: string;
  description: string;
  bannerText: string;
  dedupeKey: string;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

const STORAGE_PREFIX = "dh_checkout_notice_v1:";

/**
 * Resolves the customer-facing post-checkout banner and toast from server-verified
 * Stripe return and database payment state. Never assumes success from clicks or URLs alone.
 */
export function resolveOrderCheckoutNotice(options: {
  highlightedOrderNumber?: string;
  returnedFromCheckout?: boolean;
  paymentCancelled?: boolean;
  checkoutSessionId?: string;
  checkoutVerifyStatus?: CheckoutReturnVerifyStatus;
  paymentStatus?: OrderPaymentStatus;
  paymentProvider?: string | null;
  hasHighlightedOrder: boolean;
}): ResolvedCheckoutNotice | null {
  const {
    highlightedOrderNumber,
    returnedFromCheckout = false,
    paymentCancelled = false,
    checkoutSessionId,
    checkoutVerifyStatus,
    paymentStatus,
    paymentProvider,
    hasHighlightedOrder,
  } = options;

  const refId = checkoutSessionId || highlightedOrderNumber || "checkout";

  if (paymentCancelled && highlightedOrderNumber) {
    return {
      kind: "cancelled",
      variant: "warning",
      title: "Payment cancelled",
      description: `Payment for order ${highlightedOrderNumber} was cancelled. No charge was made.`,
      bannerText: `Payment for ${highlightedOrderNumber} was cancelled. No charge was made.`,
      dedupeKey: `${refId}:cancelled`,
    };
  }

  if (!returnedFromCheckout) {
    return null;
  }

  if (checkoutVerifyStatus === "mismatch" || checkoutVerifyStatus === "error") {
    return {
      kind: "verification_error",
      variant: "error",
      title: "Payment verification failed",
      description: `Could not verify Stripe confirmation for ${highlightedOrderNumber ?? "this order"}. Production will not start until payment is verified.`,
      bannerText: `We could not verify Stripe confirmation for ${highlightedOrderNumber ?? "this checkout session"}. Production has not started.`,
      dedupeKey: `${refId}:verification_error`,
    };
  }

  if (!hasHighlightedOrder || !highlightedOrderNumber) {
    return null;
  }

  if (paymentStatus === "paid") {
    const isSandbox = paymentProvider === "sandbox_test";
    return {
      kind: "paid",
      variant: "success",
      title: "Payment successful!",
      description: isSandbox
        ? `Order ${highlightedOrderNumber} captured in sandbox evaluation mode.`
        : `Order ${highlightedOrderNumber} is paid and confirmed. Production has started and your VAT receipt is ready.`,
      bannerText: isSandbox
        ? `Payment successful! Order ${highlightedOrderNumber} is confirmed in sandbox evaluation mode.`
        : `Payment successful! Order ${highlightedOrderNumber} is paid and confirmed. Your VAT receipt is available from the invoice link below.`,
      dedupeKey: `${refId}:paid`,
    };
  }

  if (paymentStatus === "failed") {
    return {
      kind: "failed",
      variant: "error",
      title: "Payment failed",
      description: `Payment for order ${highlightedOrderNumber} did not succeed. Production has not started.`,
      bannerText: `Payment failed for ${highlightedOrderNumber}. Production has not started.`,
      dedupeKey: `${refId}:failed`,
    };
  }

  return {
    kind: "pending",
    variant: "warning",
    title: "Payment pending",
    description: `Awaiting verified Stripe confirmation for order ${highlightedOrderNumber}.`,
    bannerText: `Order ${highlightedOrderNumber} is awaiting verified Stripe payment confirmation. Production will start automatically once payment settles.`,
    dedupeKey: `${refId}:pending`,
  };
}

/**
 * Ensures each notification state is dispatched at most once across React Strict Mode
 * double-effects, router refreshes, and page reloads.
 */
export function claimNotificationOnce(
  dedupeKey: string,
  memorySeen: Set<string>,
  storage?: StorageLike | null,
): boolean {
  if (memorySeen.has(dedupeKey)) {
    return false;
  }
  if (storage) {
    try {
      if (storage.getItem(`${STORAGE_PREFIX}${dedupeKey}`) === "1") {
        memorySeen.add(dedupeKey);
        return false;
      }
      storage.setItem(`${STORAGE_PREFIX}${dedupeKey}`, "1");
    } catch {
      // Fall back to in-memory deduplication if sessionStorage is unavailable.
    }
  }
  memorySeen.add(dedupeKey);
  return true;
}

export function clearNotificationClaim(
  dedupeKey: string,
  memorySeen: Set<string>,
  storage?: StorageLike | null,
): void {
  memorySeen.delete(dedupeKey);
  if (storage) {
    try {
      storage.removeItem?.(`${STORAGE_PREFIX}${dedupeKey}`);
    } catch {
      // Ignore storage errors cleanly.
    }
  }
}
