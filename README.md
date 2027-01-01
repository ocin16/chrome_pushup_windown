# Rep counter

A browser extension that locks chosen sites after a set number of minutes, until you do a set of exercises in front of the camera. In the evening it helps you wind down instead. Works in Helium, Chrome and other Chromium browsers.

- Every unlock brings the next exercise: push-ups, lunges, squats, hip thrusts, pull-ups, seated band rows and a plank, then push-ups again. Switch off the ones you don't want in Settings. You can still pick another one on the lock screen.
- For hip thrusts, band rows and planks, turn your side to the camera. For the others, face it.
- Set the minutes, reps and sites in Settings.
- Settings also shows reps and minutes watched per week.
- It does not lock during video calls in the browser.
- The camera picture is processed on your computer and never sent anywhere.

## The day

| Time | What happens |
|---|---|
| 05:00 | A new day: fresh minutes and one new skip. Saved minutes are cleared |
| Daytime | When the minutes are used up, a set of exercise earns more |
| 21:00 | Two minutes of breathing (4 seconds in, 6 out), gentle stretching or writing down tomorrow's tasks earns more. They take turns. "Done for tonight" closes the site |
| 22:00 | The sites stay closed until 05:00, with one ten-minute extension |
| 22:30 | In bed. From 21:00 the screens show the minutes left |

"Not tonight" in Settings turns the evening off for one night, if chosen before 21:00. Settings are locked from 21:00 to 05:00. Notes for tomorrow stay on your computer.

## Install

1. Run `sh build.sh` (needs Python 3).
2. Open `helium://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose `dist/rep-counter-extension`.
4. Click **Allow camera** on the Settings page that opens.

To update, build again and click the reload arrow on the extension.

## Web app

The counter also runs as a page of its own: `npm start`, then open http://localhost:8080.

## Code

| File | What it does |
|---|---|
| `counter.js` | Counts reps from body positions |
| `app.js`, `index.html`, `style.css` | Workout screen |
| `extension/bank.js` | Rules for minutes, reps, locking, evenings and calls |
| `extension/evening.js` | Wind-down and bedtime screens |
| `extension/` | The rest of the extension |
| `vendor/` | MediaPipe pose tracking and its model |

Run the tests with `npm test` (needs Node).

## Third-party parts

MediaPipe Tasks Vision (Apache 2.0, `vendor/LICENSE`) and the Jost font (`extension/jost-LICENSE.txt`).
