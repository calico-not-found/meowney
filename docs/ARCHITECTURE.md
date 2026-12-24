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

| File in `src/`                        | Job                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `tax-data.js`                         | Limits, brackets and state rules by year. Data only.                         |
| `calculate.js`                        | `compute(plan)`: contributions, taxes and take-home, all yearly.             |
| `inputs.js`                           | Defaults, and the rules every value must pass.                               |
| `plan.js`                             | Changes to a plan: contributions, filling accounts, paystub, the cat's mood. |
| `budget.js`                           | Budget categories and the 50/30/20 comparison.                               |
| `insights.js`                         | Savings growth, and Roth compared with traditional.                          |
| `transfer.js`                         | Plan export and import, and spreadsheet export.                              |
| `page.js`, `budget-view.js`, `app.js` | The only code that touches the page or browser storage.                      |
| `index.html`, `styles.css`            | Page template and styles.                                                    |

`tools/build.mjs` puts these into `meowney.html`, which is committed so it can be downloaded and sent as is. `npm run lint` fails if it doesn't match the source.

## Order of the calculation

1. **401(k):** employee limit by age, then the match, then after-tax money. Everything except catch-up shares the yearly total cap.
2. **HSA and premiums:** taken from the first person's pay.
3. **IRA:** limits depend on income after steps 1 and 2.
4. **Taxes:** federal, state and local, Social Security and Medicare, and state programs.
5. **Take-home:** pay minus taxes, savings and other deductions.

**Backdoor Roth IRA:** the full limit applies at any income and there is no deduction. If the person has pre-tax IRA money, the taxable share is `balance / (balance + contribution)`. That share is added to taxable income, but not to payroll tax or to the Roth income test.

**Mega backdoor Roth:** after-tax 401(k) money can use what is left of the yearly total cap after employee and employer contributions. It lowers take-home but not taxes.

**Filling accounts** goes in this order: match, HSA, IRA, the rest of the 401(k), after-tax 401(k). It stops at the take-home target.

## Security

| Risk                  | Protection                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| Numbers leaking       | The content security policy blocks all network requests.                                                       |
| Injected code         | Only the script whose hash is in the policy can run. Typed text is set as a value, never as HTML.              |
| Bad or hostile values | Typed, saved, paystub and imported values all pass through `RULES` in `inputs.js`. Unknown fields are dropped. |
| Hostile plan files    | Size limit, format check, then the same rules.                                                                 |
| Spreadsheet formulas  | Exported names that start like a formula are made plain text.                                                  |
| Shared computers      | Nothing is saved unless "Remember my numbers" is ticked.                                                       |

What this can't cover: saved numbers and exported files aren't encrypted, browser extensions can read the page, and someone could alter the file before passing it on.

## Tests

- **Unit tests** check tax results against amounts worked out by hand from published rules, plus properties that must hold for thousands of random plans, such as every dollar being accounted for.
- **Browser tests** (`test/browser-*.test.mjs`) use real clicks, drags and typing in headless Chrome.

Add tests for behavior, tax rules, security and edge cases. Skip trivial helpers.

## Known simplifications

- State taxes are close estimates. Most 2027 state brackets weren't published when the data was collected, so 2026 ones are used with known changes.
- No bonuses, self-employment, investment income or itemized deductions.
- Conversions are taxed by every state with an income tax, although some states exempt part of them.
- Growth uses one steady rate, and assumes contributions never change.

## Yearly update

In `src/tax-data.js`, unless noted:

1. Add the year to `FED` (IRS retirement, HSA and tax-bracket notices, and the Social Security wage cap) and to `PROGRAMS`.
2. Update `STATES`, and put changes that start in a later year in `STATE_CHANGES`.
3. Change the starting year in `DEFAULTS` in `src/inputs.js`. The year menu fills itself from `FED`.
4. Work out a few new expected values by hand for the tests, then run the checks.
