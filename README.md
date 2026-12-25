# Training Log

Daniel Cortese's training log for the 2026–27 winter block. It's a plain website with no frameworks and no
install, served by GitHub Pages from `main`.

## Logging runs
Text the run to Claude ("7 easy", "2 up 5x4 min @ 510 508 505 505 505 75 off 2 down"). Claude adds it to `data.js`,
checks it and pushes, and the site updates a minute later. The format and rules are in [`CLAUDE.md`](CLAUDE.md), so
Claude Code on any computer follows the same conventions.

To add one by hand, copy the last line in `RUNS` in `data.js`, change the values, then run `node tools/check.js`.

## Working on it locally
Open `index.html` in a browser; it works straight from disk. With VS Code's **Live Server** extension the page
reloads every time you save.

| File | What's in it |
|---|---|
| `data.js` | Every run and rep, one per line |
| `app.js` | The stats, charts, calendar and log |
| `heart.js` | Daily readiness, HRV, resting heart rate and sleep from a WHOOP over Bluetooth. Data stays in your browser and isn't published |
| `lab.js` | 24-hour heart rate, HRV trend and how your body responds to each kind of training day |
| `index.html` | Page layout and section titles |
| `style.css` | Colors, fonts, spacing. The colors at the top (`--accent`, `--easy`, ...) restyle the whole site |
| `tools/check.js` | Checks the data and prints weekly totals |

The site is public: anyone with the link can see the training and notes.
