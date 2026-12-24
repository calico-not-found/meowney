# Architecture

Meowney is one HTML file that people can receive by email and open offline. That decides most of the design: no server, no accounts, no network requests and no runtime libraries. The source is split into modules, and a small build script joins them into `meowney.html`.

## How it fits together

```mermaid
flowchart LR
    typed[Typing and clicks] --> rules
    stored[Saved numbers] --> rules
    imported[Imported plan] --> rules
    stub[Paystub numbers] --> rules
    rules[inputs.js: clean every value] --> plan[One plan object]
    plan --> compute[calculate.js: compute]
    data[tax-data.js] --> compute
    compute --> page[app.js and budget-view.js: draw the page]
    plan --> files[transfer.js: export]
```

Every change makes a new plan object, and the whole page is redrawn from it. Nothing calculated is stored, so results can't get out of step with the inputs.

## Modules

Listed in build order. A module may only import from those above it; the build enforces this.

| File in `src/`                        | Job                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `tax-data.js`                         | Limits, brackets and state rules by year. Data only.                          |
| `calculate.js`                        | `compute(plan)`: contributions, taxes and take-home, all yearly.              |
| `inputs.js`                           | Defaults, and the rules every value must pass.                                |
| `plan.js`                             | Changes to a plan: contributions, filling accounts, paystub, the cat's mood.  |
| `budget.js`                           | Budget categories and the 50/30/20 comparison.                                |
| `insights.js`                         | Savings growth, and Roth compared with traditional.                           |
| `transfer.js`                         | Plan export and import, and spreadsheet export.                               |
| `storage.js`                          | Saves, loads and forgets a plan in this browser, and follows other open tabs. |
| `page.js`, `budget-view.js`, `app.js` | The only code that draws or reads the page.                                   |
| `index.html`, `styles.css`            | Page template and styles.                                                     |

`tools/build.mjs` puts these into `meowney.html`, which is committed so it can be downloaded and sent as is. `npm run lint` fails if it doesn't match the source.

## Order of the calculation

1. **401(k) or 403(b):** employee limit by age, then employer money (a set percent of pay, then the match), then after-tax money. Everything except catch-up shares the yearly total cap. The two plans differ only in the 403(b) 15-year rule: up to $3,000 more, used before the age 50 catch-up and counted in the total cap. It depends on past contributions, so people enter the amount.
2. **Premiums, FSA, then HSA:** taken from the first person's pay.
3. **IRA:** limits depend on income after steps 1 and 2.
4. **Taxes:** federal, Social Security and Medicare, state, and state paid leave.
5. **Take-home:** pay minus taxes, savings and other deductions.

**Backdoor Roth IRA:** the full limit applies at any income and there is no deduction. If the person has pre-tax IRA money, the taxable share is `balance / (balance + contribution)`. That share is added to taxable income, but not to payroll tax or to the Roth income test.

**Pre-tax and Roth 401(k):** `kPct` sets the total, which decides the limit and the match. `rothShare` is the percent of it that is Roth. Catch-up money that must be Roth raises the Roth side if the split is too low. Typing one side changes the total, and the other side only gives way at the limit. The slider moves money between the two and keeps the total.

**Mega backdoor Roth:** after-tax 401(k) money can use what is left of the yearly total cap after employee and employer contributions. It lowers take-home but not taxes.

**Filling accounts** goes in this order: match, HSA, IRA, the rest of the 401(k), after-tax 401(k). It stops at the take-home target.

## From pay to budget

The page shows these steps with the person's own numbers, under "How this is calculated" in the budget. `paySteps` in `insights.js` lists them. The example is the starting plan: single, Massachusetts, 2027.

| Step                                 | A year      | Worked out on                                                                 |
| ------------------------------------ | ----------- | ----------------------------------------------------------------------------- |
| Pay before tax                       | $85,000     |                                                                               |
| − Health premiums, FSA, HSA          | $1,800      | Taken out first. They lower federal income tax, Social Security and Medicare. |
| − Traditional 401(k)                 | $8,500      | Lowers income tax, but not Social Security or Medicare.                       |
| − Federal income tax                 | $7,324      | $74,700 left after the steps above, less the standard deduction               |
| − Social Security and Medicare       | $6,365      | Pay less premiums, FSA and HSA                                                |
| − State income tax                   | $3,415      | $74,700, less the state's own deductions and exemptions                       |
| − State paid leave                   | $391        | Pay, up to the Social Security wage cap                                       |
| − Roth 401(k), after-tax 401(k), IRA | $4,250      | After tax. A traditional IRA may also lower income tax.                       |
| **= Take-home**                      | **$52,956** | $4,413 a month                                                                |

