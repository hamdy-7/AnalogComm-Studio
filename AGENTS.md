# AnalogComm Studio: agent guide
Read this file first. Do NOT scan the repo. Open only the files named in the task.

## What this is
Client-side analog communications simulator. React 18 + TypeScript + Vite + Tailwind + Plotly + KaTeX.
All DSP is pure TypeScript in src/dsp (no UI imports) and runs in a Web Worker.
Internal sample rate 96 kHz. Defaults live in src/config/simulationConfig.ts (never hardcode numbers).

## Map
- src/dsp/            fft, filters, hilbert, metrics, noise, types
- src/dsp/modulation/    am, dsbSc, ssb, vsb (+ index.ts)
- src/dsp/demodulation/  envelope, coherent, pilotCarrier, matrix (+ index.ts)
- src/dsp/angle/         bessel, modulate, demodulate, metrics (FM/PM engine)
- src/dsp/noiseLab/      chain, sweep, narrowband, preemphasis (+ index.ts)
- src/dsp/superhet/      frequencies, chain (+ index.ts)
- src/dsp/fdm/, stereo/, qam/   FDM group/supergroup, FM stereo MPX, QAM
- src/dsp/__tests__/     Vitest tests
- src/workers/           dspWorker.ts, workerClient.ts
- src/ui/pages/          one page per module (ModulationLab, DemodulationLab, FmLab, NoiseLab, SuperhetFdmLab)
- src/ui/components/     shared: ParamSlider, SpectrumPlot, TimePlot, MetricCard, TheoryPanel, BlockDiagram
- src/ui/registry/moduleRegistry.ts   registers modules in the tab bar
- src/theory/            theory text per module (KaTeX: modulationTheory, angleTheory)

## How to add a module (follow the existing pattern)
1. DSP functions in src/dsp/<module>/ + export from index.ts
2. Unit tests in src/dsp/__tests__/
3. Worker message types in dspWorker.ts / workerClient.ts
4. Page in src/ui/pages/, theory in src/theory/, register in moduleRegistry.ts
Copy the structure of ModulationLab.tsx; reuse shared components, do not create new ones.

## Rules to save quota
- Do not re-read files you just wrote. Do not read node_modules, dist, or package-lock.json.
- Do NOT run `npm run build`, `npm run dev`, or browser verification. I verify visually myself.
- Verify with: `npx tsc --noEmit` and `npm test` only.
- Keep answers short: list changed files and test results. No long summaries.
- Do not refactor or restyle existing code unless asked.
- Equations used must be written in a comment next to the code.