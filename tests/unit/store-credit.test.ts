import { describe, expect, it } from "vitest";

import {
  DEFAULT_MANUAL_GRANT_FORM,
  MANUAL_GRANT_MAX_AMOUNT,
  buildManualGrantFormValues,
  validateManualGrantForm,
} from "../../app/lib/store-credit";

describe("buildManualGrantFormValues", () => {
  it("returns defaults when no overrides are supplied", () => {
    expect(buildManualGrantFormValues()).toEqual(DEFAULT_MANUAL_GRANT_FORM);
  });

  it("trims text overrides and preserves the notification choice", () => {
    expect(
      buildManualGrantFormValues({
        customerEmail: "  customer@example.com  ",
        amount: " 250 ",
        expiresInDays: " 30 ",
        notifyCustomer: true,
        reason: "  service recovery  ",
      }),
    ).toEqual({
      customerEmail: "customer@example.com",
      amount: "250",
      expiresInDays: "30",
      notifyCustomer: true,
      reason: "service recovery",
    });
  });
});

describe("validateManualGrantForm", () => {
  const validValues = buildManualGrantFormValues({
    customerEmail: "customer@example.com",
    amount: "100",
    expiresInDays: "365",
    reason: "test grant",
  });

  it("accepts a valid form", () => {
    expect(validateManualGrantForm(validValues)).toEqual({});
  });

  it("requires a non-whitespace customer email", () => {
    expect(
      validateManualGrantForm({ ...validValues, customerEmail: "   " }),
    ).toMatchObject({
      customerEmail: "顧客メールアドレスを入力してください。",
    });
  });

  it.each(["not-a-number", "0", "-1"])(
    "rejects a non-positive finite amount: %s",
    (amount) => {
      expect(validateManualGrantForm({ ...validValues, amount })).toMatchObject({
        amount: "付与額は 0 より大きい数値で入力してください。",
      });
    },
  );

  it("enforces the maximum grant amount", () => {
    expect(
      validateManualGrantForm({
        ...validValues,
        amount: String(MANUAL_GRANT_MAX_AMOUNT + 1),
      }),
    ).toMatchObject({
      amount: `付与額は 1 回あたり ${MANUAL_GRANT_MAX_AMOUNT.toLocaleString("ja-JP")} までです。`,
    });
  });

  it.each(["1.5", "0", "3651"])(
    "requires expiry days to be an integer from 1 through 3650: %s",
    (expiresInDays) => {
      expect(
        validateManualGrantForm({ ...validValues, expiresInDays }),
      ).toMatchObject({
        expiresInDays: "有効期限日数は 1 から 3650 の整数で入力してください。",
      });
    },
  );

  it("limits the reason to 200 characters", () => {
    expect(
      validateManualGrantForm({ ...validValues, reason: "a".repeat(201) }),
    ).toMatchObject({
      reason: "理由メモは 200 文字以内で入力してください。",
    });
  });
});
