import React, { useMemo } from 'react';
import katex from 'katex';
import { BookOpen, Info } from 'lucide-react';
import { RF_SCALING_NOTE, type TheoryContent } from '../../theory/modulationTheory';

function renderLatex(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return latex;
  }
}

interface TheoryPanelProps {
  content: TheoryContent;
}

export const TheoryPanel: React.FC<TheoryPanelProps> = ({ content }) => {
  const renderedEquations = useMemo(
    () =>
      content.equations.map((eq) => ({
        ...eq,
        html: renderLatex(eq.latex, true),
      })),
    [content],
  );

  const renderedVars = useMemo(
    () =>
      content.variables.map((v) => ({
        ...v,
        html: renderLatex(v.symbolLatex, false),
      })),
    [content],
  );

  return (
    <aside className="rounded-xl bg-surface border border-borderline p-4 flex flex-col gap-4 h-full shadow-lg shadow-black/25 min-w-0">
      <div className="flex items-start gap-2.5 border-b border-borderline pb-3">
        <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-cyan-300">
          <BookOpen className="w-4 h-4" />
        </div>
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
            Theory Reference
          </p>
          <h2 className="text-sm font-semibold text-slate-100 leading-snug">
            {content.title}
          </h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            {content.subtitle}
          </p>
        </div>
      </div>

      <div className="space-y-2.5 min-w-0">
        {renderedEquations.map((eq) => (
          <div
            key={eq.label}
            className="rounded-lg bg-canvas/90 border border-borderline/90 px-3 py-2.5 min-w-0 max-w-full overflow-x-auto"
          >
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
              {eq.label}
            </div>
            <div
              className="overflow-x-auto max-w-full"
              dangerouslySetInnerHTML={{ __html: eq.html }}
            />
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          Variable Definitions
        </h3>
        <div className="divide-y divide-borderline/70 rounded-lg border border-borderline bg-canvas/60">
          {renderedVars.map((v) => (
            <div
              key={v.symbolLatex}
              className="flex items-baseline gap-2.5 px-3 py-2 text-xs"
            >
              <span
                className="min-w-[44px] text-cyan-300 font-medium shrink-0"
                dangerouslySetInnerHTML={{ __html: v.html }}
              />
              <span className="text-slate-300 leading-snug">{v.description}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          Engineering Takeaways
        </h3>
        <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
          {content.keyTakeaways.map((tip) => (
            <li key={tip} className="flex gap-2">
              <span className="text-emerald-400 font-mono mt-0.5">›</span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-auto rounded-lg bg-elevated/60 border border-cyan-500/20 p-3 text-[11px] text-slate-300 leading-relaxed flex gap-2">
        <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-cyan-300">Frequency-Scaled RF Lab: </span>
          {RF_SCALING_NOTE}
        </div>
      </div>
    </aside>
  );
};
