# Finances: how each number is worked out

The Finances tab reads the J&M P&L Google Sheet in the browser (read-only Drive sign-in, exported as .xlsx) and never
sends the numbers to the Cortex server. `src/finance-sheet.js` reads the tabs; `src/finance-model.js` holds every money
rule, with the account, net worth, budget, subscription, paycheck and payoff views in `src/finance-insights.js`;
`finances.js` only draws. This page is the map from each figure to its source. It contains no amounts.

## Ground rules

- **Plan versus actual.** The sheet is a budget. Actual figures appear only where Dashboard Data records a complete
  month (take-home, needs, wants and savings for one month). Until then the "Actual" row says unavailable.
- **Status on every figure.** Recorded plan, Estimate, Confirmed, Unknown or Conflict, as a word and a shape.
- **Unknown is not zero.** A blank or "-" amount is unknown and listed as missing. A confirmed zero must be typed as 0.
- **Dates.** A Drive edit time or bank sync time is never shown as a balance date. "Note mentions" dates come from
  the note text (latest date not in the future) and are labelled as such. Estimate Inputs' report date is labelled
  "report date, not a bank balance date".
- **Transfers.** Money moved between owned accounts is not spending. The spending allowance counts once, as wants;
  bills paid from the allowance account are inside it and not counted again.
- **Cards.** Purchases are counted where they're bought; card minimums are required debt. A full card repayment is
  never added on top of the purchases it pays for.
- **Parent-paid bills** (payment account names a parent, or the note says paid by parents) are shown but not counted
  in household commitments.
- **Payroll 401(k)** is shown on its own; it comes out before take-home pay, so it is not in the take-home savings rate.
- **Emergency cash** excludes the bills reserve, children's savings and retirement.
- **Precision.** Calculations keep full precision; only the page rounds.

## Figures

