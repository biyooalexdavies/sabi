const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW", "VND", "XOF", "XAF"]);
const THREE_DECIMAL_CURRENCIES = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: "₦",
  USD: "$",
  GBP: "£",
  EUR: "€",
};

/**
 * Returns the number of minor-unit decimal places for an ISO 4217 currency code.
 */
export function getCurrencyMinorExponent(currency = "NGN"): number {
  const code = currency.trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

/**
 * Converts a major currency amount (e.g. 3000 NGN or 12.50 USD) into smallest integer units (kobo/cents).
 */
export function toMinorUnits(majorAmount: number, currency = "NGN"): number {
  const factor = 10 ** getCurrencyMinorExponent(currency);
  return Math.round((majorAmount + Number.EPSILON) * factor);
}

/**
 * Converts a smallest-unit integer (kobo/cents) back into major currency units for display or gateway calls.
 */
export function toMajorUnits(minorAmount: number, currency = "NGN"): number {
  const factor = 10 ** getCurrencyMinorExponent(currency);
  return minorAmount / factor;
}

/**
 * Formats an integer minor-unit amount for UI labels (e.g. 300000 NGN -> ₦3,000, 1250 USD -> $12.50).
 */
export function formatMinorCurrency(minorAmount: number, currency = "NGN"): string {
  const code = currency.trim().toUpperCase();
  const exponent = getCurrencyMinorExponent(code);
  const factor = 10 ** exponent;
  const major = minorAmount / factor;
  const hasFraction = exponent > 0 && minorAmount % factor !== 0;
  const formattedNumber = major.toLocaleString("en-NG", {
    minimumFractionDigits: hasFraction ? exponent : 0,
    maximumFractionDigits: exponent,
  });
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code} `;
  return `${symbol}${formattedNumber}`;
}

/**
 * Formats an integer minor-unit amount with its ISO currency code for email receipts.
 */
export function formatMinorIso(minorAmount: number, currency = "NGN"): string {
  const code = currency.trim().toUpperCase();
  const exponent = getCurrencyMinorExponent(code);
  const factor = 10 ** exponent;
  const major = minorAmount / factor;
  const hasFraction = exponent > 0 && minorAmount % factor !== 0;
  const formattedNumber = major.toLocaleString("en-NG", {
    minimumFractionDigits: hasFraction ? exponent : 0,
    maximumFractionDigits: exponent,
  });
  return `${code} ${formattedNumber}`;
}
