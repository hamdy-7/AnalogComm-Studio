import type { AngleScheme } from '../dsp/types';
import type { TheoryContent } from './modulationTheory';

export const ANGLE_THEORY: Record<AngleScheme, TheoryContent> = {
  FM: {
    title: 'Frequency Modulation (FM)',
    subtitle: 'Message linearly modulates instantaneous frequency while keeping carrier envelope constant.',
    equations: [
      {
        label: 'Phase & Time-Domain Signal',
        latex: String.raw`\begin{aligned} u(t) &= A_c \cos\big(2\pi f_c t + \phi(t)\big) \\ \phi(t) &= 2\pi \Delta f \int_0^t x_n(\tau)\,d\tau \end{aligned}`,
      },
      {
        label: 'Instantaneous Frequency',
        latex: String.raw`f_i(t) = f_c + \frac{1}{2\pi}\frac{d\phi(t)}{dt} = f_c + \Delta f\, x_n(t)`,
      },
      {
        label: 'Single-Tone Modulation Index & Bessel Expansion',
        latex: String.raw`\begin{aligned} \beta &= \frac{\Delta f}{f_m} \\ u(t) &= A_c \sum_{n=-\infty}^{\infty} J_n(\beta)\cos\big(2\pi(f_c + n f_m)t\big) \end{aligned}`,
      },
      {
        label: "Carson's Bandwidth Rule",
        latex: String.raw`\begin{aligned} B_{\text{tone}} &\approx 2(\beta + 1)f_m = 2(\Delta f + f_m) \\ B_{\text{gen}} &\approx 2(\Delta f + W) = 2(D + 1)W, \quad D = \frac{\Delta f}{W} \end{aligned}`,
      },
      {
        label: 'Narrowband Approximation (beta << 1)',
        latex: String.raw`u_{\text{NBFM}}(t) \approx A_c\cos(2\pi f_c t) - A_c\phi(t)\sin(2\pi f_c t)`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\Delta f`, description: 'Peak frequency deviation (Hz)' },
      { symbolLatex: String.raw`\beta`, description: 'Single-tone modulation index (rad); NBFM < 0.5 <= WBFM' },
      { symbolLatex: 'D', description: 'Deviation ratio Delta f / W for general baseband signals' },
      { symbolLatex: 'J_n(\\beta)', description: 'Bessel function of the first kind, order n' },
      { symbolLatex: 'f_i(t)', description: 'Instantaneous frequency (Hz)' },
    ],
    keyTakeaways: [
      'FM has a constant envelope |u(t)| = Ac because the message resides purely in the phase phi(t), yielding constant total power Pt = Ac^2 / 2 regardless of beta.',
      'Carrier null occurs when J0(beta) = 0 (first at beta = 2.405), putting 100% of transmitted power into sidebands.',
      'FM trades larger RF bandwidth (Bn = 2(D + 1)) for superior noise immunity compared to AM (Bn = 2) and SSB (Bn = 1).',
    ],
  },
  PM: {
    title: 'Phase Modulation (PM)',
    subtitle: 'Message directly modulates instantaneous carrier phase with constant envelope.',
    equations: [
      {
        label: 'Phase & Time-Domain Signal',
        latex: String.raw`\begin{aligned} u(t) &= A_c \cos\big(2\pi f_c t + \phi(t)\big) \\ \phi(t) &= \Delta\phi\, x_n(t) \end{aligned}`,
      },
      {
        label: 'Instantaneous Frequency',
        latex: String.raw`f_i(t) = f_c + \frac{1}{2\pi}\frac{d\phi(t)}{dt} = f_c + \frac{\Delta\phi}{2\pi}\frac{d x_n(t)}{dt}`,
      },
      {
        label: 'Single-Tone Modulation Index & Bessel Expansion',
        latex: String.raw`\begin{aligned} \beta &= \Delta\phi \\ u(t) &= A_c \sum_{n=-\infty}^{\infty} J_n(\beta)\cos\big(2\pi(f_c + n f_m)t\big) \end{aligned}`,
      },
      {
        label: "Carson's Bandwidth Rule",
        latex: String.raw`\begin{aligned} B_{\text{tone}} &\approx 2(\beta + 1)f_m \\ B_{\text{gen}} &\approx 2(\Delta\phi + 1)W \end{aligned}`,
      },
      {
        label: 'Narrowband Approximation (beta << 1)',
        latex: String.raw`u_{\text{NBPM}}(t) \approx A_c\cos(2\pi f_c t) - A_c\phi(t)\sin(2\pi f_c t)`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\Delta\phi`, description: 'Peak phase deviation (rad)' },
      { symbolLatex: String.raw`\beta`, description: 'Single-tone modulation index = Delta phi (independent of fm)' },
      { symbolLatex: 'J_n(\\beta)', description: 'Bessel function of the first kind, order n' },
      { symbolLatex: 'f_i(t)', description: 'Instantaneous frequency proportional to dxn/dt' },
    ],
    keyTakeaways: [
      'PM maintains a constant envelope |u(t)| = Ac and total power Pt = Ac^2 / 2 because amplitude is never modulated.',
      'Unlike FM where beta = Delta f / fm shrinks at high fm, PM keeps beta = Delta phi constant across tone frequencies.',
      'An FM demodulator followed by an integrator recovers a PM message, and a differentiator before an FM modulator generates PM.',
    ],
  },
};
