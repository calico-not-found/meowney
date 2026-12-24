# Zhaocaimao 招财猫

The lucky cat paycheck calculator: one file that works out monthly take-home pay and 401(k), IRA and HSA contributions.

**Use it:** open `zhaocaimao.html` in a browser. To share it, email that one file. Recipients should download it and open it in a computer's browser, because email previews don't run it.

Entries are never put in the file or sent anywhere. They are saved (unencrypted, in the browser's local storage) only if "Remember my numbers" is ticked.

## Yearly update

1. Add the new year to `FED`, `PROGRAMS` and the year menu in `zhaocaimao.html`.
2. Update `STATES` from the Tax Foundation's table, and check for state laws signed after it was published.
3. Run the tests.

## Checks

`node --test` (no dependencies). The browser tests need Google Chrome, or set `CHROME` to a Chromium path; they are skipped if it's missing.

After editing any script in the page, run `node test/update-csp.mjs`. The security policy only runs scripts whose hashes it lists.
