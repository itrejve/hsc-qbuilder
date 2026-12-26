"use client";

import { Fragment } from "react";
import type {
  ElectrolysisCellDiagram,
  GalvanicCellDiagram,
  GasContainerDiagram,
  TitrationSetupDiagram,
} from "@/lib/types/diagram";

export type ChemistryApparatusDiagram =
  | GalvanicCellDiagram
  | ElectrolysisCellDiagram
  | TitrationSetupDiagram
  | GasContainerDiagram;

/**
 * Renders chemical formula digits (e.g. N2, O2, ZnSO4, CuSO4, Na2CO3) using
 * true SVG `<tspan>` subscripts so both web view and 2x PNG Word export stay crisp.
 */
function ChemSvgTspans({ text }: { text: string }) {
  // Normalize existing Unicode subscript digits back to ASCII so tspan renders uniformly
  const normalized = text
    .replaceAll("₀", "0")
    .replaceAll("₁", "1")
    .replaceAll("₂", "2")
    .replaceAll("₃", "3")
    .replaceAll("₄", "4")
    .replaceAll("₅", "5")
    .replaceAll("₆", "6")
    .replaceAll("₇", "7")
    .replaceAll("₈", "8")
    .replaceAll("₉", "9");

  const tokens = normalized.split(/([A-Za-z)\]]\d+)/g);

  return (
    <>
      {tokens.map((tok, idx) => {
        if (!tok) return null;
        const m = tok.match(/^([A-Za-z)\]])(\d+)$/);
        if (m) {
          return (
            <Fragment key={idx}>
              {m[1]}
              <tspan dy="3.2" fontSize="0.76em">
                {m[2]}
              </tspan>
              <tspan dy="-3.2" fontSize="0.76em">
                {"\u200B"}
              </tspan>
            </Fragment>
          );
        }
        return <Fragment key={idx}>{tok}</Fragment>;
      })}
    </>
  );
}

function GalvanicCellSvg({
  diagram,
  svgId,
}: {
  diagram: GalvanicCellDiagram;
  svgId?: string;
}) {
  const flowRight = diagram.electron_flow !== "right_to_left";

  return (
    <svg
      id={svgId}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 540 255"
      className="mx-auto block h-auto max-w-full"
      style={{ maxHeight: 270 }}
      role="img"
      aria-label={diagram.title || "গ্যালভানিক কোষ ডায়াগ্রাম"}
    >
      <rect width="540" height="255" fill="#FFFFFF" />

      {/* External Wire + Voltmeter */}
      <polyline
        points="118,95 118,38 244,38"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <polyline
        points="296,38 422,38 422,95"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <circle
        cx="270"
        cy="38"
        r="24"
        fill="#FFFFFF"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <text
        x="270"
        y="43"
        textAnchor="middle"
        fontSize="14"
        fontWeight="700"
        fill="#0F172A"
      >
        {diagram.voltmeter_label || "V"}
      </text>

      {/* Electron Flow Arrow */}
      <g stroke="#0F172A" strokeWidth="1.6" fill="none">
        {flowRight ? (
          <>
            <line x1="158" y1="22" x2="212" y2="22" />
            <polyline points="205,17 213,22 205,27" />
          </>
        ) : (
          <>
            <line x1="212" y1="22" x2="158" y2="22" />
            <polyline points="165,17 157,22 165,27" />
          </>
        )}
      </g>
      <text
        x="185"
        y="15"
        textAnchor="middle"
        fontSize="11"
        fontWeight="600"
        fill="#334155"
      >
        e⁻ প্রবাহ
      </text>

      {/* Left Beaker (Anode) */}
      <rect x="65" y="142" width="140" height="72" fill="#F1F5F9" />
      <polyline
        points="65,112 65,214 205,214 205,112"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.2"
      />
      {/* Anode Plate */}
      <rect
        x="108"
        y="95"
        width="20"
        height="96"
        fill="#CBD5E1"
        stroke="#0F172A"
        strokeWidth="1.8"
      />
      <text
        x="118"
        y="86"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fill="#0F172A"
      >
        {diagram.anode_metal} (−)
      </text>
      <text
        x="135"
        y="233"
        textAnchor="middle"
        fontSize="12"
        fontWeight="600"
        fill="#0F172A"
      >
        <ChemSvgTspans
          text={`${diagram.anode_solution}${diagram.anode_molarity ? ` (${diagram.anode_molarity})` : ""}`}
        />
      </text>
      <text
        x="135"
        y="248"
        textAnchor="middle"
        fontSize="11"
        fill="#475569"
      >
        অ্যানোড অর্ধকোষ
      </text>

      {/* Right Beaker (Cathode) */}
      <rect x="335" y="142" width="140" height="72" fill="#F1F5F9" />
      <polyline
        points="335,112 335,214 475,214 475,112"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.2"
      />
      {/* Cathode Plate */}
      <rect
        x="412"
        y="95"
        width="20"
        height="96"
        fill="#CBD5E1"
        stroke="#0F172A"
        strokeWidth="1.8"
      />
      <text
        x="422"
        y="86"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fill="#0F172A"
      >
        {diagram.cathode_metal} (+)
      </text>
      <text
        x="405"
        y="233"
        textAnchor="middle"
        fontSize="12"
        fontWeight="600"
        fill="#0F172A"
      >
        <ChemSvgTspans
          text={`${diagram.cathode_solution}${diagram.cathode_molarity ? ` (${diagram.cathode_molarity})` : ""}`}
        />
      </text>
      <text
        x="405"
        y="248"
        textAnchor="middle"
        fontSize="11"
        fill="#475569"
      >
        ক্যাথোড অর্ধকোষ
      </text>

      {/* U-Tube Salt Bridge */}
      <path
        d="M 176 168 L 176 108 Q 176 90 196 90 L 344 90 Q 364 90 364 108 L 364 168"
        fill="none"
        stroke="#0F172A"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M 176 168 L 176 108 Q 176 90 196 90 L 344 90 Q 364 90 364 108 L 364 168"
        fill="none"
        stroke="#E2E8F0"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <text
        x="270"
        y="112"
        textAnchor="middle"
        fontSize="11"
        fontWeight="600"
        fill="#0F172A"
      >
        <ChemSvgTspans text={`লবণ সেতু (${diagram.salt_bridge || "KCl"})`} />
      </text>
    </svg>
  );
}