| Figure | Source (tab) | How | Limits |
|---|---|---|---|
| Take-home a month | Joshua Income, rows with "Include in Baseline? Yes" | Net monthly (annual ÷ 12) | Planning estimate; bonuses and partner scenarios excluded and listed |
| Monthly commitments | Recurring Expenses (active rows), Debt & Loans (recurring payments), Occasional Costs (reserves with amounts) | Monthly column, or amount × times a year ÷ 12 | Leaves out parent-paid and inside-allowance bills; blank reserves are unknown |
| Sheet estimates added | Estimate Inputs: central groceries monthly, fuel monthly estimate, estimated additional debt payments | Added only when the plan has nothing for them; a Dashboard Data override replaces the card estimate | Estimates, not measured spending |
| Unallocated in recorded plan | The above | Take-home − needs and required debt − wants − take-home savings | Renamed "Unallocated" only when nothing is missing. Never "safe to spend": there is no dated cash balance or unpaid-bills list |
| Savings from take-home | Joshua Income routing rows marked "Counts as Savings? Yes" | Monthly equivalents | Payroll 401(k) separate (Savings tab) |
| Emergency coverage | Dashboard Data overrides first; else Estimate Inputs: savings available in base scenario, estimated essential costs, job-loss essential cost estimate, bills reserve balance | Cash ÷ essentials; job-loss case uses job-loss essentials (with replacement insurance) | Confirmed only with designated cash, confirmed essentials and an as-of date |
| Savings buckets | Savings tab accounts (purpose and type), Dashboard Data designated emergency cash, Estimate Inputs verified retirement statement and date | Grouped by purpose | Bank balance dates aren't recorded |
| Debt | Debt & Loans; mortgage APR and principal estimate from Estimate Inputs | As recorded | No card payoff forecasts while minimums and APRs are missing |
| Mortgage payoff | The mortgage balance and its note's date, the APR, and the payment split written in the mortgage note as "principal $X + interest $Y" (or the payment minus "escrow $Z") | Month-by-month amortization at the APR with that principal + interest amount; also +$100 and +$250 a month. Checked against the note's "maturity" date | No forecast without balance, APR and the split. An estimate, not a lender payoff quote |
| Card interest | Debt & Loans card balance and APR | Balance × APR ÷ 12, if the balance is carried | Only where both are recorded |
| Accounts | Savings accounts table; everyday accounts that only the Savings balance note gives a balance for (spending or checking names it doesn't already list); the separate cash snapshot (owner from its title); the dated retirement statement; the home value on the latest Net Worth History record; mortgage, open cards and device payoffs | Grouped Cash, Retirement, Property, Kids' savings, Credit cards, Loans. Owner from the account name only (a person the sheet names, Joint, or not recorded) | Each balance keeps its own date (note, statement, received or record date) and age; over 30 days is marked Old. Totals add snapshots from different dates; kids' savings aren't counted |
| Cash on hand | The Cash group above | Sum of its balances, bills reserve included and said so | Snapshots, not live balances |
| Net worth | Net Worth History | The latest record, its change from the record before, and its parts | Records cover different accounts; long gaps have no data |
| Tracked bills, month against month | Bill Trends monthly actuals | The latest month with any payment against the month before, compared only for services paid in both; a typical month is the average of up to 12 months with every service recorded | Only the services Bill Trends tracks, not all spending |
| Plan against paid | Bill Trends service matched by name to exactly one active bill on Recurring Expenses | Plan amount against the last complete month paid and the average of up to six recorded months; flagged when the average runs over plan by more than $10 and 10% | A service matching no bill, or several, has no plan figure |
| Budget: fixed, flexible, non-monthly | Recurring Expenses (household-paid), Debt & Loans, Occasional Costs, Estimate Inputs | Fixed: monthly bills and required debt. Flexible: the spending allowance plus the sheet's groceries and fuel estimates. Non-monthly: yearly and quarterly bills as a monthly set-aside, plus irregular reserves | A plan, not purchases. Blank reserves are unknown |
| Subscriptions | Active bills in subscription, software, streaming and membership categories | Monthly and yearly cost, next date, renewal method; yearly renewals in the next 45 days; "Will Not Renew" listed as set to end; a possible duplicate shares a distinctive word in the same category | A possible duplicate is a prompt to check, not a finding |
| Bills by paycheck | Paydays from the dated paystub; due dates of household bills, debt and cards; the bills-reserve deposit from the direct deposit routing | Each window runs from a payday to the day before the next, with bills due, the predicted paycheck and what's left after bills | "Left after bills" is before groceries, fuel, savings and other spending; not cash |
| Credit score | Optional "Credit score" and "Credit score date" rows on Estimate Inputs or Dashboard Data | Shown when the value is 300 to 850 | Listed as missing until the rows exist |
| Timeline | Due dates in Recurring Expenses and Debt & Loans; paydays from the dated paystub on Joshua Paycheck History, every pay period | Next 31 days | Due dates and predictions, not payments; the sheet doesn't record paid status |
| Upcoming bills | Due dates in Recurring Expenses (active rows) and Debt & Loans (recurring payments and cards that aren't paid off) | The next due date of each, up to 60 days ahead, soonest first; anything due in 3 days or less is marked "Due in N days". The household total leaves out parent-paid bills | A card's minimum isn't recorded, so its amount is unknown. Bills with a blank, "TBD" or passed one-time date are listed under "No usable due date", never given a made-up date. The sheet doesn't record paid status |
| What if I buy it? | The model above: take-home, unallocated (recorded and after sheet estimates), savings from take-home, emergency cash and essentials | One time: comes out of the cash counted for emergencies; shows cash, both runways, share of a month's take-home and how long the unallocated amount would take to refill it. Every month: comes out of what's unallocated, or out of the savings transfers (then the savings rate drops); a need also raises the essentials the runways divide by | Works out numbers in the browser only; nothing is saved and the sheet isn't changed. The sheet has no savings goals, so only the 3 and 6 month runway marks are checked. Unknown inputs give unknown results |
| Dated prices | A bill's note, strict form only: `Nov-Dec 2026 $95.00; Jan-Dec 2027 $60.00` | The covering period's price applies in that month; overlapping different prices are a conflict | Anything looser is ignored |
| Trends | Bill Trends monthly actuals, salary rate history, Net Worth History records | Blank months are gaps, not zeros; the current month is partial | Net worth records are separate points with different scopes |
| Needs attention | All of the above | Missing amounts or dates, conflicting sources, undated balances, unresolved one-time costs, missing debt payments, price changes and renewals, open questions on Estimate Inputs | Each item links to its tab and row |

Tab links use the Sheets API for tab ids when it is enabled for the Google project; otherwise they open the sheet
without jumping to the tab. The sheet's id is the `CORTEX_FINANCE_SHEET_ID` setting in Vercel, served by `/api/files`. Tab names are in `TAB_NAMES` in `src/finance-sheet.js`.
