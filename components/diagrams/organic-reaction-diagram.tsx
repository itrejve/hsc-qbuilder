"use client";

import { Fragment, useEffect, useState } from "react";
import { Molecule } from "openchemlib";
import { AlertTriangle } from "lucide-react";
import { renderKatexSafe } from "@/components/rich-question-text";
import {
  formatReagentLabel,
  repairOrganicSmiles,
} from "@/lib/export/chemistry-apparatus-svg-string";
import type {
  OrganicReactionDiagram as OrganicReactionDiagramType,
} from "@/lib/types/diagram";

function renderSmilesToSvg(smiles: string): string | null {
  try {
    const trimmed = smiles.trim();
    if (!trimmed) return null;
    const mol = Molecule.fromSmiles(trimmed);
    if (!mol || mol.getAllAtoms() === 0) return null;
    return mol.toSVG(148, 108, undefined, {
      suppressChiralText: true,
      suppressCIPParity: true,
      suppressESR: true,
      autoCrop: true,
      autoCropMargin: 12,
      fontWeight: "600",
    });
  } catch {
    return null;
  }
}

function MoleculeCard({
  mol,
}: {
  mol: OrganicReactionDiagramType["steps"][number]["reactants"][number];
}) {
  // Compute OpenChemLib 2D SVG in useEffect so its internal Date.now() layout
  // timer never runs during Next.js 16 SSR/prerendering.
  const [svgState, setSvgState] = useState<{
    status: "loading" | "ready" | "error";
    svg: string | null;
  }>({ status: "loading", svg: null });

  useEffect(() => {
    const repaired = repairOrganicSmiles(mol.smiles, mol.formula, mol.label);
    const svg = renderSmilesToSvg(repaired);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSvgState(
      svg ? { status: "ready", svg } : { status: "error", svg: null }
    );
  }, [mol.smiles, mol.formula, mol.label]);

  const formulaHtml = mol.formula
    ? renderKatexSafe(`\\ce{${mol.formula.replace(/^\\ce\{|\}$/g, "")}}`, false)
    : null;

  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-slate-100 bg-slate-50/50 px-2.5 py-2 text-center print:border-0 print:bg-transparent">
      {svgState.status === "ready" && svgState.svg ? (
        <div
          className="flex min-h-[74px] items-center justify-center [&>svg]:h-auto [&>svg]:max-h-[108px] [&>svg]:max-w-[148px]"
          dangerouslySetInnerHTML={{ __html: svgState.svg }}
        />
      ) : svgState.status === "loading" ? (
        <div className="flex min-h-[74px] min-w-[96px] items-center justify-center text-sm font-semibold text-slate-700">
          {formulaHtml ? (
            <div dangerouslySetInnerHTML={{ __html: formulaHtml }} />
          ) : (
            <code className="font-mono text-xs">{mol.smiles}</code>
          )}
        </div>
      ) : (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {formulaHtml ? (
            <div
              className="text-sm font-semibold text-slate-900"
              dangerouslySetInnerHTML={{ __html: formulaHtml }}
            />
          ) : (
            <code className="font-mono text-xs">{mol.smiles}</code>
          )}
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>কাঠামো যাচাই প্রয়োজন</span>
          </div>
        </div>
      )}

      {mol.label && (
        <p className="mt-1 text-xs font-semibold leading-[1.6] text-slate-800 print:text-black">
          {mol.label}
        </p>
      )}
      {svgState.status === "ready" && formulaHtml && (
        <div
          className="text-[11px] text-slate-600 print:text-black"
          dangerouslySetInnerHTML={{ __html: formulaHtml }}
        />
      )}
    </div>
  );
}

function ReactionArrow({
  top,
  bottom,
  type = "forward",
}: {
  top?: string;
  bottom?: string;
  type?: "forward" | "reversible";
}) {
  return (
    <div className="flex min-w-[92px] flex-col items-center justify-center px-1 text-center">
      {top && (
        <span className="mb-0.5 text-[11px] font-semibold leading-snug text-slate-700 print:text-black">
          {formatReagentLabel(top)}
        </span>
      )}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 96 20"
        className="h-5 w-24 shrink-0"
        aria-hidden="true"
      >
        {type === "reversible" ? (
          <g stroke="#0F172A" strokeWidth={1.6} fill="none">
            <line x1="6" y1="7" x2="88" y2="7" />
            <polyline points="81,3 88,7" />
            <line x1="88" y1="13" x2="6" y2="13" />
            <polyline points="13,17 6,13" />
          </g>
        ) : (
          <g stroke="#0F172A" strokeWidth={1.8} fill="none">
            <line x1="6" y1="10" x2="86" y2="10" />
            <polyline points="79,5 87,10 79,15" />
          </g>
        )}
      </svg>
      {bottom && (
        <span className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600 print:text-black">
          {formatReagentLabel(bottom)}
        </span>
      )}
    </div>
  );
}

const BENGALI_STEP_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

function toBengaliNumber(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => BENGALI_STEP_DIGITS[Number(d)] ?? d);
}

export function OrganicReactionDiagram({
  diagram,
}: {
  diagram: OrganicReactionDiagramType;
}) {
  const showStepNumber = diagram.steps.length > 1;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 break-inside-avoid print:border-slate-400 print:p-3">
      {diagram.steps.map((step, sIdx) => (
        <div
          key={sIdx}
          className="space-y-1.5 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
        >
          {showStepNumber && (
            <p className="text-xs font-bold text-emerald-800 print:text-black">
              বিক্রিয়া {toBengaliNumber(sIdx + 1)}:
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 overflow-x-auto">
            {step.reactants.map((mol, rIdx) => (
              <Fragment key={`r-${rIdx}`}>
                {rIdx > 0 && (
                  <span className="px-1 text-lg font-bold text-slate-700 print:text-black">
                    +
                  </span>
                )}
                <MoleculeCard mol={mol} />
              </Fragment>
            ))}

            <ReactionArrow
              top={step.arrow_top}
              bottom={step.arrow_bottom}
              type={step.arrow_type}
            />

            {step.products.map((mol, pIdx) => (
              <Fragment key={`p-${pIdx}`}>
                {pIdx > 0 && (
                  <span className="px-1 text-lg font-bold text-slate-700 print:text-black">
                    +
                  </span>
                )}
                <MoleculeCard mol={mol} />
              </Fragment>
            ))}
          </div>

          {step.note && (
            <p className="text-center text-xs leading-[1.8] text-slate-600 print:text-black">
              {step.note}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
