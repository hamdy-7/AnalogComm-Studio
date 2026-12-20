import type { TheoryContent } from './modulationTheory';

export const NOISE_THEORY: TheoryContent = {
  title: 'Noise & SNR in CW Modulation',
  subtitle:
    'White Gaussian noise, narrowband quadrature representation, pre/post-detection SNR, FM threshold, and pre/de-emphasis.',
  equations: [
    {
      label: 'White Noise PSD & In-Band Power',
      latex: String.raw`\begin{aligned} S_w(f) &= \frac{N_0}{2}, \qquad R_w(\tau) = \frac{N_0}{2}\delta(\tau) \\ P_{N,W} &= \int_{-W}^{W} \frac{N_0}{2}\,df = N_0 W \end{aligned}`,
    },
    {
      label: 'Narrowband Noise Quadrature Decomposition',
      latex: String.raw`\begin{aligned} n(t) &= n_I(t)\cos(2\pi f_c t) - n_Q(t)\sin(2\pi f_c t) \\ \sigma_I^2 &= \sigma_Q^2 = \sigma_N^2 = 2 N_0 W, \qquad \mathbb{E}[n_I n_Q] = 0 \end{aligned}`,
    },
    {
      label: 'Rayleigh & Rician Envelope PDFs',
      latex: String.raw`\begin{aligned} p_{\text{Rayleigh}}(r) &= \frac{r}{\sigma^2}\exp\!\left(-\frac{r^2}{2\sigma^2}\right), \quad r \ge 0 \quad (A = 0) \\ p_{\text{Rician}}(r) &= \frac{r}{\sigma^2}\exp\!\left(-\frac{r^2 + A^2}{2\sigma^2}\right) I_0\!\left(\frac{rA}{\sigma^2}\right), \quad A > 0 \end{aligned}`,
    },
    {
      label: 'Pre-Detection & Post-Detection SNR',
      latex: String.raw`\begin{aligned} (\text{SNR})_I &= \frac{P_s}{N_0 W}, \qquad (\text{SNR})_O = \frac{P_{\text{recovered}}}{P_{n,\text{out}}} \\ \text{FoM} &= \frac{(\text{SNR})_O}{(\text{SNR})_I} \end{aligned}`,
    },
    {
      label: 'Figure of Merit (DSB-SC, SSB, AM, FM)',
      latex: String.raw`\begin{aligned} \text{FoM}_{\text{DSB-SC}} &= \text{FoM}_{\text{SSB}} = 1 \;\; (0\text{ dB}) \\ \text{FoM}_{\text{AM}} &= \frac{\mu^2 P_m}{1 + \mu^2 P_m} \;\; \xrightarrow{\text{tone}} \;\; \frac{\mu^2}{2 + \mu^2} \le \frac{1}{3} \\ \text{FoM}_{\text{FM}} &= 3 D^2 P_m \;\; \xrightarrow{\text{tone}} \;\; \frac{3}{2}\beta^2 \end{aligned}`,
    },
    {
      label: 'FM Threshold Effect (Parabolic Noise & Clicks)',
      latex: String.raw`S_{n_o}(f) = \frac{N_0 f^2}{A_c^2} \;\; (|f| \le W), \qquad (\text{SNR})_{I,\text{th}} \approx 10\text{–}13\text{ dB}`,
    },
    {
      label: 'Pre-Emphasis / De-Emphasis Improvement',
      latex: String.raw`\begin{aligned} H_{\text{de}}(f) &= \frac{1}{1 + j f / f_0}, \qquad f_0 = \frac{1}{2\pi R C} \\ I_{\text{FM}} &= \frac{(W / f_0)^3}{3\big[(W / f_0) - \arctan(W / f_0)\big]} \end{aligned}`,
    },
  ],
  variables: [
    { symbolLatex: String.raw`N_0 / 2`, description: 'Two-sided white noise power spectral density (W/Hz)' },
    { symbolLatex: String.raw`n_I(t),\, n_Q(t)`, description: 'Uncorrelated baseband in-phase and quadrature noise' },
    { symbolLatex: String.raw`I_0(\cdot)`, description: 'Modified Bessel function of the first kind, order 0' },
    { symbolLatex: String.raw`(\text{SNR})_I,\, (\text{SNR})_O`, description: 'Input (pre-detection) and output (post-detection) SNR' },
    { symbolLatex: String.raw`\mu,\, \beta,\, D`, description: 'AM modulation index, FM tone index, FM deviation ratio' },
    { symbolLatex: String.raw`f_0,\, I_{\text{FM}}`, description: 'De-emphasis 3-dB cutoff (Hz) and FM noise improvement factor' },
  ],
  keyTakeaways: [
    'DSB-SC and SSB achieve FoM = 1 (0 dB); AM suffers a carrier power penalty (FoM <= 1/3 for single-tone at mu = 1) and exhibits envelope-detector threshold at low SNR.',
    'FM trades wider RF bandwidth (Carson B_T = 2(beta + 1)W) for quadratic SNR gain FoM = (3/2)*beta^2 above the FM threshold.',
    'Below the FM threshold, phase-wrapping 2*pi impulses ("clicks") destroy the linear FM advantage and cause (SNR)_O to collapse rapidly.',
    'Pre-emphasis / de-emphasis attenuates the parabolic f^2 FM output noise at high baseband frequencies, adding ~13 dB improvement for f0 = 2.1 kHz, W = 15 kHz.',
  ],
};
