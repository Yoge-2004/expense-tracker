/**
 * @module features/import-template-plugin
 * @description Mounts the 1-click Excel/CSV import template download action next to `#actImportExp`.
 * @exports mountImportTemplateButton
 */

/**
 * Inserts and wires the CSV/Excel import template download button if absent.
 *
 * @param {object} deps
 * @param {object} deps.toast ToastService instance
 */
export function mountImportTemplateButton({ toast }) {
  const impBtn = document.getElementById("actImportExp");
  if (!impBtn || document.getElementById("downloadImportTemplateBtn")) return;
  const tplBtn = document.createElement("button");
  tplBtn.type = "button";
  tplBtn.id = "downloadImportTemplateBtn";
  tplBtn.className = impBtn.className || "menu-item";
  tplBtn.style.textAlign = "left";
  tplBtn.style.justifyContent = "flex-start";
  tplBtn.textContent = "Import Template";
  tplBtn.setAttribute("data-tooltip", "Download ready-to-fill Excel/CSV import template");
  impBtn.after(tplBtn);
  tplBtn.addEventListener("click", () => {
    const today = new Date().toISOString().slice(0, 10);
    const csv = "\uFEFFDate,Category,Amount,Description,Recurring\n"
      + `${today},FOOD,450.00,Swiggy Dinner,NO\n`
      + `${today},BILLS,1499.00,Fiber Broadband,YES\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "expense-tracker-import-template.csv";
    a.click();
    toast.show("Downloaded Excel/CSV import template");
  });
}
