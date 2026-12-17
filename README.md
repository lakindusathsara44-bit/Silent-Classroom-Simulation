# Silent Classroom Simulation

A standalone, browser-only virtual model of the Silent Classroom Indicator. It mirrors the Arduino firmware's signal filtering, threshold state, qualification timer, latched alert and buzzer auto-mute behavior without requiring hardware.

## Run
Open `index.html` locally, or enable GitHub Pages (Settings → Pages → Deploy from a branch → `main` / `/(root)`).

Live site: https://lakindusathsara44-bit.github.io/Silent-Classroom-Simulation/

## Files
- `index.html` — simulation interface and oscilloscope display.
- `styles.css` — responsive oscilloscope and dashboard styling.
- `app.js` — virtual MAX4466 input, filtering, threshold/hysteresis, timers, virtual LEDs and browser buzzer.

## Hardware-parity behavior
- 0–1023 ADC threshold range; Fixed mode uses 50 ADC.
- 70 ms attack and 650 ms release filter model.
- 6 ADC hysteresis.
- 1.5-second sustained-quiet grace period; short quiet dips pause accumulated noisy time.
- 300 seconds of accumulated above-threshold time activates a latched red alert.
- Virtual buzzer auto-mutes after 300 seconds; red alert remains latched until SILENCE or a sustained-quiet reset.
- SILENCE suppresses retriggering until the current noisy episode resets.
- Calibration affects only the dashboard percentage baseline, not threshold detection.
- Simulation speed controls (1×–7×) accelerate virtual timers for testing; they do not alter the signal filter.

## Oscilloscope
The CH1-style trace plots simulated filtered microphone peak-to-peak ADC readings on a 0–1023 vertical scale. The yellow trigger line is the active threshold. The grid and glow are visual styling; this is a software simulation, not a calibrated physical oscilloscope.

## Important limitations
This is software-only. It does not access a physical microphone, connect to an Arduino, read real ADC values, measure calibrated sound pressure (dB SPL), or control physical LEDs/buzzers. The virtual microphone signal is generated inside the browser. Browser audio requires user permission/activation. No backend or third-party library is required.
