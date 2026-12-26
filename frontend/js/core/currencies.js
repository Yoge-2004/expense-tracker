/**
 * @module core/currencies
 * @description Complete Global ISO 4217 Currency Catalog (48 Currencies) Matches Spring Boot UserController ISO 4217 3-letter validation (^[A-Za-z]{3}$).
 * @exports CURRENCIES
 * @exports populateCurrencySelect
 */
export const CURRENCIES = [
  { code: "INR", symbol: "₹",   name: "Indian Rupee" },
  { code: "USD", symbol: "$",   name: "US Dollar" },
  { code: "EUR", symbol: "€",   name: "Euro" },
  { code: "GBP", symbol: "£",   name: "British Pound" },
  { code: "AED", symbol: "د.إ", name: "UAE Dirham" },
  { code: "SGD", symbol: "S$",  name: "Singapore Dollar" },
  { code: "JPY", symbol: "¥",   name: "Japanese Yen" },
  { code: "AUD", symbol: "A$",  name: "Australian Dollar" },
  { code: "CAD", symbol: "C$",  name: "Canadian Dollar" },
  { code: "CHF", symbol: "CHF", name: "Swiss Franc" },
  { code: "CNY", symbol: "¥",   name: "Chinese Yuan" },
  { code: "HKD", symbol: "HK$", name: "Hong Kong Dollar" },
  { code: "NZD", symbol: "NZ$", name: "New Zealand Dollar" },
  { code: "SAR", symbol: "﷼",   name: "Saudi Riyal" },
  { code: "QAR", symbol: "﷼",   name: "Qatari Riyal" },
  { code: "KWD", symbol: "د.ك", name: "Kuwaiti Dinar" },
  { code: "BHD", symbol: ".د.ب",name: "Bahraini Dinar" },
  { code: "OMR", symbol: "﷼",   name: "Omani Rial" },
  { code: "KRW", symbol: "₩",   name: "South Korean Won" },
  { code: "TWD", symbol: "NT$", name: "New Taiwan Dollar" },
  { code: "THB", symbol: "฿",   name: "Thai Baht" },
  { code: "MYR", symbol: "RM",  name: "Malaysian Ringgit" },
  { code: "IDR", symbol: "Rp",  name: "Indonesian Rupiah" },
  { code: "PHP", symbol: "₱",   name: "Philippine Peso" },
  { code: "VND", symbol: "₫",   name: "Vietnamese Dong" },
  { code: "LKR", symbol: "Rs",  name: "Sri Lankan Rupee" },
  { code: "BDT", symbol: "৳",   name: "Bangladeshi Taka" },
  { code: "PKR", symbol: "₨",   name: "Pakistani Rupee" },
  { code: "NPR", symbol: "₨",   name: "Nepalese Rupee" },
  { code: "SEK", symbol: "kr",  name: "Swedish Krona" },
  { code: "NOK", symbol: "kr",  name: "Norwegian Krone" },
  { code: "DKK", symbol: "kr",  name: "Danish Krone" },
  { code: "PLN", symbol: "zł",  name: "Polish Zloty" },
  { code: "CZK", symbol: "Kč",  name: "Czech Koruna" },
  { code: "HUF", symbol: "Ft",  name: "Hungarian Forint" },
  { code: "TRY", symbol: "₺",   name: "Turkish Lira" },
  { code: "ILS", symbol: "₪",   name: "Israeli Shekel" },
  { code: "ZAR", symbol: "R",   name: "South African Rand" },
  { code: "EGP", symbol: "E£",  name: "Egyptian Pound" },
  { code: "NGN", symbol: "₦",   name: "Nigerian Naira" },
  { code: "KES", symbol: "KSh", name: "Kenyan Shilling" },
  { code: "BRL", symbol: "R$",  name: "Brazilian Real" },
  { code: "MXN", symbol: "Mex$",name: "Mexican Peso" },
  { code: "ARS", symbol: "AR$", name: "Argentine Peso" },
  { code: "CLP", symbol: "CL$", name: "Chilean Peso" },
  { code: "COP", symbol: "CO$", name: "Colombian Peso" },
  { code: "UAH", symbol: "₴",   name: "Ukrainian Hryvnia" },
  { code: "RUB", symbol: "₽",   name: "Russian Ruble" },
];

/**
 * Populates a `<select>` element with supported ISO-4217 currencies and selects the active code.
 *
 * @param {HTMLSelectElement|null} selectEl - Target `<select>` DOM node.
 * @param {string} [selectedCode="INR"] - ISO currency code to pre-select.
 * @param {boolean} [compact=false] - When `true`, renders compact `"SYMBOL CODE"` labels instead of full names.
 * @returns {void}
 */
export function populateCurrencySelect(selectEl, selectedCode = "INR", compact = false) {
  if (!selectEl) return;
  const cur = (selectedCode || selectEl.value || "INR").toUpperCase();
  selectEl.innerHTML = CURRENCIES.map(c => {
    const label = compact ? `${c.code} (${c.symbol})` : `${c.code} (${c.symbol}) — ${c.name}`;
    return `<option value="${c.code}" ${c.code === cur ? "selected" : ""}>${label}</option>`;
  }).join("");
  selectEl.value = cur;
}
