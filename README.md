# Training Log website

A plain website with no frameworks and no install. All your runs through Dec 17 are already in `data.js`.

## Open it
Unzip the folder and double-click `index.html`. It opens in your browser.

## Edit it (recommended setup)
1. Install **VS Code** (code.visualstudio.com).
2. In VS Code, go to Extensions, search **Live Server**, and install it.
3. Use File → Open Folder and pick this folder. Right-click `index.html` and choose **Open with Live Server**.
4. Every time you save a file, the page reloads by itself.

## What each file does
| File | What's in it | Change it to... |
|---|---|---|
| `style.css` | Colors, fonts, spacing | Restyle. The colors at the top (`--accent`, `--easy`, etc.) change the whole site |
| `index.html` | The page layout and section titles | Add, remove or reorder sections |
| `app.js` | Draws the stats, charts, calendar and log | Add new charts or stats |
| `data.js` | Every run and rep | Log new runs |

## Add a run
Open `data.js` and copy the last entry in `RUNS`. Paste it right after, change the values, and save:
```js
{
 "date": "2026-12-18",
 "miles": 8,
 "type": "easy",        // easy | threshold | vo2 | off
 "session": "AM",       // optional
 "notes": "With Liam"   // optional
},
```
Workout reps go in `REPS` the same way (`distance_m`, `time_s`, `rep`, `run`, `workout`).

## Put it online (free)
- **Fastest:** go to app.netlify.com/drop and drag this folder onto the page. You get a link right away.
- **Better long-term:** make a GitHub repo, upload the files, and turn on Settings → Pages. Your site will be at `yourname.github.io/training-log`, and it updates whenever you push changes.

Heads up: either way, anyone with the link can see your training and notes.
