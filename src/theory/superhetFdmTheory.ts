import type { TheoryContent } from './modulationTheory';

export type SuperhetFdmTheorySection = 'superhet' | 'fdm' | 'stereo' | 'qam';

export interface LectureIfEntry {
  ifValue: string;
  application: string;
}

export const LECTURE_IF_TABLE: readonly LectureIfEntry[] = [
  { ifValue: '262.5 kHz', application: 'AM auto radio' },
  { ifValue: '455 kHz', application: 'AM broadcast radio' },
  { ifValue: '10.7 MHz', application: 'FM broadcast radio' },
  { ifValue: '21.4 MHz', application: 'VHF / UHF receivers' },
  { ifValue: '30 MHz', application: 'Radar / wide-band IF' },
  { ifValue: '43.75 MHz', application: 'NTSC TV video IF' },
  { ifValue: '60 MHz', application: 'Radar / microwave IF' },
  { ifValue: '70 MHz', application: 'Satellite / microwave IF' },
] as const;

const SUPERHET_THEORY: TheoryContent = {
  title: 'Superheterodyne Receiver',
  subtitle: 'Frequency conversion, LO tracking range, and image / adjacent-channel rejection.',
  equations: [
    {
      label: 'Superheterodyne LO & Image Frequencies',
      latex: String.raw`\begin{aligned}
\text{Up-side:}\quad f_{\text{LO}} &= f_c + f_{\text{IF}} \\
f_{\text{image}} &= f_{\text{LO}} + f_{\text{IF}} = f_c + 2f_{\text{IF}} \\
\text{Down-side:}\quad f_{\text{LO}} &= f_c - f_{\text{IF}} \\
f_{\text{image}} &= f_{\text{LO}} - f_{\text{IF}} = f_c - 2f_{\text{IF}}
\end{aligned}`,
    },
    {
      label: 'Image Rejection Rule',
      latex: String.raw`\begin{aligned}
B_{\text{RF}} &< 2 f_{\text{IF}} \\
&\Longrightarrow f_{\text{image}} \text{ falls outside RF passband}
\end{aligned}`,
    },
    {
      label: 'LO Tuning-Range Ratio (AM 550–1600 kHz, f_IF = 455 kHz)',
      latex: String.raw`\begin{aligned}
\text{Up:}\quad \frac{f_{\text{LO,max}}}{f_{\text{LO,min}}} &= \frac{1600 + 455}{550 + 455} = \frac{2055}{1005} \approx 2.04 \;(1{:}2) \\
\text{Down:}\quad \frac{f_{\text{LO,max}}}{f_{\text{LO,min}}} &= \frac{1600 - 455}{550 - 455} = \frac{1145}{95} \approx 12.05 \;(1{:}12)
\end{aligned}`,
    },
    {
      label: 'Receiver Performance Characteristics',
      latex: String.raw`\begin{aligned}
\text{Sensitivity:} &\quad \text{Min RF level for target SNR} \\
\text{Selectivity:} &\quad \text{Adjacent-channel rejection} \\
\text{Image Rej.:} &\quad \text{Attenuation of } f_c \pm 2f_{\text{IF}} \text{ by RF BPF} \\
\text{Dyn. Range:} &\quad \text{Max undistorted to noise floor (AGC)}
\end{aligned}`,
    },
  ],
  variables: [
    { symbolLatex: String.raw`f_c,\, f_{\text{LO}},\, f_{\text{IF}}`, description: 'Desired station, local oscillator, and intermediate frequencies' },
    { symbolLatex: String.raw`f_{\text{image}}`, description: 'Image frequency f_c ± 2 f_IF that mixes onto f_IF' },
    { symbolLatex: String.raw`B_{\text{RF}}`, description: 'RF preselector 3-dB bandwidth (must satisfy B_RF < 2 f_IF)' },
  ],
  keyTakeaways: [
    'Up-side LO tuning (f_LO = f_c + f_IF) reduces the AM broadcast LO tuning ratio from ~1:12 to ~1:2, making single-capacitor tracking practical.',
    'Because the image station at f_c ± 2 f_IF mixes directly onto f_IF, only the RF preselector (with B_RF < 2 f_IF) can reject it.',
  ],
};