function ElectrolysisCellSvg({
  diagram,
  svgId,
}: {
  diagram: ElectrolysisCellDiagram;
  svgId?: string;
}) {
  return (
    <svg
      id={svgId}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 420 250"
      className="mx-auto block h-auto max-w-full"
      style={{ maxHeight: 260 }}
      role="img"
      aria-label={diagram.title || "তড়িৎ বিশ্লেষণ কোষ ডায়াগ্রাম"}
    >
      <rect width="420" height="250" fill="#FFFFFF" />

      {/* Battery Symbol */}
      <polyline
        points="145,100 145,42 192,42"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <polyline
        points="228,42 275,42 275,100"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2"
      />
      {/* Long line (+) left, short thick line (-) right */}
      <line x1="194" y1="24" x2="194" y2="60" stroke="#0F172A" strokeWidth="2.2" />
      <line x1="205" y1="32" x2="205" y2="52" stroke="#0F172A" strokeWidth="3.5" />
      <line x1="216" y1="24" x2="216" y2="60" stroke="#0F172A" strokeWidth="2.2" />
      <line x1="227" y1="32" x2="227" y2="52" stroke="#0F172A" strokeWidth="3.5" />
      <text x="184" y="34" textAnchor="end" fontSize="13" fontWeight="700" fill="#0F172A">
        +
      </text>
      <text x="236" y="34" textAnchor="start" fontSize="14" fontWeight="700" fill="#0F172A">
        −
      </text>
      <text x="210" y="16" textAnchor="middle" fontSize="11" fontWeight="600" fill="#334155">
        {diagram.battery_label || "ব্যাটারি (DC উৎস)"}
      </text>

      {/* Beaker & Electrolyte */}
      <rect x="85" y="135" width="250" height="80" fill="#F1F5F9" />
      <polyline
        points="85,108 85,215 335,215 335,108"
        fill="none"
        stroke="#0F172A"
        strokeWidth="2.2"
      />

      {/* Anode (+) */}
      <rect
        x="136"
        y="100"
        width="18"
        height="92"
        fill="#CBD5E1"
        stroke="#0F172A"
        strokeWidth="1.8"
      />
      <text x="145" y="92" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
        অ্যানোড (+): {diagram.anode_label}
      </text>

      {/* Cathode (-) */}
      <rect
        x="266"
        y="100"
        width="18"
        height="92"
        fill="#CBD5E1"
        stroke="#0F172A"
        strokeWidth="1.8"
      />
      <text x="275" y="92" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F172A">
        ক্যাথোড (−): {diagram.cathode_label}
      </text>

      {/* Electrolyte Label */}
      <text
        x="210"
        y="236"
        textAnchor="middle"
        fontSize="12"
        fontWeight="600"
        fill="#0F172A"
      >
        <ChemSvgTspans text={`তড়িৎ বিশ্লেষ্য: ${diagram.electrolyte}`} />
      </text>
    </svg>
  );
}

