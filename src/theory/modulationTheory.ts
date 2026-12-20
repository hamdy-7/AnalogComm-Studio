import type { Phase1ModulationScheme } from '../dsp/types';

export interface TheoryVariable {
  symbolLatex: string;
  description: string;
}

export interface TheoryContent {
  title: string;
  subtitle: string;
  equations: { label: string; latex: string }[];
  variables: TheoryVariable[];
  keyTakeaways: string[];
}

export const RF_SCALING_NOTE =
  'Real broadcast/RF links operate at kHz–GHz carriers (e.g., 535–1605 kHz AM, 88–108 MHz FM). AnalogComm Studio scales fc to 8–20 kHz at fs = 96 kHz so audio waveforms, modulation spectra, and distortion laws behave identically inside your browser.';

export const MODULATION_THEORY: Record<Phase1ModulationScheme, TheoryContent> = {
  AM: {
    title: 'Conventional Amplitude Modulation (DSB-LC)',
    subtitle: 'Full carrier transmitted alongside symmetric upper and lower sidebands.',
    equations: [
      {
        label: 'Time-Domain Signal',
        latex: String.raw`\begin{aligned} u(t) &= A_c \left[1 + m\, x_n(t)\right]\cos(2\pi f_c t) \\ x_n(t) &= \frac{x(t)}{\max|x(t)|} \end{aligned}`,
      },
      {
        label: 'Single-Tone Spectrum (Two-Sided)',
        latex: String.raw`\begin{aligned} U(f) &= \frac{A_c}{2}\delta(f \mp f_c) \\ &\quad + \frac{A_c m}{4}\delta\big(f \mp (f_c \pm f_m)\big) \end{aligned}`,
      },
      {
        label: 'Power Efficiency & Bandwidth',
        latex: String.raw`\eta = \frac{P_{sb}}{P_t} = \frac{m^2 P_{x_n}}{1 + m^2 P_{x_n}}, \qquad B_T = 2W`,
      },
    ],
    variables: [
      { symbolLatex: 'A_c', description: 'Unmodulated carrier amplitude (V)' },
      { symbolLatex: 'm', description: 'Modulation index (envelope distorts when m > 1)' },
      { symbolLatex: 'x_n(t)', description: 'Normalized baseband message, |x_n(t)| <= 1' },
      { symbolLatex: 'W', description: 'Message bandwidth (Hz)' },
    ],
    keyTakeaways: [
      'When m <= 1, the envelope Ac[1 + m*xn(t)] stays positive and allows low-cost diode envelope detection.',
      'When m > 1 (overmodulation), phase reversals occur and envelope detectors introduce severe distortion.',
      'For a single cosine tone (Pxn = 0.5) at m = 1, maximum theoretical efficiency is eta = 33.3%.',
    ],
  },
  'DSB-SC': {
    title: 'Double-Sideband Suppressed Carrier (DSB-SC)',
    subtitle: '100% power efficiency by suppressing the non-information-bearing carrier.',
    equations: [
      {
        label: 'Time-Domain Signal',
        latex: String.raw`u(t) = A_c\, x(t)\cos(2\pi f_c t)`,
      },
      {
        label: 'Spectrum (Two-Sided)',
        latex: String.raw`U(f) = \frac{A_c}{2}\left[X(f - f_c) + X(f + f_c)\right]`,
      },
      {
        label: 'Power Efficiency & Bandwidth',
        latex: String.raw`\eta = 100\%, \qquad B_T = 2W`,
      },
    ],
    variables: [
      { symbolLatex: 'x(t)', description: 'Bandlimited message signal (bandwidth W)' },
      { symbolLatex: 'f_c', description: 'Carrier frequency (Hz)' },
      { symbolLatex: 'B_T', description: 'Transmission bandwidth spanning [fc - W, fc + W]' },
    ],
    keyTakeaways: [
      'All transmitted power carries message information (eta = 100% without pilot).',
      'Zero crossings of x(t) cause 180° RF carrier phase reversals, making simple envelope detection impossible.',
      'Requires synchronous (coherent) detection or a small pilot carrier (+PC).',
    ],
  },
  'SSB-USB': {
    title: 'Single-Sideband — Upper Sideband (USB)',
    subtitle: 'Halves transmission bandwidth to W via Hilbert-transform phase cancellation.',
    equations: [
      {
        label: 'Phase-Shift (Hilbert) Synthesis',
        latex: String.raw`\begin{aligned} u_{\text{USB}}(t) &= A_c x(t)\cos(2\pi f_c t) \\ &\quad - A_c \hat{x}(t)\sin(2\pi f_c t) \end{aligned}`,
      },
      {
        label: 'Hilbert Transform Filter',
        latex: String.raw`\begin{aligned} H_{\mathcal{H}}(f) &= -j\,\operatorname{sgn}(f) \\ \mathcal{H}\{\cos(2\pi f_m t)\} &= \sin(2\pi f_m t) \end{aligned}`,
      },
      {
        label: 'Bandwidth',
        latex: String.raw`B_T = W \quad (\text{occupies } [f_c,\, f_c + W])`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\hat{x}(t)`, description: '90°-phase-shifted Hilbert transform of x(t)' },
      { symbolLatex: 'B_T', description: 'Half of DSB bandwidth, achieving 2x spectral efficiency' },
    ],
    keyTakeaways: [
      'The quadrature term -Ac*x_hat(t)*sin(2*pi*fc*t) cancels the lower sideband completely.',
      'Ideal for spectrum-constrained voice links (aviation HF, amateur radio, FDM).',
    ],
  },
  'SSB-LSB': {
    title: 'Single-Sideband — Lower Sideband (LSB)',
    subtitle: 'Retains only [fc - W, fc] using positive quadrature summation.',
    equations: [
      {
        label: 'Phase-Shift (Hilbert) Synthesis',
        latex: String.raw`\begin{aligned} u_{\text{LSB}}(t) &= A_c x(t)\cos(2\pi f_c t) \\ &\quad + A_c \hat{x}(t)\sin(2\pi f_c t) \end{aligned}`,
      },
      {
        label: 'Hilbert Transform Filter',
        latex: String.raw`H_{\mathcal{H}}(f) = -j\,\operatorname{sgn}(f)`,
      },
      {
        label: 'Bandwidth',
        latex: String.raw`B_T = W \quad (\text{occupies } [f_c - W,\, f_c])`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\hat{x}(t)`, description: 'Hilbert transform of x(t)' },
      { symbolLatex: 'W', description: 'Message bandwidth (Hz)' },
    ],
    keyTakeaways: [
      'Reversing the sign of the quadrature Hilbert term cancels the upper sideband instead.',
      'Note that LSB spectrum is frequency-inverted relative to baseband x(t).',
    ],
  },
  VSB: {
    title: 'Vestigial Sideband Modulation (VSB)',
    subtitle: 'Practical compromise between SSB spectral efficiency and sharp filter realizability.',
    equations: [
      {
        label: 'VSB Spectral Shaping',
        latex: String.raw`\begin{aligned} U_{\text{VSB}}(f) &= H_{\text{VSB}}(f)\,\frac{A_c}{2}\big[X(f - f_c) \\ &\qquad\qquad\qquad + X(f + f_c)\big] \end{aligned}`,
      },
      {
        label: 'No-Distortion Vestigial Symmetry Condition',
        latex: String.raw`\begin{aligned} H(f - f_c) + H(f + f_c) &= \text{const} \\ &\quad \forall\, |f| \le W \end{aligned}`,
      },
      {
        label: 'Bandwidth',
        latex: String.raw`B_T = W + f_a`,
      },
    ],
    variables: [
      { symbolLatex: 'f_a', description: 'Vestige width (Hz) retained from the suppressed sideband' },
      { symbolLatex: 'H(f)', description: 'Asymmetric raised-cosine sideband shaping filter' },
    ],
    keyTakeaways: [
      'Avoids brickwall discontinuities at fc needed by SSB, making wideband signals (like analog TV video) feasible.',
      'Because H(f - fc) + H(f + fc) = 1 across |f| <= W, coherent demodulation recovers x(t) without distortion.',
    ],
  },
};
