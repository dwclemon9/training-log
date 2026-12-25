# Training Log — notes for Claude

Daniel Cortese's running log: a D1 miler (Davidson) building toward a sub-4 mile in the 2027 indoor season.
It's a plain static site served by GitHub Pages from `main`. There are no frameworks and no build step, and it must
keep working when `index.html` is opened straight from disk.

| File | What it is |
|---|---|
| `data.js` | All runs (`RUNS`) and workout reps (`REPS`), one entry per line |
| `app.js` | Works out weeks, miles by zone, stats and splits from the data |
| `web.js` | Draws the page: glass tiles floating on one big plane (after Daniel's sketch): weekly mileage chart in the middle, stat tiles, A-10 countdown, calendar, run log and blackjack, joined by threads. Base zoom makes the chart fill most of the screen. On a computer the camera glides toward wherever the mouse points (360°, with momentum); Ctrl + scroll wheel (or + / - / 0) zooms around the pointer; resting on a tile focuses it (zooms to fit, others dim; leave the tile or press Esc to let go); tiles tilt and light up toward the pointer; the corner mini-map travels on hover. Under 760 px wide the tiles stack |
| `blackjack.js` | Blackjack you play against the dealer bot (chips, Deal, Hit/Stand/Double/Split, an Auto box that lets the strategy bot play). Six decks, S17, 3:2. The bank and record save in the browser's localStorage |
| `heart.js` | Recovery tile: readiness, HRV, resting HR, sleeping HR and time asleep each morning, with 30-day trends, worked out from overnight heart rate from Daniel's WHOOP 5.0 over Web Bluetooth (read-only, standard heart-rate service). No activity tracking: he doesn't want it. Sleep mode is a black screen that keeps the device awake. Works in Chrome or Edge on a computer, Chrome on Android, and Bluefy on his iPhone 17 (Safari has no Web Bluetooth). Data stays in that browser's localStorage; Export / Import moves nights between devices |
| `lab.js` | Body & training tile: 24-hour heart rate, 7-day HRV against his normal range over daily miles, and how the night after easy / threshold / VO2+ / off days compares. Pairs the browser's own heart data with `RUNS`. Every minute is kept in IndexedDB (`heart`) |
| `index.html`, `style.css` | Layout and look (glass on a navy background). Colors are the variables at the top of `style.css` |
| `tools/check.js` | Validates the data and prints weekly totals: `node tools/check.js` |

## Logging runs

Daniel sends runs as short texts. Turn each one into entries in `data.js`, run `node tools/check.js`, commit,
and push to `main` (that publishes the site). Then reply in one or two lines with the day's miles and the week's
total (weeks run Monday to Sunday).

### Rules
- **Doubles:** a second run on a day that already has one is a double. Mark the first `"AM"` and the new one `"PM"`.
  Don't ask whether it's a double.
- "Yesterday" or a weekday name means that date, not today. "7 + 7" means a 7 AM and a 7 PM.
- Types: `easy`, `threshold`, `vo2` (shown as VO2+; VO2 and race-specific work are one zone), `off`.
- Strides, speed development, lifting and plyos are not types. Put them in their own fields on the run they went with.
- Drills go in `notes`. Training partners go in `notes` as "With Liam".
- No heart-rate data in `data.js`. Daniel dropped HR from the run log in Dec 2026, so don't add HR fields or HR notes.
  The recovery tile is separate, and its data must never be committed: the site is public.
- The site is public. Don't put anything private in `notes`.

### Shorthand he uses
| Text | Entry |
|---|---|
| `7 easy`, `Ez 6`, `9 ez` | easy run of that many miles |
| `6 strides`, `7.1 strides` | easy run, `"strides": true` |
| `drills 3 strides` | `"notes": "Drills"`, `"strides": "3"` |
| `4x30 max velocity`, `4x30 MV fly` | `"speed": "4 × 30m max velocity fly"` |
| `4x150 @mile` | `"speed": "4 × 150m @ mile pace"` |
| `2 up 2 down` | 2 mi warm-up and 2 mi cool-down |
| `4 min on 75 off` | 4:00 reps, 1:15 recovery |
| `510 508 505` | rep paces 5:10, 5:08, 5:05 per mile |
| `tread`, `treadmill` | `"surface": "treadmill"` |

### Run fields
Leave out any field that's empty. Key order: `id, date, session, type, label, miles, surface, time_s, notes, strides, speed, lift, plyo`.

| Field | Values |
|---|---|
| `id` | `YYYY-MM-DD-n`: the date plus 1 for the day's first run, 2 for the second |
| `date` | `YYYY-MM-DD` |
| `session` | `"AM"` or `"PM"`, only on double days |
| `type` | `easy`, `threshold`, `vo2`, `off` (off days: `"miles": 0`) |
| `label` | optional display name, e.g. `"VO2+ / Threshold"` for a mixed session |
| `miles` | total for the run including warm-up and cool-down, to 0.1 |
| `surface` | `treadmill`, `track`, `trail`, `grass` (leave out for road) |
| `notes` | the workout in words, partners, conditions |
| `strides` | `true`, or text such as `"3 in spikes"` |
| `speed` | speed-development text |
| `lift`, `plyo` | `true` or text (`"Trap bar DL 3×5 ..."`, `"Box jumps 3 ft 3×4"`) |

### Workouts and reps
Threshold and VO2+ runs get one `REPS` line per rep:
`{"run": "2026-12-15-1", "rep": 1, "type": "threshold", "distance_m": 1246, "time_s": 240, "basis": "time", "recovery": "1:15"}`

- `type` is the rep's own zone, so a mixed session can have both `vo2` and `threshold` reps.
- **Timed reps** (e.g. 4:00 at 5:10): `"basis": "time"`, and `distance_m = round(time_s / pace_s × 1609.344)`.
  5:10 pace for 4:00 is 240 / 310 × 1609.344 = 1246 m. The log shows these reps as pace per mile.
- **Distance reps** (e.g. 600s in 1:44): leave out `basis`. The log shows these as the rep time.
- `recovery` is the rest after the rep (leave it off the last rep). `"exclude": true` leaves a rep out of the averages,
  used only when Daniel asks (e.g. slow early reps).
- Treadmill pace and speed: 12 mph = 5:00/mi, and 12 mph is the top speed of his home treadmill.
- Miles for a workout = warm-up + reps + any jogged recoveries + cool-down. Standing treadmill rests add nothing.
  Example: 2 up, 5 × 4:00 at about 5:07, 2 down = 2 + 3.9 + 2 = 7.9 mi.
- Split averages also show a track-equivalent pace. Trail paces are divided by 1.05 and grass by 1.04
  (`SURFACE_FACTOR` in `app.js`).
- Week rings: only rep distance counts as threshold or VO2+. The rest of the run counts as easy.

## Changing the site
- Keep it vanilla JS, HTML and CSS with no dependencies, and keep data in `data.js` (a `fetch` of a JSON file breaks
  when the page is opened from disk).
- The vine runs through A-10 Indoor Championships week (`CHAMPS` in `app.js`: Feb 26–27, 2027).
- Don't add taglines (e.g. "Winter block", "4:00", "Road to sub-4"): Daniel asked for them gone.
- After a change, open `index.html` (or screenshot it at desktop and phone widths) and check that nothing overlaps.
