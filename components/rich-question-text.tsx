"use client";

import { Fragment, type ReactNode } from "react";
import katex from "katex";
import "katex/contrib/mhchem";
import { Code2, Image as ImageIcon } from "lucide-react";
import {
  formatChemAndSubscripts,
  normalizeQuestionContent,
} from "@/lib/content/normalize";

interface RichQuestionTextProps {
  text: string;
  className?: string;
}

const PLACEHOLDER_SPLIT_REGEX = /(\[চিত্র যুক্ত করুন[^\]]*\])/g;
const INLINE_TOKEN_REGEX = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|`[^`\n]+`)/g;

function normalizeEscapedMathDelimiters(text: string): string {
  return text
    .replace(/\\\$\\\$([\s\S]+?)\\\$\\\$/g, "$$$$$1$$$$")
    .replace(/\\\$([^$\n]+?)\\\$/g, "$$$1$$");
}

function normalizeMathExpression(expr: string): string {
  return (
    expr
      .replace(/\\\\([a-zA-Z]+)/g, "\\$1")
      // Preserve visible space in math mode for concentration/volume + formula (e.g. `0.1 M Na_2CO_3` -> `0.1\,\text{M}\;Na_2CO_3`)
      .replace(
        /(\d+(?:\.\d+)?)\s*(?:\\text\{\s*)?(M|mL|L|g|kg|atm|mol)(?:\s*\})?\s+(?=[A-Za-z\\])/g,
        "$1\\,\\text{$2}\\;"
      )
  );
}

export function renderKatexSafe(expr: string, displayMode: boolean): string {
  const normalized = normalizeMathExpression(expr.trim());
  return katex.renderToString(normalized, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: false,
  });
}

/**
 * Render-time raw formula cleaner (outside `$...$` and code blocks):
 * Converts residual raw `E°_{cell}`, `E^0_{cell}`, `E_{cell}`, `E_cell`, `H_2SO_4`,
 * `x^2`, `10^{-5}` into proper React `<sub>`/`<sup>` elements so raw underscores
 * or braces never leak to students on older DB records.
 */
function renderPlainWithSubSup(text: string, keyPrefix: string): ReactNode {
  const normalized = text
    .replace(/\\(?:text|mathrm|ce)\{([^{}]+)\}/g, "$1")
    .replace(/\btext\s*\{\s*([A-Za-z0-9/\s°-]+?)\s*\}/g, "$1")
    .replace(/\btext\s+(mol|atm|mL|L|g|kg|Pa|kJ|m\/s|s|K|M|N)\b/g, "$1")
    .replace(/E\^\{?0\}?_\{?cell\}?/g, "E°_{cell}")
    .replace(/\bE°cell\b/g, "E°_{cell}")
    .replace(/\bE_cell\b/g, "E_{cell}");

  const tokenRegex =
    /(?<![A-Za-z0-9:/])(M|RT|PV|nRT|P|V|n|1|3|2|5)\/(RT|M|nT|V|P|2|3|4|6)(?![A-Za-z0-9/])|([A-Za-z][°]?)_\{([^}]+)\}|([A-Za-z][°]?)_([A-Za-z0-9+-]+)|\^\{([^}]+)\}|\^([0-9+-]+)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${idx++}`}>
          {normalized.slice(lastIndex, match.index)}
        </Fragment>
      );
    }

    if (match[1] && match[2]) {
      // Stacked board-style inline fraction (e.g. M/RT, +1/2)
      nodes.push(
        <span
          key={`${keyPrefix}-f-${idx++}`}
          className="mx-0.5 inline-flex flex-col items-center align-middle text-[0.82em] leading-none"
        >
          <span className="border-b border-current px-0.5 pb-[1px]">
            {match[1]}
          </span>
          <span className="px-0.5 pt-[1px]">{match[2]}</span>
        </span>
      );
    } else if (match[3] && match[4]) {
      nodes.push(
        <Fragment key={`${keyPrefix}-s-${idx++}`}>
          {match[3]}
          <sub>{match[4]}</sub>
        </Fragment>
      );
    } else if (match[5] && match[6]) {
      nodes.push(
        <Fragment key={`${keyPrefix}-s-${idx++}`}>
          {match[5]}
          <sub>{match[6]}</sub>
        </Fragment>
      );
    } else if (match[7] || match[8]) {
      nodes.push(
        <sup key={`${keyPrefix}-p-${idx++}`}>{match[7] ?? match[8]}</sup>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex === 0) return normalized;
  if (lastIndex < normalized.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-end`}>{normalized.slice(lastIndex)}</Fragment>
    );
  }
  return nodes;
}

function renderInlineSegment(segment: string, keyPrefix: string) {
  const normalized = normalizeEscapedMathDelimiters(segment);
  const parts = normalized.split(INLINE_TOKEN_REGEX);

  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-tok-${idx}`;

    if (part.startsWith("$$") && part.endsWith("$$") && part.length > 4) {
      const expr = part.slice(2, -2);
      return (
        <span
          key={key}
          className="my-1 block overflow-x-auto text-center"
          dangerouslySetInnerHTML={{ __html: renderKatexSafe(expr, true) }}
        />
      );
    }

    if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
      const expr = part.slice(1, -1);
      return (
        <span
          key={key}
          dangerouslySetInnerHTML={{ __html: renderKatexSafe(expr, false) }}
        />
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      const codeText = part.slice(1, -1);
      return (
        <code
          key={key}
          className="mx-0.5 rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em] text-slate-900 print:border print:border-slate-300 print:bg-slate-100"
        >
          {codeText}
        </code>
      );
    }

    return <Fragment key={key}>{renderPlainWithSubSup(part, key)}</Fragment>;
  });
}

