import type { DemodulatorType } from '../dsp/types';
import type { TheoryContent } from './modulationTheory';

export const DEMODULATION_THEORY: Record<DemodulatorType, TheoryContent> = {
  'envelope-ideal': {
    title: 'Ideal Analytic Envelope Detector',
    subtitle: 'Extracts instantaneous amplitude |z(t)| from the analytic signal u(t) + j*u_hat(t).',
    equations: [
      {
        label: 'Analytic Envelope Extraction',
        latex: String.raw`y(t) = |z_u(t)| = \sqrt{u^2(t) + \hat{u}^2(t)}`,
      },
      {
        label: 'Conventional AM Response',
        latex: String.raw`\begin{aligned} y(t) &= A_c \left|1 + m\,x_n(t)\right| \\ &\xrightarrow{m \le 1} A_c + A_c m\,x_n(t) \end{aligned}`,
      },
    ],
    variables: [
      { symbolLatex: 'z_u(t)', description: 'Complex analytic representation of modulated signal u(t)' },
      { symbolLatex: 'm', description: 'AM modulation index; m > 1 folds negative envelope upward' },
    ],
    keyTakeaways: [
      'Recovers AM cleanly whenever m <= 1 with zero phase/frequency synchronization needed.',
      'On overmodulated AM (m > 1) or DSB-SC, taking |...| rectifies negative polarity reversals.',
    ],
  },
  'envelope-diode-rc': {
    title: 'Diode + RC Peak Envelope Detector',
    subtitle: 'Physical half-wave rectifier charging C during crests and decaying with time constant RC.',
    equations: [
      {
        label: 'Charging / Discharging Law',
        latex: String.raw`\begin{aligned} v_c[n] &= u[n] - V_d && \big(u[n] > v_c[n{-}1] + V_d\big) \\ v_c[n] &= v_c[n{-}1]\,e^{-T_s/(RC)} && \big(\text{RC decay}\big) \end{aligned}`,
      },
      {
        label: 'Textbook RC Design Bound (Single Tone)',
        latex: String.raw`\frac{1}{f_c} \ll RC \le \frac{\sqrt{1 - m^2}}{2\pi f_m\, m}`,
      },
    ],
    variables: [
      { symbolLatex: 'RC', description: 'Discharge time constant (ms)' },
      { symbolLatex: 'V_d', description: 'Diode forward voltage drop (0 V ideal, 0.7 V silicon)' },
    ],
    keyTakeaways: [
      'If RC is too small (near 1/fc), the capacitor discharges noticeably between carrier peaks -> carrier ripple.',
      'If RC is too large (> RC_max), vc(t) falls slower than the envelope slope -> diagonal clipping distortion.',
    ],
  },
  coherent: {
    title: 'Synchronous (Coherent) Product Detector',
    subtitle: 'Multiplies u(t) by a local oscillator cos(2*pi*(fc + delta_f)*t + phi) followed by LPF(W).',
    equations: [
      {
        label: 'DSB-SC Phase Error Attenuation',
        latex: String.raw`\begin{aligned} y_{\text{DSB}}(t) &= \operatorname{LPF}_W\left\{u(t)\cos(2\pi f_c t + \phi)\right\} \\ &= \frac{1}{2}A_c\, x(t)\cos(\phi) \end{aligned}`,
      },
      {
        label: 'SSB Quadrature Interference',
        latex: String.raw`\begin{aligned} y_{\text{SSB}}(t) &= \underbrace{\frac{1}{2}A_c\,x(t)\cos(\phi)}_{\text{Desired}} \\ &\quad \pm \underbrace{\frac{1}{2}A_c\,\hat{x}(t)\sin(\phi)}_{\text{Quadrature Interference}} \end{aligned}`,
      },
      {
        label: 'Frequency Offset Beating',
        latex: String.raw`\begin{aligned} \phi(t) &= \phi_0 + 2\pi\,\Delta f\, t \\ &\implies \text{tones shift by } \pm\Delta f \end{aligned}`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\phi`, description: 'Local oscillator static phase error (0°–180°)' },
      { symbolLatex: String.raw`\Delta f`, description: 'Local oscillator frequency error (Hz)' },
    ],
    keyTakeaways: [
      'For DSB-SC, output scales as (1/2)*Ac*cos(phi) and vanishes completely at phi = 90° (quadrature null).',
      'For SSB, phase error creates Hilbert quadrature crosstalk rather than total signal loss; frequency error shifts pitch.',
    ],
  },
  'pilot-coherent': {
    title: 'Pilot-Carrier Coherent Recovery',
    subtitle: 'Extracts a small transmitted pilot alpha*Ac*cos(2*pi*fc*t) to synthesize the LO.',
    equations: [
      {
        label: 'Transmitted Signal with Pilot',
        latex: String.raw`u_{\text{+PC}}(t) = u_{\text{mod}}(t) + \alpha A_c \cos(2\pi f_c t), \quad \alpha = \frac{A_p}{A_c}`,
      },
      {
        label: 'Narrowband BPF / 2nd-Order PLL',
        latex: String.raw`\hat{c}(t) = \operatorname{Norm}\left\{\operatorname{BPF}_{f_c}(u)\right\} \xrightarrow{\text{PLL}} \cos\big(\theta[n]\big)`,
      },
    ],
    variables: [
      { symbolLatex: String.raw`\alpha`, description: 'Pilot-to-carrier amplitude ratio Ap / Ac' },
      { symbolLatex: String.raw`\theta[n]`, description: 'NCO phase tracked by the 2nd-order digital PLL' },
    ],
    keyTakeaways: [
      'Enables coherent demodulation of DSB+PC, SSB+PC, and VSB+PC without a blind carrier guess.',
      'Requires a small pilot tone in the transmitted signal; suppressed-carrier signals without pilot cannot lock.',
    ],
  },
};
