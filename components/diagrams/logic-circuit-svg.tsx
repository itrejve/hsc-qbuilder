"use client";

import { AlertTriangle } from "lucide-react";
import {
  validateLogicCircuit,
  type LogicCircuitDiagram,
} from "@/lib/types/diagram";

interface Point {
  x: number;
  y: number;
}

const GATE_W = 54;
const GATE_H = 38;
const BUBBLE_R = 4.5;
const COL_SPACING = 138;
const ROW_SPACING = 72;
const LEFT_PAD = 56;
const TOP_PAD = 36;

function renderGateShape(
  gate: LogicCircuitDiagram["gates"][number]["gate"],
  x: number,
  y: number
) {
  const top = y - GATE_H / 2;
  const bottom = y + GATE_H / 2;
  const right = x + GATE_W;
  const hasBubble =
    gate === "NOT" || gate === "NAND" || gate === "NOR" || gate === "XNOR";
  const bodyRight = hasBubble ? right - BUBBLE_R * 2 : right;
  const stroke = "#0F172A";

  if (gate === "NOT") {
    return (
      <g>
        <polygon
          points={`${x},${top + 4} ${bodyRight},${y} ${x},${bottom - 4}`}
          fill="#FFFFFF"
          stroke={stroke}
          strokeWidth={1.8}
        />
        <circle
          cx={bodyRight + BUBBLE_R}
          cy={y}
          r={BUBBLE_R}
          fill="#FFFFFF"
          stroke={stroke}
          strokeWidth={1.8}
        />
      </g>
    );
  }

  if (gate === "AND" || gate === "NAND") {
    const midX = x + (bodyRight - x) * 0.52;
    const r = GATE_H / 2;
    const d = `M ${x} ${top} L ${midX} ${top} A ${bodyRight - midX} ${r} 0 0 1 ${midX} ${bottom} L ${x} ${bottom} Z`;
    return (
      <g>
        <path d={d} fill="#FFFFFF" stroke={stroke} strokeWidth={1.8} />
        {hasBubble && (
          <circle
            cx={bodyRight + BUBBLE_R}
            cy={y}
            r={BUBBLE_R}
            fill="#FFFFFF"
            stroke={stroke}
            strokeWidth={1.8}
          />
        )}
      </g>
    );
  }

  // OR, NOR, XOR, XNOR
  const isXor = gate === "XOR" || gate === "XNOR";
  const bodyX = isXor ? x + 7 : x;
  const d = `M ${bodyX} ${top} Q ${bodyX + 18} ${top} ${bodyRight} ${y} Q ${bodyX + 18} ${bottom} ${bodyX} ${bottom} Q ${bodyX + 11} ${y} ${bodyX} ${top} Z`;

  return (
    <g>
      {isXor && (
        <path
          d={`M ${x} ${top} Q ${x + 11} ${y} ${x} ${bottom}`}
          fill="none"
          stroke={stroke}
          strokeWidth={1.8}
        />
      )}
      <path d={d} fill="#FFFFFF" stroke={stroke} strokeWidth={1.8} />
      {hasBubble && (
        <circle
          cx={bodyRight + BUBBLE_R}
          cy={y}
          r={BUBBLE_R}
          fill="#FFFFFF"
          stroke={stroke}
          strokeWidth={1.8}
        />
      )}
    </g>
  );
}