- **Left to plan** is monthly take-home minus the needs, wants and savings totals. Below zero, the budget turns red.
- **A group's total** is the amount typed for it, or the sum of its categories if that is higher. Categories are optional.
- **The 50/30/20 guideline** uses take-home plus what is saved from pay ($5,475 a month here), so retirement money counts toward the 20%.
- **Employer money** is in neither figure, because it goes straight into the 401(k) or 403(b).
- **Paystub corrections** are added to the federal and state income tax steps.

**HSA:** the limit is reduced for months without coverage and for employer deposits. A spouse aged 55 or older can add their own catch-up on a family plan. Bank deposits lower income tax but not payroll tax. The page mentions the December 1 "last-month rule" but doesn't apply it.

**FSA:** treated as a deduction, not savings, because it is spent within the year. Dependent care money is limited to what the lower-paid spouse earns, and Massachusetts taxes the part above its own lower limit. A paystub's pre-tax total includes FSA money, so it is subtracted there.

## Saved numbers, tabs and older copies

All copies of Meowney opened from files can share one browser's storage, including old copies people were emailed. `storage.js` and `app.js` follow these rules:

- **A tab saves only when the user changes something**, never in reaction to another tab's save. Otherwise two tabs can overwrite each other forever.
- **Older copies drop fields they don't know.** When a new field would be lost that way, saves move to a new key. The first save moves the old numbers over and deletes the old keys.
- **Old plans still load.** `cleanState` in `inputs.js` fills in missing fields and converts replaced ones, such as the old choice of an all-Roth or all-pre-tax 401(k).

## Security

| Risk                  | Protection                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Numbers leaking       | The content security policy blocks all network requests.                                                              |
| Injected code         | Only the script whose hash is in the policy can run. Typed text is set as a value, never as HTML.                     |
| Bad or hostile values | Typed, saved, paystub and imported values all pass through `RULES` in `inputs.js`. Unknown fields are dropped.        |
| Hostile plan files    | Size limit, format check, then the same rules.                                                                        |
| Spreadsheet formulas  | Exported names that start like a formula are made plain text.                                                         |
| Shared computers      | Nothing is saved unless "Remember my numbers" is ticked. Saved numbers are deleted only by unticking it or resetting. |

What this can't cover: saved numbers and exported files aren't encrypted, browser extensions can read the page, and someone could alter the file before passing it on.

## Tests

- **Unit tests** check tax results against amounts worked out by hand from published rules, plus properties that must hold for thousands of random plans, such as every dollar being accounted for.
- **Browser tests** (`test/browser-*.test.mjs`) use real clicks, drags and typing in headless Chrome.

Add tests for behavior, tax rules, security and edge cases. Skip trivial helpers.

## Known simplifications

- Only Massachusetts and Oklahoma have their own rules. For any other state, people enter a rate, applied to pay after pre-tax contributions. The rules for all states, not fully checked, are in the git history before December 24, 2026.
- Not published when added: Massachusetts's 2027 surtax threshold and Oklahoma's 2027 instructions. 2026's figures are used.
- FSAs: employer money, carryover, and the student or disabled spouse exception aren't included. Neither is the federal child care credit.
- Massachusetts: no rent deduction, or credit for older or disabled dependents. Oklahoma: no child care credit.
- Refundable credits are shown as a possible refund, never as take-home. Children aged 17 or older aren't counted.
- One workplace plan per person. Someone with both a 401(k) and a 403(b) enters the combined amount. 457(b) plans, which have their own limit, aren't included.
- No bonuses, self-employment, investment income or itemized deductions.
- Growth uses one steady rate, and assumes contributions never change.

## Adding a state

Read the state's tax form instructions or law first, not a summary table. Then add its figures to `STATES` in `src/tax-data.js`, a function beside `massachusettsTax` in `src/calculate.js`, and hand-worked results for each filing status to `test/states.test.mjs`.

## Yearly update

Usually in November, once the IRS and Social Security publish the new figures. Only `src/tax-data.js` changes, using 2028 as the example:

1. **`FED`:** add a 2028 block with the new federal limits and brackets. Leave out `senior` from 2029, when that deduction ends.
2. **`STATES`:** add `STATES_2028`, starting with `...STATES_2027`, and change what is new for each state, including the paid leave rate. Past years keep their results.
3. **`FIXED`:** check that nothing in it changed by law.
4. Add a few 2028 results worked out by hand to `test/taxes.test.mjs` and `test/states.test.mjs`, then run `npm run build` and the checks.

The year menu and the starting year follow `FED` automatically. A test fails if a year is missing any part. Copies already sent to people don't update themselves, so send the new `meowney.html`.
