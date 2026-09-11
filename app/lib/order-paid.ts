export const ORDER_PAID_TRIGGER_TOPIC = "orders/paid";
export const ORDER_PAID_GRANT_RULE_VERSION = "2026-06-v1";
export const ORDER_PAID_LOCK_RETENTION_DAYS = 400;
const ORDER_PAID_LOCK_PREFIX = "order_paid";
const ORDER_PAID_RETRY_WINDOW_DAYS = 30;
const ORDER_PAID_AUTO_RETRY_INTERVAL_HOURS = 24;

export type GrantFailureCategory = "TEMPORARY" | "PERMANENT" | "UNKNOWN";

export function buildOrderPaidGrantLockKey({
  orderId,
  ruleVersion = ORDER_PAID_GRANT_RULE_VERSION,
}: {
  orderId: string;
  ruleVersion?: string;
}) {
  return `${ORDER_PAID_LOCK_PREFIX}:${ruleVersion}:${orderId.trim()}`;
}

export function classifyOrderPaidGrantError(message: string): {
  status: "failed" | "unknown";
  failureCategory: GrantFailureCategory;
} {
  const normalized = message.toLowerCase();

  if (
    normalized.includes("timeout") ||
    normalized.includes("timed out") ||
    normalized.includes("network") ||
    normalized.includes("fetch failed") ||
    normalized.includes("econnreset") ||
    normalized.includes("ehostunreach") ||
    normalized.includes("503") ||
    normalized.includes("502") ||
    normalized.includes("500")
  ) {
    return {
      status: "failed",
      failureCategory: "TEMPORARY",
    };
  }

  if (
    normalized.includes("rate limit") ||
    normalized.includes("throttle") ||
    normalized.includes("too many requests")
  ) {
    return {
      status: "failed",
      failureCategory: "TEMPORARY",
    };
  }

  if (
    normalized.includes("not approved to access the customer object") ||
    normalized.includes("protected customer data") ||
    normalized.includes("access_denied") ||
    (normalized.includes("customer") && normalized.includes("not found")) ||
    normalized.includes("権限") ||
    normalized.includes("見つかりません") ||
    normalized.includes("通貨") ||
    normalized.includes("currency")
  ) {
    return {
      status: "failed",
      failureCategory: "PERMANENT",
    };
  }

  return {
    status: "unknown",
    failureCategory: "UNKNOWN",
  };
}

export function calculateOrderPaidGrantAmount({
  orderTotalAmount,
  grantRateNumerator,
  grantRateDenominator,
}: {
  orderTotalAmount: string;
  grantRateNumerator: number;
  grantRateDenominator: number;
}) {
  const parsedOrderTotalAmount = Number(orderTotalAmount);

  if (!Number.isFinite(parsedOrderTotalAmount) || parsedOrderTotalAmount <= 0) {
    throw new Error("注文金額は 0 より大きい数値で入力してください。");
  }

  return Math.floor(
    (parsedOrderTotalAmount * grantRateNumerator) / grantRateDenominator,
  );
}

export function buildOrderPaidRetryWindow(now = new Date()) {
  const retryEligibleUntil = new Date(now);
  retryEligibleUntil.setUTCDate(
    retryEligibleUntil.getUTCDate() + ORDER_PAID_RETRY_WINDOW_DAYS,
  );

  const nextRetryAt = new Date(now);
  nextRetryAt.setUTCHours(
    nextRetryAt.getUTCHours() + ORDER_PAID_AUTO_RETRY_INTERVAL_HOURS,
  );

  return {
    retryEligibleUntil,
    nextRetryAt,
  };
}

export function parseGrantLockPayload(payloadJson: string | null) {
  if (!payloadJson) {
    return null;
  }

  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    if (
      typeof parsed.orderId === "string" &&
      typeof parsed.customerId === "string" &&
      typeof parsed.orderTotalAmount === "string"
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
}
