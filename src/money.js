export const UNPRICED_LABEL = "Kelishuv";

export function decimalFromUnknown(value) {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().replace(/^\$/, "").replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(raw)) return null;
  return normalizeDecimal(raw);
}

export function isUnpriced(price) {
  return price === null || price === undefined || String(price).trim() === "";
}

export function displayPrice(price, priceDisplay) {
  if (isUnpriced(price)) return UNPRICED_LABEL;
  if (priceDisplay && String(priceDisplay).trim()) return String(priceDisplay);
  return formatPriceDisplay(price);
}

export function normalizeDecimal(raw) {
  const [whole, frac = ""] = String(raw).split(".");
  const trimmedWhole = whole.replace(/^0+(?=\d)/, "") || "0";
  if (!frac) return trimmedWhole;
  const trimmedFrac = frac.replace(/0+$/, "");
  return trimmedFrac ? `${trimmedWhole}.${trimmedFrac}` : trimmedWhole;
}

export function formatPriceDisplay(decimal) {
  return `$${normalizeDecimal(decimal)}`;
}

export function applyBulk(price, mode, amount) {
  const current = Number(price);
  const delta = Number(amount);
  let next = current;
  if (mode === "add") next = current + delta;
  if (mode === "subtract") next = current - delta;
  if (mode === "percent") next = current * (1 + delta / 100);
  if (!Number.isFinite(next) || next < 0.01) next = 0.01;
  const rounded = Math.round(next * 1000) / 1000;
  return normalizeDecimal(rounded.toFixed(3));
}

export function exactFromDisplay(display, fallback) {
  if (display && String(display).trim()) {
    return normalizeDecimal(String(display).trim().replace(/^\$/, ""));
  }
  if (fallback === null || fallback === undefined || fallback === "") return null;
  return normalizeDecimal(String(fallback));
}