function TitrationSetupSvg({
  diagram,
  svgId,
}: {
  diagram: TitrationSetupDiagram;
  svgId?: string;
}) {
  return (
    <svg
      id={svgId}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 460 286"
      className="mx-auto block h-auto max-w-full"
      style={{ maxHeight: 286 }}
      role="img"
      aria-label={diagram.title || "টাইট্রেশন সেটআপ ডায়াগ্রাম"}
    >
      <rect width="460" height="286" fill="#FFFFFF" />

      {/* Retort Stand */}
      <line x1="78" y1="24" x2="78" y2="262" stroke="#0F172A" strokeWidth="4" />
      <rect x="44" y="258" width="162" height="8" fill="#0F172A" rx="2" />
      {/* Clamp */}
      <line x1="78" y1="84" x2="152" y2="84" stroke="#334155" strokeWidth="3.5" />
      <rect x="148" y="77" width="16" height="14" fill="none" stroke="#334155" strokeWidth="2" />

      {/* Burette */}
      <rect x="150" y="34" width="12" height="104" fill="#F1F5F9" stroke="#0F172A" strokeWidth="1.8" />
      {/* Graduations */}
      {[46, 58, 70, 82, 94, 106, 118, 130].map((y) => (
        <line key={y} x1="150" y1={y} x2="156" y2={y} stroke="#475569" strokeWidth="1" />
      ))}
      {/* Stopcock */}
      <line x1="156" y1="138" x2="156" y2="162" stroke="#0F172A" strokeWidth="2" />
      <rect x="145" y="146" width="22" height="6" fill="#CBD5E1" stroke="#0F172A" strokeWidth="1.5" rx="2" />
      {/* Drops */}
      <circle cx="156" cy="170" r="2.2" fill="#334155" />
      <circle cx="156" cy="180" r="2.2" fill="#334155" />

      {/* Conical Flask */}
      <path
        d="M 146 184 L 146 196 L 116 244 Q 114 250 122 250 L 190 250 Q 198 250 196 244 L 166 196 L 166 184"
        fill="#FFFFFF"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <path
        d="M 128 224 L 184 224 L 195 245 Q 196 249 190 249 L 122 249 Q 116 249 117 245 Z"
        fill="#E2E8F0"
      />

      {/* Callout Labels on Right (clear of stand base bar) */}
      <line x1="166" y1="74" x2="216" y2="74" stroke="#64748B" strokeDasharray="3 3" />
      <text x="222" y="68" fontSize="12" fontWeight="700" fill="#0F172A">
        <ChemSvgTspans text={`ব্যুরেট দ্রবণ: ${diagram.burette_solution}`} />
      </text>
      <text x="222" y="85" fontSize="11" fill="#334155">
        {[
          diagram.burette_molarity ? `ঘনমাত্রা: ${diagram.burette_molarity}` : "",
          diagram.burette_volume ? `আয়তন: ${diagram.burette_volume}` : "",
        ]
          .filter(Boolean)
          .join(" | ")}
      </text>

      <line x1="170" y1="149" x2="216" y2="149" stroke="#64748B" strokeDasharray="3 3" />
      <text x="222" y="153" fontSize="11" fontWeight="600" fill="#334155">
        স্টপকক
      </text>

      <line x1="194" y1="220" x2="216" y2="220" stroke="#64748B" strokeDasharray="3 3" />
      <text x="222" y="208" fontSize="12" fontWeight="700" fill="#0F172A">
        <ChemSvgTspans text={`কনিক্যাল ফ্লাস্ক: ${diagram.flask_solution}`} />
      </text>
      <text x="222" y="225" fontSize="11" fill="#334155">
        {[
          diagram.flask_molarity ? `ঘনমাত্রা: ${diagram.flask_molarity}` : "",
          diagram.flask_volume ? `আয়তন: ${diagram.flask_volume}` : "",
        ]
          .filter(Boolean)
          .join(" | ")}
      </text>
      {diagram.indicator && (
        <text x="222" y="243" fontSize="11" fontWeight="600" fill="#047857">
          নির্দেশক: {diagram.indicator}
        </text>
      )}
    </svg>
  );
}