function isMarkdownTableSeparator(line: string): boolean {
  return /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
}

function isMarkdownPipeRow(line: string): boolean {
  return line.includes("|") && line.trim().replace(/\|/g, "").trim().length > 0;
}

function parsePipeCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => formatChemAndSubscripts(cell.trim()));
}

function renderSingleTextLine(line: string, key: string): ReactNode {
  const pieces = line.split(PLACEHOLDER_SPLIT_REGEX);
  if (pieces.length === 1) {
    return (
      <p key={key} className="py-0.5 leading-[1.8]">
        {renderInlineSegment(line, key)}
      </p>
    );
  }

  return (
    <Fragment key={key}>
      {pieces.map((piece, pIdx) => {
        const pieceKey = `${key}-p-${pIdx}`;
        const pTrim = piece.trim();
        if (!pTrim) return null;

        if (pTrim.startsWith("[চিত্র যুক্ত করুন") && pTrim.endsWith("]")) {
          return (
            <div
              key={pieceKey}
              className="my-2 flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 px-4 py-3 text-center text-xs font-medium leading-[1.8] text-slate-700 break-inside-avoid print:rounded print:bg-slate-50 print:text-black"
            >
              <ImageIcon
                className="h-4 w-4 shrink-0 text-slate-500"
                aria-hidden="true"
              />
              <span>{renderInlineSegment(pTrim, pieceKey)}</span>
            </div>
          );
        }

        return (
          <p key={pieceKey} className="py-0.5 leading-[1.8]">
            {renderInlineSegment(piece, pieceKey)}
          </p>
        );
      })}
    </Fragment>
  );
}

function renderTextBlock(blockText: string, keyPrefix: string): ReactNode[] {
  const lines = blockText.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      nodes.push(<div key={`${keyPrefix}-sp-${i}`} className="h-1.5" aria-hidden="true" />);
      i++;
      continue;
    }

    // 1. Markdown pipe table -> clean HTML table
    if (
      i + 1 < lines.length &&
      isMarkdownPipeRow(line) &&
      isMarkdownTableSeparator(lines[i + 1])
    ) {
      const headers = parsePipeCells(line);
      const bodyRows: string[][] = [];
      i += 2;
      while (i < lines.length && isMarkdownPipeRow(lines[i])) {
        bodyRows.push(parsePipeCells(lines[i]));
        i++;
      }

      nodes.push(
        <div
          key={`${keyPrefix}-tbl-${i}`}
          className="my-2 overflow-x-auto bg-white break-inside-avoid"
        >
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="bg-white">
                {headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className="border border-black px-2 py-1 font-bold text-black"
                  >
                    {renderInlineSegment(h, `${keyPrefix}-th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="bg-white">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="border border-black px-2 py-1 text-black"
                    >
                      {renderInlineSegment(
                        cell,
                        `${keyPrefix}-td-${i}-${rIdx}-${cIdx}`
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 2. Bullet list (`- ...` or `• ...`)
    if (/^[-•]\s+/.test(trimmed)) {
      const bulletItems: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-•]\s+/.test(lines[i].trim())) {
        bulletItems.push(lines[i].trim().replace(/^[-•]\s+/, ""));
        i++;
      }

      nodes.push(
        <ul
          key={`${keyPrefix}-ul-${startIdx}`}
          className="my-1 list-disc space-y-1 pl-5 leading-[1.8]"
        >
          {bulletItems.map((item, bIdx) => (
            <li key={bIdx} className="py-0.5">
              {renderInlineSegment(item, `${keyPrefix}-li-${startIdx}-${bIdx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 3. Regular paragraph / placeholder line
    nodes.push(renderSingleTextLine(line, `${keyPrefix}-line-${i}`));
    i++;
  }

  return nodes;
}

export function RichQuestionText({
  text,
  className = "",
}: RichQuestionTextProps) {
  const cleanText = normalizeQuestionContent(text);
  if (!cleanText.trim()) return null;

  const segments: Array<
    | { type: "text"; content: string }
    | { type: "code"; lang: string; content: string }
  > = [];

  const fencedCodeRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fencedCodeRegex.exec(cleanText)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: "text",
        content: cleanText.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: "code",
      lang: (match[1] || "code").trim(),
      content: match[2].replace(/\r?\n$/, ""),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleanText.length) {
    segments.push({
      type: "text",
      content: cleanText.slice(lastIndex),
    });
  }

  return (
    <div className={`space-y-1.5 leading-[1.8] ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === "code") {
          return (
            <div
              key={`code-${idx}`}
              className="my-2 break-inside-avoid rounded-xl border border-slate-800 bg-slate-950 print:rounded print:border-slate-400 print:bg-slate-100"
            >
              <div className="flex items-center gap-1.5 border-b border-slate-800 bg-slate-900 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-400 print:border-slate-300 print:bg-slate-200 print:text-black">
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{seg.lang}</span>
              </div>
              <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed text-slate-100 print:p-2.5 print:text-[11px] print:text-black">
                <code>{seg.content}</code>
              </pre>
            </div>
          );
        }

        return (
          <Fragment key={`txt-${idx}`}>
            {renderTextBlock(seg.content, `txt-${idx}`)}
          </Fragment>
        );
      })}
    </div>
  );
}
