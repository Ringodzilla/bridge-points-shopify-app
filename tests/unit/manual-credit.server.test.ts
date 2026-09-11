import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany, create } = vi.hoisted(() => ({
  findMany: vi.fn(),
  create: vi.fn(),
}));

vi.mock("../../app/db.server", () => ({
  default: { manualGrantLog: { findMany, create } },
}));
vi.mock("../../app/shopify.server", () => ({ unauthenticated: {} }));
vi.mock("../../app/lib/billing.server", () => ({
  recordProcessedOrderUsageCharge: vi.fn(),
}));

import {
  issueManualStoreCredit,
  issueManualStoreCreditByCustomerId,
} from "../../app/lib/store-credit.server";

const customer = {
  id: "gid://shopify/Customer/123",
  displayName: "Test Customer",
  defaultEmailAddress: { emailAddress: "customer@example.com" },
};
const transaction = {
  id: "gid://shopify/StoreCreditAccountCreditTransaction/456",
  amount: { amount: "100", currencyCode: "JPY" },
  createdAt: "2026-09-11T00:00:00.000Z",
  expiresAt: "2027-09-11T23:59:59.999Z",
  account: {
    id: "gid://shopify/StoreCreditAccount/789",
    balance: { amount: "1000", currencyCode: "JPY" },
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  findMany.mockResolvedValue([]);
  create.mockResolvedValue({});
});

describe.each(["email", "id"] as const)("manual credit by %s", (entry) => {
  function setup(amount = "100") {
    const graphql = vi.fn().mockResolvedValue(
      Response.json({
        data: {
          storeCreditAccountCredit: {
            storeCreditAccountTransaction: transaction,
            userErrors: [],
          },
        },
      }),
    );
    if (entry === "email") {
      graphql.mockResolvedValueOnce(
        Response.json({ data: { customers: { nodes: [customer] } } }),
      );
    }
    const request = {
      admin: { graphql },
      shop: "test.myshopify.com",
      actor: { staffUserId: "42", staffEmail: "staff@example.com" },
      amount,
      currencyCode: "JPY",
      expiresInDays: 365,
      notifyCustomer: false,
      reason: "service recovery",
    };
    return {
      graphql,
      run: () =>
        entry === "email"
          ? issueManualStoreCredit({
              ...request,
              customerEmail: "CUSTOMER@example.com",
            })
          : issueManualStoreCreditByCustomerId({
              ...request,
              customerId: customer.id,
            }),
    };
  }

  it("checks the limit, credits the account, then records the staff and transaction", async () => {
    const { graphql, run } = setup();
    const result = await run();
    expect(result).toEqual({
      customer:
        entry === "email"
          ? customer
          : {
              id: customer.id,
              displayName: null,
              defaultEmailAddress: null,
            },
      transaction,
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        shop: "test.myshopify.com",
        customerId: customer.id,
        createdAt: { gte: expect.any(Date), lt: expect.any(Date) },
      },
      select: { amount: true },
    });
    expect(graphql).toHaveBeenLastCalledWith(
      expect.stringContaining("mutation BridgePointsManualCredit"),
      {
        variables: {
          id: customer.id,
          creditInput: {
            creditAmount: { amount: "100", currencyCode: "JPY" },
            expiresAt: expect.any(String),
          },
        },
      },
    );
    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: {
        shop: "test.myshopify.com",
        customerId: customer.id,
        customerEmail: entry === "email" ? "customer@example.com" : "unknown",
        customerDisplayName: entry === "email" ? customer.displayName : null,
        staffUserId: "42",
        staffEmail: "staff@example.com",
        amount: "100",
        currencyCode: "JPY",
        expiresAt: new Date(transaction.expiresAt),
        notifyCustomer: false,
        reason: "service recovery",
        storeCreditAccountId: transaction.account.id,
        storeCreditTxnId: transaction.id,
        balanceAfterAmount: "1000",
      },
    });
    const creditCallOrder = graphql.mock.invocationCallOrder.at(-1)!;
    expect(findMany.mock.invocationCallOrder[0]).toBeLessThan(creditCallOrder);
    expect(create.mock.invocationCallOrder[0]).toBeGreaterThan(creditCallOrder);
  });

  it.each([
    ["0", [], "付与額は 0 より大きい数値"],
    ["10001", [], "1 回あたり 10,000pt"],
    ["100", [{ amount: "10000" }, { amount: "9950" }], "残り付与可能額は 50pt"],
  ])(
    "does not credit or log when the amount %s exceeds a limit",
    async (amount, logs, message) => {
      findMany.mockResolvedValue(logs);
      const { graphql, run } = setup(amount);
      await expect(run()).rejects.toThrow(message);
      expect(graphql).toHaveBeenCalledTimes(entry === "email" ? 1 : 0);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("accepts the exact per-grant and daily limits", async () => {
    findMany.mockResolvedValue([{ amount: "10000" }]);
    const { run } = setup("10000");
    await expect(run()).resolves.toHaveProperty(
      "transaction.id",
      transaction.id,
    );
    expect(create).toHaveBeenCalledOnce();
  });

  it.each([
    [{ errors: [{ message: "Access denied" }] }, 200, "Access denied"],
    [{}, 503, "HTTP 503"],
    [
      {
        data: {
          storeCreditAccountCredit: {
            userErrors: [{ message: "Invalid currency" }],
          },
        },
      },
      200,
      "Invalid currency",
    ],
    [
      { data: { storeCreditAccountCredit: { userErrors: [] } } },
      200,
      "作成結果を取得できません",
    ],
  ])(
    "does not log an unsuccessful Shopify response: %j",
    async (body, status, message) => {
      const { graphql, run } = setup();
      graphql.mockResolvedValue(Response.json(body, { status }));
      await expect(run()).rejects.toThrow(message);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("propagates log failures without issuing a second credit", async () => {
    create.mockRejectedValue(new Error("database unavailable"));
    const { graphql, run } = setup();
    await expect(run()).rejects.toThrow("database unavailable");
    expect(graphql).toHaveBeenCalledTimes(entry === "email" ? 2 : 1);
  });
});

it("does not issue credit when an email lookup has no exact match", async () => {
  const graphql = vi
    .fn()
    .mockResolvedValue(
      Response.json({ data: { customers: { nodes: [customer] } } }),
    );
  await expect(
    issueManualStoreCredit({
      admin: { graphql },
      shop: "test.myshopify.com",
      actor: { staffUserId: "42", staffEmail: "staff@example.com" },
      customerEmail: "different@example.com",
      amount: "100",
      currencyCode: "JPY",
      expiresInDays: 365,
      notifyCustomer: false,
      reason: "test",
    }),
  ).rejects.toThrow("該当する顧客が見つかりません。");
  expect(graphql).toHaveBeenCalledOnce();
  expect(findMany).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});
