declare module 'plotly.js-dist-min' {
  import type { Config, Data, Layout } from 'plotly.js';
  const PlotlyDist: {
    react(
      root: HTMLElement,
      data: Data[],
      layout?: Partial<Layout>,
      config?: Partial<Config>,
    ): Promise<HTMLElement>;
    purge(root: HTMLElement): void;
    Plots: {
      resize(root: HTMLElement): void;
    };
  };
  export default PlotlyDist;
}
