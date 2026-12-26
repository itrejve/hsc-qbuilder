"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { RichQuestionText } from "@/components/rich-question-text";
import { formatChemAndSubscripts } from "@/lib/content/normalize";
import { sanitizeDiagramForAntiLeak } from "@/lib/export/text-to-diagram-parser";
import {
  parseDiagramWithError,
  type QuestionDiagram,
} from "@/lib/types/diagram";
import { ChemicalReactionBlock } from "./chemical-reaction-block";
import { ChemistryApparatusSvg } from "./chemistry-apparatus-svg";
import { LogicCircuitSvg } from "./logic-circuit-svg";
import { OrganicReactionDiagram } from "./organic-reaction-diagram";

interface DiagramErrorBoundaryProps {
  fallbackLines: string[];
  showTeacherWarnings?: boolean;
  children: ReactNode;
}

interface DiagramErrorBoundaryState {
  hasError: boolean;
}

class DiagramErrorBoundary extends Component<
  DiagramErrorBoundaryProps,
  DiagramErrorBoundaryState
> {
  constructor(props: DiagramErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): DiagramErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[DiagramRenderer ErrorBoundary]", error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallbackLines.length > 0) {
        return (
          <div className="my-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-center text-xs text-slate-900 break-inside-avoid print:border-slate-300 print:bg-transparent">
            {this.props.fallbackLines.map((line, idx) => (
              <RichQuestionText
                key={idx}
                text={formatChemAndSubscripts(line)}
              />
            ))}
          </div>
        );
      }
      if (!this.props.showTeacherWarnings) return null;
      return (
        <div className="my-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 print:hidden">
          <div className="flex items-center gap-1.5 font-semibold text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>চিত্র রেন্ডার করা যায়নি (শিক্ষক নোট)</span>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface DiagramRendererProps {
  rawDiagram: unknown;
  diagramKey?: string;
  allowTables?: boolean;
  showTeacherWarnings?: boolean;
  stimulusText?: string | null;
  subQuestionsText?: string | null;
}

function extractFormulaCandidate(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const candidate = obj.formula ?? obj.expression ?? obj.equation;
  if (typeof candidate === "string" && candidate.trim().length > 0) {
    return candidate.trim();
  }
  return null;
}

function extractFallbackSummary(raw: Record<string, unknown>): string[] {
  const lines: string[] = [];
  if (typeof raw.expression === "string" && raw.expression.trim()) {
    lines.push(`সমীকরণ: ${raw.expression.trim()}`);
  }
  if (Array.isArray(raw.equations)) {
    for (const eq of raw.equations) {
      if (eq && typeof eq === "object" && "ce" in eq && typeof eq.ce === "string") {
        lines.push(`$\\ce{${eq.ce.replace(/^\\ce\{|\}$/g, "")}}$`);
      }
    }
  }
  if (Array.isArray(raw.steps)) {
    for (const step of raw.steps) {
      if (step && typeof step === "object") {
        const r = Array.isArray((step as { reactants?: unknown[] }).reactants)
          ? (step as { reactants: Array<{ formula?: string; label?: string; smiles?: string }> }).reactants
              .map((m) => m.label || m.formula || m.smiles || "")
              .filter(Boolean)
              .join(" + ")
          : "";
        const p = Array.isArray((step as { products?: unknown[] }).products)
          ? (step as { products: Array<{ formula?: string; label?: string; smiles?: string }> }).products
              .map((m) => m.label || m.formula || m.smiles || "")
              .filter(Boolean)
              .join(" + ")
          : "";
        if (r || p) lines.push(`${r} → ${p}`);
      }
    }
  }
  return lines;
}

