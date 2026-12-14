import { describe, it, expect } from "vitest";
import {
  formatMinorCurrency,
  formatMinorIso,
  getCurrencyMinorExponent,
  toMajorUnits,
  toMinorUnits,
} from "@/server/currency";
import { getSabiPlusPlans } from "@/server/payment-store";

describe("F12 Smallest Currency Unit Conversions", () => {
  it("converts NGN to kobo and USD to cents without floating-point drift", () => {
    expect(getCurrencyMinorExponent("NGN")).toBe(2);
    expect(getCurrencyMinorExponent("USD")).toBe(2);
    expect(getCurrencyMinorExponent("JPY")).toBe(0);
    expect(getCurrencyMinorExponent("KWD")).toBe(3);

    expect(toMinorUnits(3000, "NGN")).toBe(300000);
    expect(toMinorUnits(12000, "NGN")).toBe(1200000);
    expect(toMinorUnits(19.99, "USD")).toBe(1999);
    expect(toMinorUnits(500, "JPY")).toBe(500);

    expect(toMajorUnits(300000, "NGN")).toBe(3000);
    expect(toMajorUnits(1999, "USD")).toBe(19.99);
  });

  it("formats minor units cleanly for UI and email receipts", () => {
    expect(formatMinorCurrency(300000, "NGN")).toBe("₦3,000");
    expect(formatMinorCurrency(300050, "NGN")).toBe("₦3,000.50");
    expect(formatMinorCurrency(1250, "USD")).toBe("$12.50");
    expect(formatMinorIso(1200000, "NGN")).toBe("NGN 12,000");
    expect(formatMinorIso(1999, "USD")).toBe("USD 19.99");
  });

  it("returns Sabi Plus weekly and monthly plan amounts in kobo", () => {
    const plans = getSabiPlusPlans({
      SABI_PLUS_WEEKLY_NGN: "3000",
      SABI_PLUS_MONTHLY_NGN: "12000",
    });
    expect(plans.weekly.amountMinor).toBe(300000);
    expect(plans.weekly.currency).toBe("NGN");
    expect(plans.monthly.amountMinor).toBe(1200000);
    expect(plans.monthly.currency).toBe("NGN");
  });
});
