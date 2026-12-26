/**
 * @module core/icons
 * @description Bespoke Luxury SVG Icon Library & Multi-Color Category Map
 * @exports UI_ICONS
 * @exports getCategoryMeta
 */
const svg = (paths, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const UI_ICONS = {
  all:       svg(`<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>`, 16),
  overview:  svg(`<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>`, 16),
  analytics: svg(`<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>`, 16),
  planning:  svg(`<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>`, 16),
  split:     svg(`<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.17-2.83L3 3"/><path d="m15 9 6-6"/>`, 13),
  edit:      svg(`<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>`, 13),
  trash:     svg(`<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>`, 13),
  deposit:   svg(`<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>`, 13),
  check:     svg(`<path d="M20 6 9 17l-5-5"/>`, 13),
  target:    svg(`<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>`, 16),
  handshake: svg(`<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>`, 16),
  repeat:    svg(`<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>`, 15),
};

const CATEGORY_CATALOG = {
  FOOD:          { color: "#d47551", bg: "rgba(212, 117, 81, 0.16)",  icon: svg(`<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>`) },
  DINING:        { color: "#d47551", bg: "rgba(212, 117, 81, 0.16)",  icon: svg(`<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/>`) },
  GROCERIES:     { color: "#7fa86d", bg: "rgba(127, 168, 109, 0.16)", icon: svg(`<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`) },
  TRANSPORT:     { color: "#3d8ea6", bg: "rgba(61, 142, 166, 0.16)",  icon: svg(`<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>`) },
  TRAVEL:        { color: "#4e7fb8", bg: "rgba(78, 127, 184, 0.16)",  icon: svg(`<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>`) },
  UTILITIES:     { color: "#cfa15a", bg: "rgba(207, 161, 90, 0.16)",  icon: svg(`<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`) },
  RENT:          { color: "#b58e58", bg: "rgba(181, 142, 88, 0.16)",  icon: svg(`<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`) },
  SHOPPING:      { color: "#b86b86", bg: "rgba(184, 107, 134, 0.16)", icon: svg(`<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`) },
  ENTERTAINMENT: { color: "#7e78b8", bg: "rgba(126, 120, 184, 0.16)", icon: svg(`<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>`) },
  HEALTH:        { color: "#4da38b", bg: "rgba(77, 163, 139, 0.16)",  icon: svg(`<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>`) },
  EDUCATION:     { color: "#5c80bc", bg: "rgba(92, 128, 188, 0.16)",  icon: svg(`<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>`) },
  SALARY:        { color: "#5fa36c", bg: "rgba(95, 163, 108, 0.16)",  icon: svg(`<rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>`) },
  FREELANCE:     { color: "#3d9e9a", bg: "rgba(61, 158, 154, 0.16)",  icon: svg(`<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>`) },
  INVESTMENT:    { color: "#c9a66b", bg: "rgba(201, 166, 107, 0.18)", icon: svg(`<path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/>`) },
  CUSTODY:       { color: "#d49b4b", bg: "rgba(212, 155, 75, 0.16)",  icon: svg(`<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>`) },
  INCOME:        { color: "#5fa36c", bg: "rgba(95, 163, 108, 0.16)",  icon: svg(`<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>`) },
  GENERAL:       { color: "#8c9aa0", bg: "rgba(140, 154, 160, 0.16)", icon: svg(`<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>`) },
};

/**
 * Resolves the icon glyph, accent color, and display metadata for an expense or income category.
 *
 * @param {string} category - Category name or slug.
 * @param {string} [description=""] - Optional transaction description used for smart icon fallback.
 * @param {boolean} [isIncome=false] - Whether the transaction is an income entry.
 * @returns {{icon: string, color: string, label: string}} Category visual metadata.
 */
export function getCategoryMeta(category, description = "", isIncome = false) {
  const key = String(category || "").toUpperCase().trim();
  const txt = `${key} ${description}`.toUpperCase();
  if (CATEGORY_CATALOG[key]) return CATEGORY_CATALOG[key];
  if (isIncome) {
    if (txt.includes("SALARY") || txt.includes("PAYROLL")) return CATEGORY_CATALOG.SALARY;
    if (txt.includes("FREELANCE") || txt.includes("CONSULT")) return CATEGORY_CATALOG.FREELANCE;
    if (txt.includes("DIVIDEND") || txt.includes("STOCK") || txt.includes("INVEST")) return CATEGORY_CATALOG.INVESTMENT;
    return CATEGORY_CATALOG.INCOME;
  }
  if (txt.includes("COFFEE") || txt.includes("CAFE") || txt.includes("TEA")) return CATEGORY_CATALOG.DINING;
  if (txt.includes("GROCER") || txt.includes("MART")) return CATEGORY_CATALOG.GROCERIES;
  if (txt.includes("FLIGHT") || txt.includes("HOTEL") || txt.includes("TRIP")) return CATEGORY_CATALOG.TRAVEL;
  if (txt.includes("RENT") || txt.includes("HOUSE")) return CATEGORY_CATALOG.RENT;
  if (txt.includes("NETFLIX") || txt.includes("MOVIE") || txt.includes("SPOTIFY")) return CATEGORY_CATALOG.ENTERTAINMENT;
  if (txt.includes("PHARM") || txt.includes("DOCTOR") || txt.includes("GYM")) return CATEGORY_CATALOG.HEALTH;
  if (txt.includes("BOOK") || txt.includes("COURSE")) return CATEGORY_CATALOG.EDUCATION;
  return CATEGORY_CATALOG.GENERAL;
}
