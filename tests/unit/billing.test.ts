import { afterEach, describe, expect, it } from "vitest";

import {
  ADVANCED_PLAN_KEY,
  BILLING_PLANS,
  FREE_PLAN_KEY,
  PREMIUM_PLAN_KEY,
  UNLIMITED_PLAN_KEY,
  calculatePlanOverageOrderCount,
  calculatePlanProjectedChargeUsd,
  calculatePlanUsageChargeUsd,
  findCheapestPlan,
  findRecommendedPlanChange,
  getBillingPlan,
  getBillingTestIncludedOrderOverride,
  getEffectiveBillingPlan,
  isBillingPlanKey,
  type BillingPlanKey,
} from "../../app/lib/billing";

const BILLING_ENV_KEYS = [
  "SHOPIFY_BILLING_TEST_MODE",
  "SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE",
  "SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_FREE",
  "SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_ADVANCED",
  "SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_PREMIUM",
] as const;

const originalBillingEnv = Object.fromEntries(
  BILLING_ENV_KEYS.map((key) => [key, process.env[key]]),
);

function clearBillingEnv() {
  for (const key of BILLING_ENV_KEYS) {
    delete process.env[key];
  }
}

afterEach(() => {
  clearBillingEnv();

  for (const key of BILLING_ENV_KEYS) {
    const value = originalBillingEnv[key];
    if (value !== undefined) {
      process.env[key] = value;
    }
  }
});

describe("billing plan lookup and test overrides", () => {
  it("recognizes only configured plan keys", () => {
    expect(isBillingPlanKey(FREE_PLAN_KEY)).toBe(true);
    expect(isBillingPlanKey("not-a-plan")).toBe(false);
  });

  it("returns every configured plan", () => {
    clearBillingEnv();

    for (const plan of BILLING_PLANS) {
      expect(getBillingPlan(plan.key)).toEqual(plan);
    }
  });

  it("rejects an unknown plan key", () => {
    expect(() => getBillingPlan("missing" as BillingPlanKey)).toThrow(
      "Unknown billing plan: missing",
    );
  });

  it("disables all test overrides explicitly", () => {
    process.env.SHOPIFY_BILLING_TEST_MODE = "false";
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_FREE = "2";

    expect(getBillingTestIncludedOrderOverride(FREE_PLAN_KEY)).toBeNull();
  });

  it("prefers a plan-specific override", () => {
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE = "9";
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_FREE = "2";

    expect(getBillingTestIncludedOrderOverride(FREE_PLAN_KEY)).toBe(2);
  });

  it("falls back to the shared override", () => {
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_FREE = "invalid";
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE = "7";

    expect(getBillingTestIncludedOrderOverride(FREE_PLAN_KEY)).toBe(7);
    expect(getBillingTestIncludedOrderOverride(UNLIMITED_PLAN_KEY)).toBe(7);
  });

  it.each([undefined, "", "invalid", "-1"])(
    "ignores an invalid shared override: %s",
    (override) => {
      clearBillingEnv();
      if (override !== undefined) {
        process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE = override;
      }

      expect(getBillingTestIncludedOrderOverride(ADVANCED_PLAN_KEY)).toBeNull();
    },
  );

  it("applies a valid override only to a limited plan", () => {
    process.env.SHOPIFY_BILLING_TEST_INCLUDED_ORDERS_OVERRIDE_FREE = "0";
    const free = BILLING_PLANS.find((plan) => plan.key === FREE_PLAN_KEY)!;
    const unlimited = BILLING_PLANS.find(
      (plan) => plan.key === UNLIMITED_PLAN_KEY,
    )!;

    expect(getEffectiveBillingPlan(free)).toEqual({
      ...free,
      includedMonthlyOrders: 0,
    });
    expect(getEffectiveBillingPlan(unlimited)).toBe(unlimited);
  });
});

