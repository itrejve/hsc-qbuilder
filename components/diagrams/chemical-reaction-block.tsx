"use client";

import { renderKatexSafe } from "@/components/rich-question-text";
import type { ChemicalReactionDiagram } from "@/lib/types/diagram";

function buildCeLatex(eq: ChemicalReactionDiagram["equations"][number]): string {
  let ce = eq.ce.trim();
  // Strip outer \ce{...} if AI already wrapped it
  if (ce.startsWith("\\ce{") && ce.endsWith("}")) {
    ce = ce.slice(4, -1).trim();
  }

  // If separate condition_above/below are provided and arrow has no brackets yet, attach them
  if ((eq.condition_above || eq.condition_below) && !ce.includes("->[")) {
    const top = eq.condition_above ? `[${eq.condition_above}]` : "[]";
    const bottom = eq.condition_below ? `[${eq.condition_below}]` : "";
    if (ce.includes("<=>")) {
      ce = ce.replace("<=>", `<=>${top}${bottom}`);
    } else if (ce.includes("->")) {
      ce = ce.replace("->", `->${top}${bottom}`);
    }
  }

  return `\\ce{${ce}}`;
}

export function ChemicalReactionBlock({
  diagram,
}: {
  diagram: ChemicalReactionDiagram;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 break-inside-avoid print:border-slate-400 print:p-3">
      {diagram.equations.map((eq, idx) => {
        const eqHtml = renderKatexSafe(buildCeLatex(eq), true);
        const deltaHtml = eq.delta_h
          ? renderKatexSafe(eq.delta_h.replace(/^\$+|\$+$/g, ""), false)
          : null;

        return (
          <div
            key={idx}
            className="space-y-1 border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
          >
            <div className="flex flex-wrap items-center justify-center gap-4 overflow-x-auto text-base text-slate-900 print:text-black">
              <div dangerouslySetInnerHTML={{ __html: eqHtml }} />
              {deltaHtml && (
                <span
                  className="rounded-md bg-slate-50 px-2 py-0.5 text-sm font-medium text-slate-800 print:bg-transparent print:text-black"
                  dangerouslySetInnerHTML={{ __html: deltaHtml }}
                />
              )}
            </div>
            {eq.note && (
              <p className="text-center text-xs leading-[1.8] text-slate-600 print:text-black">
                {eq.note}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