const FDM_THEORY: TheoryContent = {
  title: 'FDM Telephony',
  subtitle: 'Frequency-division multiplexing of voice channels into Basic Groups and Supergroups.',
  equations: [
    {
      label: 'FDM Basic Group & Supergroup Carriers',
      latex: String.raw`\begin{aligned}
\text{Basic Group (12 ch, 60–108 kHz):} \\
f_{c,k} &= \begin{cases} 108 - 4(k-1)\text{ kHz (LSB)} \\ 104 - 4(k-1)\text{ kHz (USB)} \end{cases} \\
\text{Supergroup (5 groups, 312–552 kHz):} \\
f_{g} &= 420 + 48(g-1)\text{ kHz (LSB)},\; g=1\dots 5
\end{aligned}`,
    },
  ],
  variables: [
    { symbolLatex: String.raw`f_{c,k}`, description: 'Subcarrier frequency for voice channel k = 1…12 in the Basic Group' },
    { symbolLatex: String.raw`f_g`, description: 'Group carrier frequency for group g = 1…5 in the Supergroup' },
  ],
  keyTakeaways: [
    'FDM packs 12 voice channels (4 kHz each) into 60–108 kHz (Basic Group) and 5 groups into 312–552 kHz (Supergroup).',
  ],
};

const STEREO_THEORY: TheoryContent = {
  title: 'FM Stereo MPX',
  subtitle: 'Stereo multiplexing with 19 kHz pilot, 38 kHz DSB-SC subcarrier, and mono compatibility.',
  equations: [
    {
      label: 'FM Stereo MPX Baseband & Carrier Regeneration',
      latex: String.raw`\begin{aligned}
x_b(t) &= \big[L(t) + R(t)\big] + A_p\cos(2\pi \cdot 19\,\text{kHz}\,t) \\
&\quad + \big[L(t) - R(t)\big]\cos(2\pi \cdot 38\,\text{kHz}\,t) \\
\hat{c}_{38}(t) &= \text{BPF}_{38}\!\left[\big(\text{BPF}_{19}[x_b(t)]\big)^2\right] \\
\text{Sep.}(\phi) &= 20\log_{10}\!\left|\frac{1 - \cos\phi}{1 + \cos\phi}\right|\text{ dB}
\end{aligned}`,
    },
  ],
  variables: [
    { symbolLatex: String.raw`L(t),\, R(t)`, description: 'Left and right stereo audio channels (0–15 kHz)' },
    { symbolLatex: String.raw`A_p`, description: '19 kHz stereo pilot tone amplitude' },
    { symbolLatex: String.raw`\phi`, description: 'Regenerated 38 kHz subcarrier phase error' },
  ],
  keyTakeaways: [
    'FM Stereo MPX maintains mono backward compatibility via L+R (0–15 kHz) while placing L-R DSB-SC at 38 kHz with a 19 kHz pilot.',
  ],
};

const QAM_THEORY: TheoryContent = {
  title: 'QAM (Quadrature Carrier Multiplexing)',
  subtitle: 'Orthogonal in-phase and quadrature transmission within 2W bandwidth.',
  equations: [
    {
      label: 'QAM (Quadrature Carrier Multiplexing) with Phase Error',
      latex: String.raw`\begin{aligned}
x_c(t) &= A_c\big[x_1(t)\cos(2\pi f_c t) + x_2(t)\sin(2\pi f_c t)\big] \\
y_1(t) &= x_1(t)\cos\phi - x_2(t)\sin\phi \\
y_2(t) &= x_1(t)\sin\phi + x_2(t)\cos\phi
\end{aligned}`,
    },
  ],
  variables: [
    { symbolLatex: String.raw`x_1(t),\, x_2(t)`, description: 'Independent in-phase and quadrature baseband messages' },
    { symbolLatex: String.raw`\phi`, description: 'Receiver local-oscillator phase error' },
  ],
  keyTakeaways: [
    'QAM sends two independent baseband signals in the same 2W bandwidth; any receiver phase error phi causes cos(phi) attenuation and sin(phi) crosstalk.',
  ],
};

export const SUPERHET_FDM_THEORY_BY_SECTION: Record<SuperhetFdmTheorySection, TheoryContent> = {
  superhet: SUPERHET_THEORY,
  fdm: FDM_THEORY,
  stereo: STEREO_THEORY,
  qam: QAM_THEORY,
};

export const SUPERHET_FDM_THEORY: TheoryContent = {
  title: 'Superheterodyne, FDM, Stereo MPX & QAM',
  subtitle:
    'Frequency conversion, image rejection, FDM telephony hierarchy, FM stereo multiplexing, and quadrature amplitude modulation.',
  equations: [
    ...SUPERHET_THEORY.equations,
    ...FDM_THEORY.equations,
    ...STEREO_THEORY.equations,
    ...QAM_THEORY.equations,
  ],
  variables: [
    ...SUPERHET_THEORY.variables,
    ...STEREO_THEORY.variables.slice(0, 1),
    { symbolLatex: String.raw`\phi`, description: 'Receiver local-oscillator / regenerated subcarrier phase error' },
  ],
  keyTakeaways: [
    ...SUPERHET_THEORY.keyTakeaways,
    ...FDM_THEORY.keyTakeaways,
    ...STEREO_THEORY.keyTakeaways,
    ...QAM_THEORY.keyTakeaways,
  ],
};
