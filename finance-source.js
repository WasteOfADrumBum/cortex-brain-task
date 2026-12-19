// Where Finances and Home get money numbers: the J&M P&L Google Sheet (its id from /api/files), exported from
// Drive as .xlsx with this browser's read-only sign-in and read by src/xlsx-lite.js and src/finance-sheet.js.
// Nothing is sent to the Cortex server or kept in storage; each page load reads the sheet fresh. /demo uses sample data.
import { readXlsx } from "/src/xlsx-lite.js";
import { parseWorkbook, TABS } from "/src/finance-sheet.js";

let pending = null; // one read per page, shared by everything that asks

/** @returns {Promise<{ result: import("./src/types").SheetFinanceResult } | { message: string }>} */
export function loadSheetFinance({ fresh = false } = {}) {
  if (fresh) pending = null;
  return (pending ||= read().catch((e) => { pending = null; return { message: e.message }; }));
}

async function read() {
  if (Demo.on) return { result: (await Demo.data()).finances(new Date()) };
  if (!Drive.linked()) return { message: "Sign in with Google to read the J&M P&L sheet." };
  const file = await Drive.privateId("financeSheet", "The J&M P&L sheet");
  if (!file.id) return { message: file.message };
  const id = file.id;
  let info, bytes;
  // Tab ids for links (Sheets API); optional, so a failure here never stops the page: links then open the sheet.
  const gids = Drive.sheetTabs ? Drive.sheetTabs(id).catch(() => null) : Promise.resolve(null);
  try {
    [info, bytes] = await Promise.all([Drive.sheetInfo(id), Drive.exportXlsx(id)]);
  } catch (e) {
    if (e.status === 404 || e.status === 403) return { message: "Cortex can't open the J&M P&L sheet with this Google account. Sign in with the account that owns the sheet, or share the sheet with it." };
    return { message: `Couldn't read the J&M P&L sheet: ${e.message}` };
  }
  let tabs;
  try { tabs = await readXlsx(bytes, TABS); } catch { return { message: "The J&M P&L sheet came back in a form Cortex couldn't read." }; }
  const finance = parseWorkbook(tabs);
  const tabIds = (await gids) || {};
  return { result: { finance, gids: tabIds, modifiedTime: info.modifiedTime || null, url: `https://docs.google.com/spreadsheets/d/${id}/edit`, name: info.name || "J&M P&L" } };
}