export function LogicCircuitSvg({
  diagram,
  svgId,
}: {
  diagram: LogicCircuitDiagram;
  svgId?: string;
}) {
  const validation = validateLogicCircuit(diagram);

  if (!validation.valid) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <div className="flex items-center gap-1.5 font-semibold">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>লজিক সার্কিট যাচাই প্রয়োজন</span>
        </div>
        <p className="mt-1">{validation.error}</p>
        {diagram.expression && (
          <p className="mt-1 font-mono text-slate-800">{diagram.expression}</p>
        )}
      </div>
    );
  }

  // Group nodes by topological column
  const maxLayer = Math.max(1, ...Array.from(validation.layers.values()));
  const columns = new Map<number, string[]>();
  columns.set(0, [...diagram.inputs]);

  for (let l = 1; l <= maxLayer; l++) {
    columns.set(l, []);
  }
  for (const g of diagram.gates) {
    const l = validation.layers.get(g.id) ?? 1;
    columns.get(l)!.push(g.id);
  }

  const maxRows = Math.max(
    1,
    ...Array.from(columns.values()).map((col) => col.length)
  );
  const svgWidth = LEFT_PAD + (maxLayer + 1) * COL_SPACING + 54;
  const svgHeight = Math.max(150, TOP_PAD * 2 + (maxRows - 1) * ROW_SPACING + 40);

  // Compute deterministic coordinates for every input and gate
  const outputAnchors = new Map<string, Point>();
  const gatePositions = new Map<string, Point>();

  for (let colIdx = 0; colIdx <= maxLayer; colIdx++) {
    const ids = columns.get(colIdx) ?? [];
    const totalColH = (ids.length - 1) * ROW_SPACING;
    const startY = (svgHeight - totalColH) / 2;

    ids.forEach((id, rIdx) => {
      const y = startY + rIdx * ROW_SPACING;
      if (colIdx === 0) {
        outputAnchors.set(id, { x: LEFT_PAD, y });
      } else {
        const x = LEFT_PAD + colIdx * COL_SPACING - GATE_W / 2;
        gatePositions.set(id, { x, y });
        outputAnchors.set(id, { x: x + GATE_W, y });
      }
    });
  }

  // Count fan-out per source to draw junction dots
  const fanOutCount = new Map<string, number>();
  for (const g of diagram.gates) {
    for (const src of g.inputs) {
      fanOutCount.set(src, (fanOutCount.get(src) ?? 0) + 1);
    }
  }

  const finalOutPoint = outputAnchors.get(diagram.output_from);
  const outputLabel = diagram.output_label || "Y";

  return (
    <div className="space-y-2 break-inside-avoid">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 print:border-slate-400">
        <svg
          id={svgId}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="mx-auto block h-auto max-w-full"
          style={{ maxHeight: 300 }}
          role="img"
          aria-label={diagram.title || "লজিক সার্কিট ডায়াগ্রাম"}
        >
          <rect width={svgWidth} height={svgHeight} fill="#FFFFFF" />

          {/* Input Labels & Short Stubs */}
          {diagram.inputs.map((inp) => {
            const pt = outputAnchors.get(inp)!;
            return (
              <g key={`inp-${inp}`}>
                <text
                  x={pt.x - 14}
                  y={pt.y + 5}
                  textAnchor="end"
                  fontSize="14"
                  fontWeight="700"
                  fontFamily="Times New Roman, serif"
                  fill="#0F172A"
                >
                  {inp}
                </text>
                <circle cx={pt.x} cy={pt.y} r={3} fill="#0F172A" />
              </g>
            );
          })}

          {/* Orthogonal Wires */}
          {diagram.gates.map((g, gIdx) => {
            const pos = gatePositions.get(g.id)!;
            const n = g.inputs.length;
            return g.inputs.map((srcId, inpIdx) => {
              const src = outputAnchors.get(srcId)!;
              const offsetY =
                n === 1 ? 0 : ((inpIdx / (n - 1)) - 0.5) * (GATE_H - 14);
              const targetX = pos.x + (g.gate === "OR" || g.gate === "NOR" ? 4 : g.gate === "XOR" || g.gate === "XNOR" ? 3 : 0);
              const targetY = pos.y + offsetY;
              // Stagger elbow X slightly per gate/input so parallel vertical wires don't overlap
              const elbowX =
                src.x +
                Math.max(
                  18,
                  Math.min(
                    pos.x - src.x - 18,
                    (pos.x - src.x) * 0.45 + ((gIdx % 3) - 1) * 8 + inpIdx * 6
                  )
                );

              const showJunction = (fanOutCount.get(srcId) ?? 0) > 1;
              return (
                <g key={`wire-${g.id}-${srcId}-${inpIdx}`}>
                  <polyline
                    points={`${src.x},${src.y} ${elbowX},${src.y} ${elbowX},${targetY} ${targetX},${targetY}`}
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth={1.6}
                    strokeLinejoin="round"
                  />
                  {showJunction && (
                    <circle cx={elbowX} cy={src.y} r={2.8} fill="#0F172A" />
                  )}
                </g>
              );
            });
          })}

          {/* Gate Shapes & Labels */}
          {diagram.gates.map((g) => {
            const pos = gatePositions.get(g.id)!;
            return (
              <g key={`gate-${g.id}`}>
                {renderGateShape(g.gate, pos.x, pos.y)}
                <text
                  x={pos.x + GATE_W / 2 - 2}
                  y={pos.y + GATE_H / 2 + 13}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="Arial, sans-serif"
                  fill="#475569"
                >
                  {g.gate}
                </text>
              </g>
            );
          })}

          {/* Final Output Wire & Label */}
          {finalOutPoint && (
            <g>
              <line
                x1={finalOutPoint.x}
                y1={finalOutPoint.y}
                x2={finalOutPoint.x + 36}
                y2={finalOutPoint.y}
                stroke="#0F172A"
                strokeWidth={1.8}
              />
              <circle
                cx={finalOutPoint.x + 36}
                cy={finalOutPoint.y}
                r={3}
                fill="#0F172A"
              />
              <text
                x={finalOutPoint.x + 46}
                y={finalOutPoint.y + 5}
                textAnchor="start"
                fontSize="15"
                fontWeight="700"
                fontFamily="Times New Roman, serif"
                fill="#0F172A"
              >
                {outputLabel}
              </text>
            </g>
          )}
        </svg>
      </div>

      {diagram.expression && (
        <p className="text-center font-mono text-xs font-semibold text-slate-700 print:text-black">
          বুলিয়ান সমীকরণ: {diagram.expression}
        </p>
      )}
    </div>
  );
}
