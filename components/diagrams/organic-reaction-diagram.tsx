"use client";

import { Fragment, useEffect, useState } from "react";
import { Molecule } from "openchemlib";
import { renderKatexSafe } from "@/components/rich-question-text";
import {
  formatReagentLabel,
  repairOrganicSmiles,
  sanitizeOrganicCaption,
} from "@/lib/export/chemistry-apparatus-svg-string";
import {
  expandMultiIsomerProducts,
  fixTollensProducts,
  getMaskedMoleculeBoxLabel,
  toMonochromeOpenChemSvg,
} from "@/lib/export/text-to-diagram-parser";
import type {
  OrganicReactionDiagram as OrganicReactionDiagramType,
} from "@/lib/types/diagram";

function renderSmilesToMonochromeSvg(smiles: string): string | null {
  try {
    const trimmed = smiles.trim();
    if (!trimmed) return null;
    const mol = Molecule.fromSmiles(trimmed);
    if (!mol || mol.getAllAtoms() === 0) return null;
    const rawSvg = mol.toSVG(136, 94, undefined, {
      suppressChiralText: true,
      suppressCIPParity: true,
      suppressESR: true,
      autoCrop: true,
      autoCropMargin: 10,
      fontWeight: "600",
    });
    return toMonochromeOpenChemSvg(rawSvg);
  } catch {
    return null;
  }
}