describe("billing calculations", () => {
  it.each([
    { count: Number.NaN, expected: 0 },
    { count: -1, expected: 0 },
    { count: 100.9, expected: 0 },
    { count: 101.9, expected: 1 },
  ])("normalizes order count $count", ({ count, expected }) => {
    clearBillingEnv();
    expect(calculatePlanOverageOrderCount(getBillingPlan(FREE_PLAN_KEY), count)).toBe(
      expected,
    );
  });

  it("never charges overage for the unlimited plan", () => {
    const unlimited = getBillingPlan(UNLIMITED_PLAN_KEY);

    expect(calculatePlanOverageOrderCount(unlimited, 1_000_000)).toBe(0);
    expect(calculatePlanUsageChargeUsd(unlimited, 1_000_000)).toBe(0);
  });

  it("rounds usage charges to cents and caps them", () => {
    const freePlan = getBillingPlan(FREE_PLAN_KEY);
    if (freePlan.isUnlimited) {
      throw new Error("The free plan must have limited usage pricing.");
    }

    const fractionalPricePlan = {
      ...freePlan,
      overageUnitPriceUsd: 0.105,
    };

    expect(calculatePlanUsageChargeUsd(fractionalPricePlan, 101)).toBe(0.11);
    expect(calculatePlanUsageChargeUsd(getBillingPlan(FREE_PLAN_KEY), 10_000)).toBe(
      100,
    );
  });

  it("adds the monthly price and rounds the projected charge", () => {
    const fractionalPricePlan = {
      ...getBillingPlan(ADVANCED_PLAN_KEY),
      monthlyPriceUsd: 9.004,
    };

    expect(calculatePlanProjectedChargeUsd(fractionalPricePlan, 501)).toBe(9.1);
  });

  it("finds the cheapest plan and resolves equal prices by sort order", () => {
    expect(findCheapestPlan(0).key).toBe(FREE_PLAN_KEY);
    expect(findCheapestPlan(190).key).toBe(FREE_PLAN_KEY);
    expect(findCheapestPlan(1_000).key).toBe(PREMIUM_PLAN_KEY);
    expect(findCheapestPlan(10_000).key).toBe(UNLIMITED_PLAN_KEY);
  });
});

describe("billing plan recommendations", () => {
  it("does not recommend without a current plan", () => {
    expect(
      findRecommendedPlanChange({
        currentPlanKey: null,
        projectedMonthlyOrderCount: 1_000,
      }),
    ).toBeNull();
  });

  it("does not recommend when the current plan is already cheapest", () => {
    expect(
      findRecommendedPlanChange({
        currentPlanKey: FREE_PLAN_KEY,
        projectedMonthlyOrderCount: 0,
      }),
    ).toBeNull();
  });

  it("recommends an upgrade when it lowers the projected total", () => {
    const recommendation = findRecommendedPlanChange({
      currentPlanKey: FREE_PLAN_KEY,
      projectedMonthlyOrderCount: 1_000,
    });

    expect(recommendation).toMatchObject({
      plan: { key: PREMIUM_PLAN_KEY },
      currentPlan: { key: FREE_PLAN_KEY },
      direction: "upgrade",
      projectedSavingsUsd: 71,
      currentPlanProjectedChargeUsd: 90,
      recommendedPlanProjectedChargeUsd: 19,
    });
  });

  it("recommends a downgrade and resolves equal candidates by sort order", () => {
    const recommendation = findRecommendedPlanChange({
      currentPlanKey: UNLIMITED_PLAN_KEY,
      projectedMonthlyOrderCount: 190,
    });

    expect(recommendation).toMatchObject({
      plan: { key: FREE_PLAN_KEY },
      currentPlan: { key: UNLIMITED_PLAN_KEY },
      direction: "downgrade",
      projectedSavingsUsd: 30,
      currentPlanProjectedChargeUsd: 39,
      recommendedPlanProjectedChargeUsd: 9,
    });
  });
});
