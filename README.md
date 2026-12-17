# Silent Classroom Simulation

A standalone, browser-only simulation of the Silent Classroom noise-monitoring logic.

## Run
Open `index.html` locally, or enable GitHub Pages for this repository (Settings → Pages → Deploy from a branch → `main` / `/(root)`).

After GitHub Pages is enabled:
https://lakindusathsara44-bit.github.io/Silent-Classroom-Simulation/

## Files
- `index.html` — simulation interface
- `styles.css` — responsive dark interface
- `app.js` — virtual MAX4466 signal, filtering, threshold/hysteresis, warning timer, alert timer, LEDs and browser buzzer

## Important
This is a software simulation only. It generates a virtual microphone signal inside the browser. It does not access a physical microphone, connect to an Arduino, measure calibrated sound pressure (dB SPL), or control physical LEDs/buzzers. Browser audio must be enabled by the user.

No installation, backend, or third-party library is required.