function MoleculeCard({
  mol,
  isProduct,
  context,
}: {
  mol: OrganicReactionDiagramType["steps"][number]["reactants"][number];
  isProduct: boolean;
  context?: { stimulusText?: string | null; subQuestionsText?: string | null };
}) {
  const maskedLabel = getMaskedMoleculeBoxLabel(mol, context, isProduct);
  const isSimplePrecipitate =
    mol.formula === "Ag↓" || /^\[?Ag\]?$/i.test((mol.smiles ?? "").trim());

  // Compute OpenChemLib 2D monochrome SVG in useEffect so its internal Date.now()
  // layout timer never runs during Next.js 16 SSR/prerendering.
  const [svgState, setSvgState] = useState<{
    status: "loading" | "ready" | "error";
    svg: string | null;
  }>({ status: "loading", svg: null });

  useEffect(() => {
    if (maskedLabel || isSimplePrecipitate) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSvgState({ status: "error", svg: null });
      return;
    }
    const repaired = repairOrganicSmiles(mol.smiles, mol.formula, mol.label);
    const svg = renderSmilesToMonochromeSvg(repaired);
    setSvgState(
      svg ? { status: "ready", svg } : { status: "error", svg: null }
    );
  }, [mol.smiles, mol.formula, mol.label, maskedLabel, isSimplePrecipitate]);

  // Anti-Leak masked box `[ যৌগ X ]`
  if (maskedLabel) {
    return (
      <div className="flex min-h-[54px] min-w-[84px] items-center justify-center rounded border border-dashed border-black bg-white px-3 py-2 text-center">
        <span className="text-xs font-bold text-black">[ {maskedLabel} ]</span>
      </div>
    );
  }

  // Inorganic precipitate like Tollens' `Ag↓ (রৌপ্য দর্পণ)`
  if (isSimplePrecipitate) {
    return (
      <div className="flex flex-col items-center justify-center bg-white px-2 py-1 text-center">
        <span className="font-serif text-sm font-bold text-black">
          {mol.formula || "Ag↓"}
        </span>
        {mol.label && (
          <p className="mt-0.5 text-[11px] font-semibold leading-tight text-black">
            {mol.label}
          </p>
        )}
      </div>
    );
  }

  const caption = isProduct
    ? sanitizeOrganicCaption(mol, context)
    : mol.label || "";
  const formulaHtml =
    mol.formula && !isProduct
      ? renderKatexSafe(`\\ce{${mol.formula.replace(/^\\ce\{|\}$/g, "")}}`, false)
      : null;

  return (
    <div className="flex flex-col items-center justify-center bg-white px-1.5 py-1 text-center">
      {svgState.status === "ready" && svgState.svg ? (
        <div
          className="flex min-h-[62px] items-center justify-center [&>svg]:h-auto [&>svg]:max-h-[86px] [&>svg]:max-w-[132px]"
          dangerouslySetInnerHTML={{ __html: svgState.svg }}
        />
      ) : (
        <div className="flex min-h-[54px] min-w-[72px] items-center justify-center text-xs font-semibold text-black">
          {formulaHtml ? (
            <div dangerouslySetInnerHTML={{ __html: formulaHtml }} />
          ) : (
            <span className="font-serif text-xs font-bold text-black">
              {mol.formula || mol.smiles}
            </span>
          )}
        </div>
      )}

      {caption && (
        <p className="mt-0.5 text-[11px] font-semibold leading-tight text-black">
          {caption}
        </p>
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
    <div className="flex min-w-[84px] flex-col items-center justify-center px-1 text-center">
      {top && (
        <span className="mb-0.5 text-[10.5px] font-semibold leading-snug text-black">
          {formatReagentLabel(top)}
        </span>
      )}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 96 20"
        className="h-4 w-20 shrink-0"
        aria-hidden="true"
      >
        {type === "reversible" ? (
          <g stroke="#000000" strokeWidth={1.6} fill="none">
            <line x1="6" y1="7" x2="88" y2="7" />
            <polyline points="81,3 88,7" />
            <line x1="88" y1="13" x2="6" y2="13" />
            <polyline points="13,17 6,13" />
          </g>
        ) : (
          <g stroke="#000000" strokeWidth={1.8} fill="none">
            <line x1="6" y1="10" x2="86" y2="10" />
            <polyline points="79,5 87,10 79,15" />
          </g>
        )}
      </svg>
      {bottom && (
        <span className="mt-0.5 text-[10.5px] font-medium leading-snug text-black">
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
  stimulusText,
  subQuestionsText,
}: {
  diagram: OrganicReactionDiagramType;
  stimulusText?: string | null;
  subQuestionsText?: string | null;
}) {
  const showStepNumber = diagram.steps.length > 1;
  const context = { stimulusText, subQuestionsText };

  return (
    <div className="space-y-2 border border-black/30 bg-white p-2 break-inside-avoid print:border-black/40 print:p-1.5">
      {diagram.steps.map((step, sIdx) => {
        const products = expandMultiIsomerProducts(
          fixTollensProducts(step),
          step.reactants,
          step.arrow_top,
          step.arrow_bottom
        );

        return (
          <div
            key={sIdx}
            className="space-y-1 border-b border-black/15 pb-2 last:border-0 last:pb-0"
          >
            {showStepNumber && (
              <p className="text-[11px] font-bold text-black">
                বিক্রিয়া {toBengaliNumber(sIdx + 1)}:
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-1.5 overflow-x-auto">
              {step.reactants.map((mol, rIdx) => (
                <Fragment key={`r-${rIdx}`}>
                  {rIdx > 0 && (
                    <span className="px-0.5 text-base font-bold text-black">
                      +
                    </span>
                  )}
                  <MoleculeCard mol={mol} isProduct={false} context={context} />
                </Fragment>
              ))}

              <ReactionArrow
                top={step.arrow_top}
                bottom={step.arrow_bottom}
                type={step.arrow_type}
              />

              {products.map((mol, pIdx) => (
                <Fragment key={`p-${pIdx}`}>
                  {pIdx > 0 && (
                    <span className="px-0.5 text-base font-bold text-black">
                      +
                    </span>
                  )}
                  <MoleculeCard mol={mol} isProduct={true} context={context} />
                </Fragment>
              ))}
            </div>

            {step.note && (
              <p className="text-center text-[11px] leading-snug text-black">
                {step.note}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