function GasContainerSvg({
  diagram,
  svgId,
}: {
  diagram: GasContainerDiagram;
  svgId?: string;
}) {
  const count = diagram.containers.length;
  const boxW = 148;
  const gap = diagram.connected_stopcock ? 64 : 32;
  const padX = 28;
  const svgWidth = padX * 2 + count * boxW + Math.max(0, count - 1) * gap;
  const svgHeight = 205;

  return (
    <svg
      id={svgId}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      className="mx-auto block h-auto max-w-full"
      style={{ maxHeight: 220 }}
      role="img"
      aria-label={diagram.title || "গ্যাস পাত্র ডায়াগ্রাম"}
    >
      <rect width={svgWidth} height={svgHeight} fill="#FFFFFF" />

      {diagram.containers.map((c, idx) => {
        const x = padX + idx * (boxW + gap);
        const cx = x + boxW / 2;
        const lines = [
          c.pressure ? `P = ${c.pressure}` : "",
          c.volume ? `V = ${c.volume}` : "",
          c.temperature ? `T = ${c.temperature}` : "",
          c.amount ? c.amount : "",
        ].filter(Boolean);

        return (
          <g key={c.id}>
            {/* Connecting tube + stopcock to next container */}
            {diagram.connected_stopcock && idx < count - 1 && (
              <g>
                <line
                  x1={x + boxW}
                  y1="100"
                  x2={x + boxW + gap}
                  y2="100"
                  stroke="#0F172A"
                  strokeWidth="6"
                />
                <line
                  x1={x + boxW}
                  y1="100"
                  x2={x + boxW + gap}
                  y2="100"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                />
                <rect
                  x={x + boxW + gap / 2 - 8}
                  y="88"
                  width="16"
                  height="24"
                  fill="#E2E8F0"
                  stroke="#0F172A"
                  strokeWidth="1.6"
                  rx="2"
                />
                <text
                  x={x + boxW + gap / 2}
                  y="78"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#334155"
                >
                  {diagram.stopcock_label || "স্টপকক"}
                </text>
              </g>
            )}

            {/* Cylinder / Vessel */}
            <rect
              x={x}
              y="38"
              width={boxW}
              height="136"
              rx="14"
              fill="#F8FAFC"
              stroke="#0F172A"
              strokeWidth="2"
            />
            <text
              x={cx}
              y="28"
              textAnchor="middle"
              fontSize="13"
              fontWeight="700"
              fill="#0F172A"
            >
              পাত্র {c.id}
            </text>
            <text
              x={cx}
              y="66"
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill="#065F46"
            >
              <ChemSvgTspans text={c.gas_name} />
            </text>
            {lines.map((line, lIdx) => (
              <text
                key={lIdx}
                x={cx}
                y={90 + lIdx * 20}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="500"
                fill="#1E293B"
              >
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function ChemistryApparatusSvg({
  diagram,
  svgId,
}: {
  diagram: ChemistryApparatusDiagram;
  svgId?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 break-inside-avoid print:border-slate-400">
      {diagram.type === "galvanic_cell" && (
        <GalvanicCellSvg diagram={diagram} svgId={svgId} />
      )}
      {diagram.type === "electrolysis_cell" && (
        <ElectrolysisCellSvg diagram={diagram} svgId={svgId} />
      )}
      {diagram.type === "titration_setup" && (
        <TitrationSetupSvg diagram={diagram} svgId={svgId} />
      )}
      {diagram.type === "gas_container" && (
        <GasContainerSvg diagram={diagram} svgId={svgId} />
      )}
    </div>
  );
}