export function DiagramRenderer({
  rawDiagram,
  diagramKey,
  allowTables = true,
  showTeacherWarnings = false,
  stimulusText,
  subQuestionsText,
}: DiagramRendererProps) {
  if (!rawDiagram) return null;

  const { diagram, error } = parseDiagramWithError(rawDiagram);
  if (!diagram) {
    console.warn("[DiagramRenderer Fallback]", error);

    // If partial diagram contains a valid formula NOT already in stimulusText, render clean KaTeX (NO yellow box!)
    const formula = extractFormulaCandidate(rawDiagram);
    if (formula) {
      const normalizedStim = (stimulusText ?? "").replace(/\s+/g, "");
      const normalizedFormula = formula.replace(/\s+/g, "");
      if (!normalizedStim.includes(normalizedFormula)) {
        return (
          <div className="my-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-center text-sm text-slate-900 break-inside-avoid print:border-slate-300 print:bg-transparent print:text-black">
            <RichQuestionText text={formatChemAndSubscripts(formula)} />
          </div>
        );
      }
      return null;
    }

    const summaryLines =
      typeof rawDiagram === "object"
        ? extractFallbackSummary(rawDiagram as Record<string, unknown>)
        : [];

    if (summaryLines.length > 0) {
      return (
        <div className="my-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 space-y-1 break-inside-avoid print:border-slate-300 print:bg-transparent print:text-black">
          {summaryLines.map((line, idx) => (
            <RichQuestionText key={idx} text={formatChemAndSubscripts(line)} />
          ))}
        </div>
      );
    }

    // Never show yellow warning box or "পুনরায় তৈরি বাটনে ক্লিক করুন" in student copy or print!
    return null;
  }

  const validDiagram: QuestionDiagram = sanitizeDiagramForAntiLeak(
    diagram,
    stimulusText,
    subQuestionsText
  );
  if (!allowTables && validDiagram.type === "data_table") {
    return null;
  }

  const svgId = diagramKey ? `diagram-svg-${diagramKey}` : undefined;
  const fallbackLines = extractFallbackSummary(
    rawDiagram as Record<string, unknown>
  );

  return (
    <DiagramErrorBoundary
      fallbackLines={fallbackLines}
      showTeacherWarnings={showTeacherWarnings}
    >
      <div className="my-2 space-y-1 break-inside-avoid">
        {validDiagram.title && (
          <p className="text-center text-xs font-bold leading-[1.5] text-black">
            {validDiagram.title}
          </p>
        )}

        {validDiagram.type === "chemical_reaction" && (
          <ChemicalReactionBlock diagram={validDiagram} />
        )}

        {validDiagram.type === "organic_reaction" && (
          <OrganicReactionDiagram
            diagram={validDiagram}
            stimulusText={stimulusText}
            subQuestionsText={subQuestionsText}
          />
        )}

        {validDiagram.type === "logic_circuit" && (
          <LogicCircuitSvg diagram={validDiagram} svgId={svgId} />
        )}

        {(validDiagram.type === "galvanic_cell" ||
          validDiagram.type === "electrolysis_cell" ||
          validDiagram.type === "titration_setup" ||
          validDiagram.type === "gas_container") && (
          <ChemistryApparatusSvg diagram={validDiagram} svgId={svgId} />
        )}

        {(validDiagram.type === "data_table" ||
          validDiagram.type === "truth_table") && (
          <div className="overflow-x-auto bg-white break-inside-avoid">
            <table className="w-full border-collapse text-center text-xs">
              <thead>
                <tr className="bg-white">
                  {validDiagram.headers.map((header, hIdx) => (
                    <th
                      key={hIdx}
                      className="border border-black px-2 py-1 font-bold text-black"
                    >
                      <RichQuestionText
                        text={formatChemAndSubscripts(header)}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {validDiagram.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="bg-white">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-black px-2 py-1 text-black"
                      >
                        <RichQuestionText
                          text={formatChemAndSubscripts(cell)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {validDiagram.note && (
              <p className="px-2 py-1 text-center text-xs text-black">
                {validDiagram.note}
              </p>
            )}
          </div>
        )}
      </div>
    </DiagramErrorBoundary>
  );
}
