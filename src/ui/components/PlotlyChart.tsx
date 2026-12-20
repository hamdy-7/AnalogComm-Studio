import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { Config, Data, Layout } from 'plotly.js';

interface PlotlyChartProps {
  data: Data[];
  layout: Partial<Layout>;
  config?: Partial<Config>;
  className?: string;
}

export const PlotlyChart: React.FC<PlotlyChartProps> = ({
  data,
  layout,
  config,
  className = 'w-full h-[270px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout: Partial<Layout> = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: '#0b111e',
      font: {
        family: 'Inter, system-ui, sans-serif',
        size: 11,
        color: '#cbd5e1',
      },
      margin: { l: 54, r: 18, t: 16, b: 40 },
      hovermode: 'x unified',
      ...layout,
    };

    const mergedConfig: Partial<Config> = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
      ...config,
    };

    void Plotly.react(el, data, mergedLayout, mergedConfig);
  }, [data, layout, config]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      try {
        Plotly.Plots.resize(el);
      } catch {
        // Ignore resize before mount
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      try {
        Plotly.purge(el);
      } catch {
        // Ignore cleanup
      }
    };
  }, []);

  return <div ref={containerRef} className={className} />;
};
