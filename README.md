# Meowney 招财猫

The lucky cat paycheck calculator. It shows your monthly take-home pay, how much you can put into a 401(k), IRA and HSA, and what's left for your budget.

## Run it

Open `meowney.html` in a browser. There's nothing to install, and it works offline.

```sh
open meowney.html    # macOS
```

**To share it**, email `meowney.html`. People should download it and open it in a computer's browser, because email previews don't run it.

## What it does

- Works out federal, state and payroll taxes for each supported year
- Shows contribution limits for your age and income, including backdoor and mega backdoor Roth
- Fills accounts in a sensible order while keeping the take-home you need
- Plans a monthly budget from your take-home, after taxes and savings, with your own categories ([how it's calculated](docs/ARCHITECTURE.md#from-pay-to-budget))
- Projects savings to retirement, and compares Roth with traditional
- Corrects its estimate from the numbers on a paystub
- Exports a plan to a file you can import later, or to a spreadsheet

It gives estimates, not tax advice.

## Your numbers stay with you

Meowney never sends your numbers anywhere, and its security policy blocks network requests. It saves your numbers in the browser only if you tick "Remember my numbers". Saved numbers and exported files aren't encrypted.

## Change it

Needs Node.js, and Google Chrome for the browser tests.

```sh
npm install --ignore-scripts
npm run build        # rebuild meowney.html from src/
```

Edit the files in `src/`, never `meowney.html` itself. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it fits together, the security design and the yearly tax update.

## Checks

| Command                | What it checks                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run lint`         | Formatting, and that `meowney.html` matches `src/`                                                |
| `npm test`             | Everything below                                                                                  |
| `npm run test:unit`    | Taxes, limits, budget, input rules and security                                                   |
| `npm run test:browser` | The real page in headless Chrome. Set `CHROME` to use another Chromium; skipped if none is found. |

Tests are in `test/`. Browser tests start with `browser-`. GitHub runs all of these on every push (`.github/workflows/checks.yml`).
