# Meowney 招财猫

[![Checks](https://github.com/calico-not-found/meowney/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/calico-not-found/meowney/actions/workflows/checks.yml)

The lucky cat paycheck calculator. It shows your monthly take-home pay, how much you can put into a 401(k), IRA and HSA, and what's left for your budget.

> **Only Massachusetts and Oklahoma are supported right now.** Their state taxes are calculated for you. For any other state, choose "Another state" and enter your own rate. Federal taxes and contribution limits work everywhere in the US.

It gives estimates for 2026 and 2027, not tax advice.

## Run it locally

**If you have `meowney.html`:** double-click it. It opens in your browser, works offline and needs nothing installed.

**From the code:**

```sh
git clone https://github.com/calico-not-found/meowney.git
cd meowney
open meowney.html    # macOS. Windows: start meowney.html. Linux: xdg-open meowney.html
```

There's no server to start. The repo is private, so cloning needs a GitHub account with access.

**To share it**, email `meowney.html`. People should download it and open it in a computer's browser, because email previews don't run it.

## What it does

- Works out federal, payroll and state taxes
- Shows contribution limits for your age and income, including backdoor and mega backdoor Roth, HSA and FSA
- Fills accounts in a sensible order while leaving you enough to live on
- Plans a monthly budget from your take-home, after taxes and savings, with your own categories ([how it's calculated](docs/ARCHITECTURE.md#from-pay-to-budget))
- Projects savings to retirement, and compares Roth with traditional
- Corrects its estimate from the numbers on a paystub
- Exports a plan to a file you can import later, or to a spreadsheet

## Your numbers stay with you

Meowney never sends your numbers anywhere, and its security policy blocks network requests. It saves your numbers in the browser only if you tick "Remember my numbers". Saved numbers and exported files aren't encrypted.

## Change it

You need [Node.js](https://nodejs.org), and Google Chrome for the browser tests.

1. Install the one development tool (a code formatter): `npm install --ignore-scripts`
2. Edit the files in `src/`, never `meowney.html` itself.
3. Rebuild the page: `npm run build`
4. Reload `meowney.html` in your browser to see the change.
5. Run the checks below before committing: `npm run lint` and `npm test`

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it fits together, the security design and the yearly tax update.

## Checks

| Command                | What it checks                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run lint`         | Formatting, and that `meowney.html` matches `src/`                                                |
| `npm test`             | Everything below                                                                                  |
| `npm run test:unit`    | Taxes, limits, budget, input rules and security                                                   |
| `npm run test:browser` | The real page in headless Chrome. Set `CHROME` to use another Chromium; skipped if none is found. |

Tests are in `test/`. Browser tests start with `browser-`. GitHub runs all of these on every push and pull request (`.github/workflows/checks.yml`).

## License

[MIT](LICENSE)
