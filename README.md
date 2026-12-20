<div align="center">

# AnalogComm Studio

**An interactive, browser-based laboratory for Analog Communication Theory.**
Build the full chain — message → modulator → noisy channel → receiver → output — then *see it and hear it*.

![CI](https://github.com/hamdy-7/AnalogComm-Studio/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![React](https://img.shields.io/badge/React-18-61dafb)

[**Live Demo**](https://analogcomm-studio.vercel.app) · [Modules](#modules) · [Verification](#engineering-verification) · [Run locally](#getting-started)

<img src="docs/screenshots/overview.png" alt="AnalogComm Studio overview" width="900">

</div>

---

## Overview

AnalogComm Studio turns the equations of an analog communications course into something you can experiment with. Every plot and every number is computed by a real DSP engine running in your browser, and each result is shown **next to the textbook value** so the simulation can be checked against theory.

- **See it:** time-domain waveforms, spectra, envelopes, correlation matrices.
- **Hear it:** play the original and recovered audio — set a receiver phase error to 90° and the DSB-SC output disappears.
- **Check it:** *Expected vs Measured* tables compare simulation results with the closed-form formulas.

Everything runs client-side. There is no backend, and the DSP runs in a Web Worker so the interface stays responsive while you move sliders.

## Modules

| # | Module | What you can do | Course topic |
|---|--------|-----------------|--------------|
| 01 | **Modulation Lab** | AM, DSB-SC, SSB (USB/LSB), VSB. Time/spectrum views, bandwidth, carrier and sideband power, AM efficiency, single-tone mode with theoretical line amplitudes, VSB no-distortion filter check | Linear modulation |
| 02 | **Demodulation Lab** | Ideal and diode+RC envelope detectors, synchronous detector with phase and frequency error, pilot-carrier recovery, detector-compatibility matrix | Demodulation of linear signals |
| 03 | **FM / PM Lab** | FM and PM, Bessel line spectrum, Carson's rule, narrowband vs wideband, carrier null, discriminator demodulation | Exponential modulation |
| 04 | **Noise & SNR Lab** | White and narrowband noise (nI, nQ), Rayleigh/Rician envelope, measured (SNR)o vs (SNR)i curves for all systems, threshold effect, pre/de-emphasis, listening test | Random processes, noise in CW systems |
| 05 | **Superheterodyne & FDM** | Superheterodyne receiver chain with image and adjacent-channel rejection, FDM telephony hierarchy, FM stereo MPX, QAM | Superheterodyne receivers, FDM |

### 01 · Modulation Lab

<img src="docs/screenshots/modulation.png" alt="Modulation Lab" width="900">

Generates AM, DSB-SC, SSB and VSB from the same message and compares them on equal terms.

- **AM:** modulation index `m` from 0 to 1.5 with an *OVERMODULATED* warning above 1; power efficiency `η = m²Pxn / (1 + m²Pxn)`.
- **SSB:** Hilbert-transform method, `u(t) = Ac·x(t)cos(2πfct) ∓ Ac·x̂(t)sin(2πfct)`, with the Hilbert transform done by FFT.
- **VSB:** DSB-SC through a sideband filter with adjustable vestige `fa`; the tool plots `H(f−fc)+H(f+fc)` and tells you whether it is constant over `|f| ≤ W`.
- **Single-tone mode:** shows the spectral lines and their theoretical amplitudes next to the measured ones.

### 02 · Demodulation Lab

<img src="docs/screenshots/demodulation.png" alt="Demodulation Lab" width="900">

Recovers the message and shows exactly when each detector works.

- **Synchronous detector:** output `½·Ac·m(t)·cos φ`. The measured amplitude is plotted on top of the `cos φ` curve; at φ = 90° the DSB-SC output vanishes. For SSB the output splits into a desired part `½Ac·x·cosφ` and an interference part `½Ac·x̂·sinφ`.
- **Frequency error:** audible beating, with the recovered tone shifted by Δf.
- **Envelope detector (diode + RC):** the valid RC range `1/fc ≪ RC ≤ √(1−m²)/(2π·fm·m)` is computed from the current settings; outside it you see ripple or diagonal clipping.
- **Compatibility matrix:** AM, DSB-SC, DSB+pilot, USSB, LSSB+pilot and VSB against each detector, with correlation and normalized MSE. This covers the six-signal envelope-detector exercise from the course.

### 03 · FM / PM Lab

<img src="docs/screenshots/fm.png" alt="FM / PM Lab" width="900">

- Bessel spectrum `u(t) = Ac Σ Jn(β) cos(2π(fc + n·fm)t)`, with an *Expected vs Measured* table for lines `n = −6…6`.
- **Carson's rule** `B = 2(β+1)fm` for a tone and `2(Δf + W)` for a general message, alongside the measured 98%-power bandwidth.
- One-click presets: *carrier null* (β = 2.405, where J0 = 0) and β = 5 (6 harmonics hold 99% of the power).
- Narrowband approximation error, constant-envelope power check, discriminator output vs original.

### 04 · Noise & SNR Lab

<img src="docs/screenshots/noise-sweep.png" alt="System comparison sweep" width="900">

Three sections:

1. **Noise Explorer** — white noise → band-pass → `nI(t), nQ(t)`; envelope histogram against the Rayleigh (or Rician, with a carrier added) density.
2. **System Comparison** — measured `(SNR)o` vs `(SNR)i` for DSB-SC, SSB, AM and FM (β = 2, 5) against dashed theory lines, threshold points, optional 13 dB pre/de-emphasis, and a table that sets figure of merit against normalized bandwidth `Bn`.
3. **Listen** — same input SNR, different schemes; hear why FM buys noise immunity with bandwidth.

<img src="docs/screenshots/noise-explorer.png" alt="Noise Explorer" width="900">

### 05 · Superheterodyne & FDM

<img src="docs/screenshots/superhet.png" alt="Superheterodyne receiver" width="900">

- **Superheterodyne:** up-side/down-side conversion, `fLO` and `fimage`, RF and IF filter order/bandwidth, optional image and adjacent stations, AGC. Four spectra follow the signal through antenna → RF filter → mixer → IF filter. Image and adjacent-channel rejection are shown as expected vs measured. A card compares LO tuning ratios (≈1:2 up-side vs ≈1:12 down-side for the AM band).
- **FDM telephony:** 12-channel basic group (60–108 kHz) in both LSB and USB conventions used in the lecture slides, the 60-channel supergroup (312–552 kHz), per-channel correlation and crosstalk, and the group hierarchy table.

<img src="docs/screenshots/fdm.png" alt="FDM telephony" width="900">

- **FM stereo MPX:** `xb(t) = (L+R) + (L−R)cos(2π·38 kHz·t) + Ap·cos(2π·19 kHz·t)`, carrier regenerated from the 19 kHz pilot, stereo indicator, and measured channel separation against `20·log10|(1−cosφ)/(1+cosφ)|`.
- **QAM:** two messages on one carrier, 2×2 correlation matrix, and crosstalk as a function of receiver phase error.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/stereo.png" alt="FM stereo MPX" width="440"><br><sub>FM stereo MPX</sub></td>
    <td align="center"><img src="docs/screenshots/qam.png" alt="QAM" width="440"><br><sub>QAM</sub></td>
  </tr>
</table>

## Engineering verification

The aim is that the numbers on screen match the equations in the lectures. A few representative checks (single tone, `Ac = 1`, `fc = 12 kHz`, `fm = 1 kHz`):

| Check | Expected | Measured in the app |
|-------|----------|---------------------|
| AM sidebands, `m = 0.65` | `Ac·m/4 = 0.1625` per line, `η = 17.4 %` | 0.1625, 17.4 % |
| DSB-SC lines | `Ac/2 = 0.2500`, no carrier | 0.2500, carrier 0 |
| SSB (USB/LSB) | one line at `fc ± fm` | one line, other sideband 0 |
| Synchronous detector, φ = 45° / 90° | gain ×0.707 / output 0 | matches `cos φ` curve |
| FM, Δf = 2.5 kHz, fm = 1 kHz | β = 2.5, Carson = 7 kHz | 2.5, 7.00 kHz |
| Bessel lines, β = 2 | J0 = 0.2239, J1 = 0.5767 | within 1.3 % |
| Narrowband noise | Var(nI) = Var(nQ), Corr ≈ 0 | 0.1340 / 0.1339, −0.0023 |
| Figure of merit | DSB/SSB 0 dB, AM −4.8 dB, FM β=2 +7.8 dB, β=5 +15.7 dB | within about 0.5 dB |
| Image rejection (defaults) | 19.1 dB | 19.0 dB |
| Stereo separation, φ = 46° | −14.9 dB | −14.9 dB |
| QAM, φ = 46° | corr = cos 46° = 0.695 | 0.6947 |

A Vitest suite covers the DSP layer (bandwidths, sideband amplitudes, `cos φ` scaling, Hilbert transform, Bessel functions and Carson's rule, noise statistics and figures of merit, FDM round trips and crosstalk, stereo separation, QAM).

### Notes on the lecture material

- The lectures use two FDM basic-group conventions (LSB carriers 64–108 kHz and USB carriers 60–104 kHz). Both are implemented and selectable.
- The Jumbo-group row is inconsistent on the slides (0.5–15.5 MHz spans 15 MHz, the table says 17 MHz, the figure says 16.984 MHz). The app shows the slide values and flags the inconsistency.
- The lecture's FM bandwidth table lists `Bn = 8 / 16` for β = 2 / 5 (lines above 1 % of the carrier), while Carson's rule gives 6 / 12. The comparison table shows both.

## Frequency scaling

Real broadcast carriers are in the kHz–GHz range. To run in real time in a browser, the simulator uses a **96 kHz sample rate** and carriers of **8–20 kHz** (26 kHz in the noise lab). The equations, spectra and distortion laws are identical; only the absolute frequencies are scaled. The FDM and stereo engines operate on spectra with 1 Hz resolution, so their frequencies (60–108 kHz, 312–552 kHz, 19/38 kHz) are the real ones.

## Architecture

```
src/
├── dsp/            Pure TypeScript signal processing (no UI imports, unit-tested)
│   ├── modulation/ AM, DSB-SC, SSB, VSB
│   ├── demodulation/ envelope, coherent, pilot carrier, compatibility matrix
│   ├── angle/      FM/PM, Bessel functions, Carson's rule, discriminator
│   ├── noiseLab/   noise chain, SNR sweeps, narrowband noise, pre/de-emphasis
│   ├── superhet/   superheterodyne receiver chain
│   ├── fdm/        basic group, supergroup, hierarchy
│   ├── stereo/     FM stereo MPX transmitter and receiver
│   ├── qam/        quadrature multiplexing
│   └── __tests__/  Vitest suites
├── workers/        Web Worker that runs the DSP off the UI thread
├── audio/          file upload, microphone, playback, built-in test signals
├── config/         all default parameters (no magic numbers in the code)
├── theory/         KaTeX equations and explanations for every module
└── ui/             pages, shared plot components, module registry
```

Design choices:

- **DSP separated from UI**, so every formula can be tested without a browser.
- **Web Worker** keeps sliders smooth even for multi-second audio clips.
- **Module registry** — a new lab is one DSP folder, one page, one theory file and one registry entry.
- **Equations in comments** next to the code that implements them.

## Tech stack

React 18 · TypeScript · Vite · Tailwind CSS · Plotly.js · KaTeX · Web Audio API · Vitest

## Getting started

Requires **Node.js 22+**.

```bash
git clone https://github.com/hamdy-7/AnalogComm-Studio.git
cd AnalogComm-Studio
npm install
npm run dev        # http://localhost:5173
```

| Command | Purpose |
|---------|---------|
| `npm run dev` | development server |
| `npm test` | run the unit tests |
| `npm run build` | type-check and production build |
| `npm run preview` | serve the production build locally |

## Roadmap

- A **Random Processes** section: ensemble of sample functions, ergodicity, autocorrelation and PSD estimation, central limit theorem demo.
- Modulator circuit models (square-law and switching modulators).
- Pulse modulation (PAM, PPM, PCM) from the introductory lecture.

## Author

**Hamdy** — built as a portfolio project for the Analog Communication Theory course.

## License

Released under the [MIT License](LICENSE).
