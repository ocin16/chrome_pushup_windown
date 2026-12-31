# Rep counter

A browser extension that locks chosen sites after a set number of minutes, until you do a set of push-ups, lunges or squats in front of the camera. Works in Helium, Chrome and other Chromium browsers.

- Pick the exercise on the lock screen. Set the minutes, reps and sites in Settings.
- Settings also shows reps and minutes watched per week.
- It does not lock during video calls in the browser.
- The camera picture is processed on your computer and never sent anywhere.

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
| `extension/bank.js` | Rules for minutes, reps, locking and calls |
| `extension/` | The rest of the extension |
| `vendor/` | MediaPipe pose tracking and its model |

Run the tests with `npm test` (needs Node).

## Third-party parts

MediaPipe Tasks Vision (Apache 2.0, `vendor/LICENSE`) and the Jost font (`extension/jost-LICENSE.txt`).
