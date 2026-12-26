import { formatChemAndSubscripts } from "@/lib/content/normalize";
import type {
  BiologySchematicDiagram,
  BohrAtomDiagram,
  CoordinateGraphDiagram,
  ElectrolysisCellDiagram,
  FlowchartDiagram,
  GalvanicCellDiagram,
  GasContainerDiagram,
  LogicCircuitDiagram,
  OrganicReactionDiagram,
  PhysicsCircuitDiagram,
  PhysicsOpticsMechanicsDiagram,
  QuestionDiagram,
  TitrationSetupDiagram,
  VennDiagram,
} from "@/lib/types/diagram";

function escXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanLabel(raw?: string | null): string {
  if (!raw) return "";
  return formatChemAndSubscripts(
    raw
      .replace(/ব্যুরেট/g, "বুরেট")
      .replace(/->/g, "→")
      .trim()
  );
}

/**
 * Formats organic reaction arrow reagents/conditions (e.g. `HNO_3 + H_2SO_4` -> `HNO₃ + H₂SO₄`, `->` -> `→`).
 */
export function formatReagentLabel(raw?: string | null): string {
  if (!raw) return "";
  const subDigits: Record<string, string> = {
    "0": "₀",
    "1": "₁",
    "2": "₂",
    "3": "₃",
    "4": "₄",
    "5": "₅",
    "6": "₆",
    "7": "₇",
    "8": "₈",
    "9": "₉",
  };
  let s = raw
    .replace(/ব্যুরেট/g, "বুরেট")
    .replace(/->/g, "→")
    .replace(/\\text\{([^}]+)\}/g, "$1")
    .replace(/\\ce\{([^}]+)\}/g, "$1")
    .replace(/\$/g, "")
    .trim();

  // Convert raw `_2`, `_{2}`, `_3` inside chemical formulas like HNO_3 + H_2SO_4
  s = s.replace(/_\{?([0-9]+)\}?/g, (_m, digits: string) =>
    digits
      .split("")
      .map((d) => subDigits[d] ?? d)
      .join("")
  );

  return formatChemAndSubscripts(s);
}

/**
 * Repairs common AI SMILES mistakes for HSC organic chemistry:
 * - Alkene products (e.g. propene `CH3-CH=CH2` / `প্রোপিন`) mistakenly sent as `CCC` -> `CC=C`
 * - Alkyne products (e.g. ethyne/propyne) mistakenly sent without `#` -> `C#C` / `CC#C`
 * - Condensed formulas sent in SMILES field (`CH3CH=CH2`, `CH2=CH2`, `CH3CH2CH2Br`) -> valid SMILES
 */
export function repairOrganicSmiles(
  smiles: string,
  formula?: string | null,
  label?: string | null
): string {
  const s = (smiles ?? "").trim();
  const hint = `${s} ${formula ?? ""} ${label ?? ""}`;

  // Convert common condensed formulas if placed directly in smiles
  const compact = s.replace(/\s+/g, "").replace(/–|−/g, "-");
  if (/^CH3-?CH=CH2$/i.test(compact)) return "CC=C";
  if (/^CH2=CH-?CH3$/i.test(compact)) return "C=CC";
  if (/^CH2=CH2$/i.test(compact)) return "C=C";
  if (/^CH3-?CH2-?CH=CH2$/i.test(compact)) return "CCC=C";
  if (/^CH3-?CH=CH-?CH3$/i.test(compact)) return "CC=CC";
  if (/^CH[≡#]CH$/i.test(compact)) return "C#C";
  if (/^CH3-?C[≡#]CH$/i.test(compact)) return "CC#C";
  if (/^CH3-?CH2-?CH2-?Br$/i.test(compact)) return "CCCBr";
  if (/^CH3-?CH2-?Br$/i.test(compact)) return "CCBr";
  if (/^CH3-?CH2-?COOH$/i.test(compact)) return "CCC(=O)O";
  if (/^CH3-?COOH$/i.test(compact)) return "CC(=O)O";

  // Detect alkene hint when SMILES accidentally omitted double bond `=`
  const hintsAlkene =
    /=|প্রোপিন|ইথিন|বিউটিন|অ্যালকিন|propene|ethene|butene|\bC3H6\b|\bC2H4\b|\bC4H8\b|C₃H₆|C₂H₄|C₄H₈/i.test(
      hint
    );
  if (hintsAlkene && !s.includes("=") && !s.includes("#")) {
    if (s === "CCC" || /প্রোপিন|propene|C3H6|C₃H₆/i.test(hint)) return "CC=C";
    if (s === "CC" || /ইথিন|ethene|C2H4|C₂H₄/i.test(hint)) return "C=C";
    if (s === "CCCC" || /বিউটিন|butene|C4H8|C₄H₈/i.test(hint)) return "CCC=C";
  }

  // Detect alkyne hint when SMILES accidentally omitted triple bond `#`
  const hintsAlkyne =
    /≡|#|প্রোপাইন|ইথাইন|বিউটাইন|অ্যালকাইন|propyne|ethyne|butyne|\bC2H2\b|\bC3H4\b|C₂H₂|C₃H₄/i.test(
      hint
    );
  if (hintsAlkyne && !s.includes("#")) {
    if (s === "CC" || /ইথাইন|ethyne|C2H2|C₂H₂/i.test(hint)) return "C#C";
    if (s === "CCC" || /প্রোপাইন|propyne|C3H4|C₃H₄/i.test(hint)) return "CC#C";
  }

  return s;
}

const COMPOUND_ANSWER_LEAK_NAMES =
  /(?:প্রোপিন|ইথিন|বিউটিন|প্রোপাইন|ইথাইন|প্রোপানয়িক\s*এসিড|ইথানয়িক\s*এসিড|নাইট্রোবেনজিন|অ্যানিলিন|ফেনল|বেনজালডিহাইড|অ্যাসিটোন|ইথানল|প্রোপানল|মিথানল)/i;

/**
 * Prevents leaking hidden product names beneath organic reaction molecules
 * when the question asks students to identify the compound (e.g. যৌগ 'X' / উৎপাদ).
 */
export function sanitizeOrganicCaption(
  mol: OrganicReactionDiagram["steps"][number]["products"][number],
  options?: { stimulusText?: string | null; subQuestionsText?: string | null }
): string {
  const rawCaption = cleanLabel(mol.label || mol.formula || "");
  if (!rawCaption) return "";

  const stim = options?.stimulusText ?? "";
  const subQ = options?.subQuestionsText ?? "";
  const asksIdentification =
    /(?:শনাক্ত|যৌগ\s*['‘"]?[A-Zক-ঘ]['’"]?|উৎপাদ\s*['‘"]?[A-Zক-ঘ]['’"]?|কোন\s*যৌগ|নাম\s*লেখ)/i.test(
      subQ
    );

  if (asksIdentification && COMPOUND_ANSWER_LEAK_NAMES.test(rawCaption)) {
    const matched = rawCaption.match(COMPOUND_ANSWER_LEAK_NAMES)?.[0] ?? "";
    if (matched && !stim.includes(matched)) {
      const symbolMatch = rawCaption.match(/\b([A-Z])\b/);
      return symbolMatch ? `যৌগ ${symbolMatch[1]}` : "উৎপাদ";
    }
  }

  return rawCaption;
}

const SVG_FONT = "'Hind Siliguri', 'Nirmala UI', 'Times New Roman', sans-serif";

function renderGasContainerSvg(d: GasContainerDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 480;
  const height = 220;
  const title = cleanLabel(d.title || "গ্যাস সিলিন্ডার ও স্টপকক সংযোগ");
  const c1 = d.containers[0];
  const c2 = d.containers[1];
  const valveLabel = cleanLabel(d.stopcock_label || "স্টপকক");

  const renderBulb = (
    cx: number,
    cy: number,
    c: GasContainerDiagram["containers"][number] | undefined,
    fallbackLabel: string
  ) => {
    const lbl = cleanLabel(c?.id ? `পাত্র ${c.id}` : fallbackLabel);
    const gas = cleanLabel(c?.gas_name || "");
    const lines = [
      c?.pressure ? `P = ${cleanLabel(c.pressure)}` : "",
      c?.volume ? `V = ${cleanLabel(c.volume)}` : "",
      c?.temperature ? `T = ${cleanLabel(c.temperature)}` : "",
      c?.amount ? `m/n = ${cleanLabel(c.amount)}` : "",
    ].filter(Boolean);

    return `
      <circle cx="${cx}" cy="${cy}" r="58" fill="#FFFFFF" stroke="#000000" stroke-width="2.2"/>
      <text x="${cx}" y="${cy - 34}" text-anchor="middle" font-size="13" font-weight="700" fill="#000000">${escXml(lbl)}</text>
      ${gas ? `<text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#000000">${escXml(gas)}</text>` : ""}
      ${lines
        .slice(0, 3)
        .map(
          (ln, i) =>
            `<text x="${cx}" y="${cy + 6 + i * 16}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#000000">${escXml(ln)}</text>`
        )
        .join("")}
    `;
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="24" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <!-- Connecting glass tube -->
    <rect x="172" y="114" width="136" height="12" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
    <!-- Stopcock valve -->
    <line x1="240" y1="92" x2="240" y2="144" stroke="#0F172A" stroke-width="2.4"/>
    <rect x="226" y="86" width="28" height="8" rx="3" fill="#0F172A"/>
    <circle cx="240" cy="120" r="8" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
    <line x1="234" y1="114" x2="246" y2="126" stroke="#0F172A" stroke-width="2"/>
    <text x="240" y="164" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(valveLabel)}</text>
    ${renderBulb(116, 120, c1, "পাত্র A")}
    ${renderBulb(364, 120, c2, "পাত্র B")}
  </svg>`;

  return { svg, width, height };
}

function renderTitrationSetupSvg(d: TitrationSetupDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = 240;
  const title = cleanLabel(d.title || "টাইট্রেশন সেটআপ");
  const buretteSol = cleanLabel(d.burette_solution);
  const buretteInfo = [cleanLabel(d.burette_volume), cleanLabel(d.burette_molarity)]
    .filter(Boolean)
    .join(", ");
  const flaskSol = cleanLabel(d.flask_solution);
  const flaskInfo = [cleanLabel(d.flask_volume), cleanLabel(d.flask_molarity)]
    .filter(Boolean)
    .join(", ");
  const indicator = cleanLabel(d.indicator);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <!-- Retort stand base & vertical rod -->
    <rect x="64" y="216" width="160" height="8" rx="2" fill="#334155"/>
    <rect x="86" y="38" width="6" height="178" fill="#334155"/>
    <!-- Clamp arm -->
    <rect x="92" y="76" width="62" height="5" fill="#475569"/>
    <!-- Burette body (pure monochrome board line-art) -->
    <rect x="154" y="42" width="16" height="86" fill="#FFFFFF" stroke="#000000" stroke-width="2"/>
    <rect x="156" y="64" width="12" height="62" fill="#F2F2F2"/>
    <!-- Graduations -->
    <line x1="154" y1="54" x2="162" y2="54" stroke="#000000" stroke-width="1"/>
    <line x1="154" y1="68" x2="164" y2="68" stroke="#000000" stroke-width="1"/>
    <line x1="154" y1="82" x2="162" y2="82" stroke="#000000" stroke-width="1"/>
    <line x1="154" y1="96" x2="164" y2="96" stroke="#000000" stroke-width="1"/>
    <line x1="154" y1="110" x2="162" y2="110" stroke="#000000" stroke-width="1"/>
    <!-- Burette stopcock & tip -->
    <line x1="146" y1="133" x2="178" y2="133" stroke="#000000" stroke-width="3"/>
    <polygon points="158,128 166,128 163,147 161,147" fill="#FFFFFF" stroke="#000000" stroke-width="1.6"/>
    <!-- Drop -->
    <circle cx="162" cy="154" r="2.6" fill="#000000"/>
    <!-- Conical flask -->
    <path d="M152 160 L172 160 L172 174 L196 212 Q198 215 193 215 L131 215 Q126 215 128 212 L152 174 Z" fill="#FFFFFF" stroke="#000000" stroke-width="2"/>
    <path d="M140 194 L184 194 L194 213 L130 213 Z" fill="#EFEFEF"/>
    <!-- Labels (right side) -->
    <line x1="172" y1="78" x2="218" y2="78" stroke="#000000" stroke-width="1.2" stroke-dasharray="3,2"/>
    <text x="224" y="74" font-size="12.5" font-weight="700" fill="#000000">বুরেট: ${escXml(buretteSol)}</text>
    ${buretteInfo ? `<text x="224" y="92" font-size="11.5" font-weight="600" fill="#000000">${escXml(buretteInfo)}</text>` : ""}
    <text x="184" y="136" font-size="11" font-weight="600" fill="#000000">← স্টপকক</text>
    <line x1="190" y1="198" x2="218" y2="198" stroke="#000000" stroke-width="1.2" stroke-dasharray="3,2"/>
    <text x="224" y="194" font-size="12.5" font-weight="700" fill="#000000">কনিক্যাল ফ্লাস্ক: ${escXml(flaskSol)}</text>
    ${flaskInfo ? `<text x="224" y="211" font-size="11.5" font-weight="600" fill="#000000">${escXml(flaskInfo)}</text>` : ""}
    ${indicator ? `<text x="224" y="228" font-size="11" font-weight="600" fill="#000000">নির্দেশক: ${escXml(indicator)}</text>` : ""}
  </svg>`;

  return { svg, width, height };
}

function renderElectrolysisCellSvg(d: ElectrolysisCellDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = 225;
  const title = cleanLabel(d.title || "তড়িৎ বিশ্লেষণ কোষ");
  const anode = cleanLabel(d.anode_label || "অ্যানোড (+)");
  const cathode = cleanLabel(d.cathode_label || "ক্যাথোড (-)");
  const electrolyte = cleanLabel(d.electrolyte);
  const battery = cleanLabel(d.battery_label || "ব্যাটারি");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <!-- Top wire & Battery symbol -->
    <polyline points="175,92 175,48 216,48" fill="none" stroke="#0F172A" stroke-width="2"/>
    <polyline points="285,92 285,48 244,48" fill="none" stroke="#0F172A" stroke-width="2"/>
    <line x1="216" y1="36" x2="216" y2="60" stroke="#0F172A" stroke-width="2.5"/>
    <line x1="226" y1="42" x2="226" y2="54" stroke="#0F172A" stroke-width="3.5"/>
    <line x1="234" y1="36" x2="234" y2="60" stroke="#0F172A" stroke-width="2.5"/>
    <line x1="244" y1="42" x2="244" y2="54" stroke="#0F172A" stroke-width="3.5"/>
    <text x="206" y="42" text-anchor="end" font-size="12" font-weight="700" fill="#0F172A">+</text>
    <text x="254" y="42" text-anchor="start" font-size="13" font-weight="700" fill="#0F172A">−</text>
    <text x="230" y="75" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(battery)}</text>
    <!-- Beaker (pure monochrome) -->
    <path d="M126 98 L126 196 Q126 202 132 202 L328 202 Q334 202 334 196 L334 98" fill="none" stroke="#000000" stroke-width="2.4"/>
    <!-- Electrolyte fill -->
    <rect x="129" y="130" width="202" height="70" fill="#F2F2F2"/>
    <line x1="129" y1="130" x2="331" y2="130" stroke="#000000" stroke-width="1.5" stroke-dasharray="4,3"/>
    <!-- Electrodes -->
    <rect x="167" y="92" width="16" height="82" fill="#D9D9D9" stroke="#000000" stroke-width="2"/>
    <rect x="277" y="92" width="16" height="82" fill="#BFBFBF" stroke="#000000" stroke-width="2"/>
    <!-- Labels -->
    <text x="116" y="114" text-anchor="end" font-size="12" font-weight="700" fill="#000000">${escXml(anode)}</text>
    <text x="344" y="114" text-anchor="start" font-size="12" font-weight="700" fill="#000000">${escXml(cathode)}</text>
    <text x="230" y="192" text-anchor="middle" font-size="12" font-weight="700" fill="#000000">${escXml(electrolyte)}</text>
  </svg>`;

  return { svg, width, height };
}

function renderGalvanicCellSvg(d: GalvanicCellDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 480;
  const height = 235;
  const title = cleanLabel(d.title || "গ্যালভানিক / ড্যানিয়েল কোষ");
  const anodeMetal = cleanLabel(d.anode_metal || "Zn");
  const anodeSol = cleanLabel(d.anode_solution || "ZnSO₄");
  const cathodeMetal = cleanLabel(d.cathode_metal || "Cu");
  const cathodeSol = cleanLabel(d.cathode_solution || "CuSO₄");
  const saltBridge = cleanLabel(d.salt_bridge || "লবণ সেতু (KCl)");
  const voltmeter = cleanLabel(d.voltmeter_label || "V");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <!-- Wires & Voltmeter -->
    <polyline points="108,108 108,52 222,52" fill="none" stroke="#0F172A" stroke-width="2"/>
    <polyline points="372,108 372,52 258,52" fill="none" stroke="#0F172A" stroke-width="2"/>
    <circle cx="240" cy="52" r="18" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.2"/>
    <text x="240" y="57" text-anchor="middle" font-size="13" font-weight="700" fill="#0F172A">${escXml(voltmeter)}</text>
    <!-- Left Beaker (Anode, pure monochrome) -->
    <path d="M64 114 L64 202 Q64 208 70 208 L194 208 Q200 208 200 202 L200 114" fill="none" stroke="#000000" stroke-width="2.2"/>
    <rect x="67" y="142" width="130" height="64" fill="#F2F2F2"/>
    <rect x="100" y="106" width="16" height="74" fill="#CCCCCC" stroke="#000000" stroke-width="2"/>
    <text x="108" y="98" text-anchor="middle" font-size="12" font-weight="700" fill="#000000">${escXml(anodeMetal)} (−)</text>
    <text x="132" y="198" text-anchor="middle" font-size="11.5" font-weight="700" fill="#000000">${escXml(anodeSol)}</text>
    <!-- Right Beaker (Cathode, pure monochrome) -->
    <path d="M280 114 L280 202 Q280 208 286 208 L410 208 Q416 208 416 202 L416 114" fill="none" stroke="#000000" stroke-width="2.2"/>
    <rect x="283" y="142" width="130" height="64" fill="#EFEFEF"/>
    <rect x="364" y="106" width="16" height="74" fill="#A6A6A6" stroke="#000000" stroke-width="2"/>
    <text x="372" y="98" text-anchor="middle" font-size="12" font-weight="700" fill="#000000">${escXml(cathodeMetal)} (+)</text>
    <text x="348" y="198" text-anchor="middle" font-size="11.5" font-weight="700" fill="#000000">${escXml(cathodeSol)}</text>
    <!-- U-shaped Salt Bridge -->
    <path d="M172 162 L172 104 Q172 90 186 90 L294 90 Q308 90 308 104 L308 162" fill="none" stroke="#000000" stroke-width="14" stroke-linecap="round"/>
    <path d="M172 162 L172 104 Q172 90 186 90 L294 90 Q308 90 308 104 L308 162" fill="none" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round"/>
    <text x="240" y="114" text-anchor="middle" font-size="11" font-weight="700" fill="#000000">${escXml(saltBridge)}</text>
  </svg>`;

  return { svg, width, height };
}

function renderLogicCircuitFallbackSvg(d: LogicCircuitDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = Math.max(170, 56 + d.inputs.length * 36);
  const title = cleanLabel(d.title || "লজিক গেট সার্কিট");
  const inputNodes = d.inputs.map((inp, idx) => {
    const y = 60 + idx * 34;
    return `
      <text x="26" y="${y + 4}" font-size="13" font-weight="700" fill="#0F172A">${escXml(inp)}</text>
      <line x1="46" y1="${y}" x2="140" y2="${y}" stroke="#0F172A" stroke-width="2"/>
    `;
  });
  const midY = 60 + ((d.inputs.length - 1) * 34) / 2;
  const gateText = d.gates.map((g) => g.gate).slice(0, 3).join(" → ");
  const outLabel = cleanLabel(d.output_label || "Y");
  const expr = d.expression ? cleanLabel(d.expression) : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="24" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    ${inputNodes.join("")}
    <rect x="140" y="${Math.max(42, midY - 26)}" width="160" height="52" rx="10" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.2"/>
    <text x="220" y="${midY + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="#0F172A">${escXml(gateText)}</text>
    <line x1="300" y1="${midY}" x2="390" y2="${midY}" stroke="#0F172A" stroke-width="2"/>
    <text x="400" y="${midY + 5}" font-size="13.5" font-weight="700" fill="#065F46">${escXml(outLabel)}</text>
    ${expr ? `<text x="${width / 2}" y="${height - 14}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#334155">${escXml(expr)}</text>` : ""}
  </svg>`;
  return { svg, width, height };
}

function renderPhysicsCircuitSvg(d: PhysicsCircuitDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = 220;
  const title = cleanLabel(d.title || "বৈদ্যুতিক সার্কিট");
  const battery = cleanLabel(d.battery_label || "E");
  const resistors = d.resistors.map(cleanLabel);

  const resistorBoxes =
    d.configuration === "parallel"
      ? resistors.slice(0, 3).map((r, i) => {
          const y = 62 + i * 38;
          return `
            <line x1="120" y1="${y}" x2="180" y2="${y}" stroke="#0F172A" stroke-width="2"/>
            <rect x="180" y="${y - 11}" width="100" height="22" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
            <text x="230" y="${y + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(r)}</text>
            <line x1="280" y1="${y}" x2="340" y2="${y}" stroke="#0F172A" stroke-width="2"/>
          `;
        })
      : resistors.slice(0, 3).map((r, i) => {
          const x = 96 + i * 102;
          return `
            <rect x="${x}" y="58" width="76" height="24" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
            <text x="${x + 38}" y="74" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(r)}</text>
          `;
        });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <!-- Main circuit loop -->
    <rect x="70" y="70" width="320" height="114" fill="none" stroke="#0F172A" stroke-width="2"/>
    ${d.configuration === "parallel" ? `<line x1="120" y1="62" x2="120" y2="${62 + (Math.min(3, resistors.length) - 1) * 38}" stroke="#0F172A" stroke-width="2"/><line x1="340" y1="62" x2="340" y2="${62 + (Math.min(3, resistors.length) - 1) * 38}" stroke="#0F172A" stroke-width="2"/>` : ""}
    ${resistorBoxes.join("")}
    <!-- Battery at bottom -->
    <rect x="206" y="172" width="48" height="24" fill="#FFFFFF"/>
    <line x1="220" y1="168" x2="220" y2="200" stroke="#0F172A" stroke-width="2.5"/>
    <line x1="234" y1="176" x2="234" y2="192" stroke="#0F172A" stroke-width="3.5"/>
    <text x="230" y="213" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(battery)}</text>
    ${d.ammeter ? `<circle cx="70" cy="126" r="14" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/><text x="70" y="131" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">A</text>` : ""}
    ${d.voltmeter ? `<circle cx="390" cy="126" r="14" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/><text x="390" y="131" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">V</text>` : ""}
  </svg>`;

  return { svg, width, height };
}

function renderPhysicsOpticsMechanicsSvg(d: PhysicsOpticsMechanicsDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = 210;
  const title = cleanLabel(d.title || "পদার্থবিজ্ঞান চিত্র");
  const angle = cleanLabel(d.angle_deg || "θ");
  const labels = d.labels.map(cleanLabel).slice(0, 4);

  let body = "";
  if (d.subtype === "inclined_plane") {
    body = `
      <polygon points="90,176 370,176 370,66" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.2"/>
      <rect x="215" y="100" width="46" height="28" transform="rotate(-21 238 114)" fill="#E2E8F0" stroke="#0F172A" stroke-width="2"/>
      <text x="136" y="168" font-size="12" font-weight="700" fill="#0F172A">${escXml(angle)}</text>
    `;
  } else if (d.subtype === "pendulum") {
    body = `
      <line x1="160" y1="42" x2="300" y2="42" stroke="#0F172A" stroke-width="3"/>
      <line x1="230" y1="42" x2="230" y2="162" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="4,3"/>
      <line x1="230" y1="42" x2="292" y2="148" stroke="#0F172A" stroke-width="2"/>
      <circle cx="292" cy="156" r="14" fill="#CBD5E1" stroke="#0F172A" stroke-width="2"/>
      <text x="248" y="92" font-size="12" font-weight="700" fill="#0F172A">${escXml(angle)}</text>
    `;
  } else if (d.subtype === "prism") {
    body = `
      <polygon points="230,48 150,176 310,176" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.2"/>
      <line x1="78" y1="138" x2="188" y2="115" stroke="#0284C7" stroke-width="2"/>
      <line x1="188" y1="115" x2="272" y2="115" stroke="#0284C7" stroke-width="2"/>
      <line x1="272" y1="115" x2="380" y2="152" stroke="#0284C7" stroke-width="2"/>
      <text x="230" y="78" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">A = ${escXml(angle)}</text>
    `;
  } else if (d.subtype === "lens" || d.subtype === "mirror") {
    body = `
      <line x1="50" y1="118" x2="410" y2="118" stroke="#64748B" stroke-width="1.5" stroke-dasharray="4,3"/>
      <path d="M230 50 Q254 118 230 186 Q206 118 230 50 Z" fill="#E0F2FE" stroke="#0F172A" stroke-width="2"/>
      <line x1="125" y1="118" x2="125" y2="76" stroke="#0F172A" stroke-width="2.4"/>
      <line x1="125" y1="76" x2="230" y2="76" stroke="#0284C7" stroke-width="1.8"/>
      <line x1="230" y1="76" x2="355" y2="152" stroke="#0284C7" stroke-width="1.8"/>
    `;
  } else {
    body = `
      <line x1="70" y1="170" x2="390" y2="170" stroke="#0F172A" stroke-width="2"/>
      <line x1="70" y1="170" x2="70" y2="52" stroke="#0F172A" stroke-width="2"/>
      <path d="M70 170 Q220 30 370 170" fill="none" stroke="#0284C7" stroke-width="2.4"/>
      <text x="115" y="156" font-size="12" font-weight="700" fill="#0F172A">${escXml(angle)}</text>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    ${body}
    ${labels.length > 0 ? `<text x="${width / 2}" y="198" text-anchor="middle" font-size="11.5" font-weight="600" fill="#334155">${escXml(labels.join("  •  "))}</text>` : ""}
  </svg>`;
  return { svg, width, height };
}

function renderCoordinateGraphSvg(d: CoordinateGraphDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 440;
  const height = 220;
  const title = cleanLabel(d.title || "লেখচিত্র");
  const xLabel = cleanLabel(d.x_label || "x");
  const yLabel = cleanLabel(d.y_label || "y");
  const notes = d.annotations.map(cleanLabel).slice(0, 3).join("  •  ");

  let curve = `<line x1="88" y1="168" x2="364" y2="62" stroke="#0F172A" stroke-width="2.4"/>`;
  if (d.curve_type === "parabola") {
    curve = `<path d="M110 166 Q230 34 350 166" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  } else if (d.curve_type === "circle") {
    curve = `<circle cx="230" cy="115" r="54" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  } else if (d.curve_type === "ellipse") {
    curve = `<ellipse cx="230" cy="115" rx="92" ry="48" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  } else if (d.curve_type === "hyperbola") {
    curve = `<path d="M104 60 Q180 115 104 170 M356 60 Q280 115 356 170" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  } else if (d.curve_type === "sine") {
    curve = `<path d="M84 118 Q130 48 176 118 T268 118 T360 118" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  } else if (d.curve_type === "enthalpy" || d.curve_type === "enzyme") {
    curve = `<path d="M90 144 L145 144 Q225 40 295 162 L365 162" fill="none" stroke="#0F172A" stroke-width="2.4"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#000000">${escXml(title)}</text>
    <!-- Axes with arrowheads & tick marks -->
    <line x1="76" y1="176" x2="394" y2="176" stroke="#000000" stroke-width="2"/>
    <polygon points="390,172 398,176 390,180" fill="#000000"/>
    <line x1="76" y1="176" x2="76" y2="38" stroke="#000000" stroke-width="2"/>
    <polygon points="72,42 76,34 80,42" fill="#000000"/>
    <line x1="150" y1="172" x2="150" y2="180" stroke="#000000" stroke-width="1.4"/>
    <line x1="230" y1="172" x2="230" y2="180" stroke="#000000" stroke-width="1.4"/>
    <line x1="310" y1="172" x2="310" y2="180" stroke="#000000" stroke-width="1.4"/>
    <line x1="72" y1="136" x2="80" y2="136" stroke="#000000" stroke-width="1.4"/>
    <line x1="72" y1="96" x2="80" y2="96" stroke="#000000" stroke-width="1.4"/>
    <text x="392" y="196" text-anchor="end" font-size="12" font-weight="700" fill="#000000">${escXml(xLabel)}</text>
    <text x="26" y="112" text-anchor="middle" font-size="12" font-weight="700" fill="#000000" transform="rotate(-90 26 112)">${escXml(yLabel)}</text>
    ${curve}
    ${notes ? `<text x="${width / 2}" y="210" text-anchor="middle" font-size="11" font-weight="600" fill="#000000">${escXml(notes)}</text>` : ""}
  </svg>`;
  return { svg, width, height };
}

function renderBohrAtomSvg(d: BohrAtomDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 360;
  const height = 210;
  const cx = 180;
  const cy = 114;
  const title = cleanLabel(d.title || "বোর পরমাণু মডেল");
  const shells = Math.min(4, Math.max(2, d.shells ?? 3));
  const rings = Array.from({ length: shells }, (_, i) => {
    const r = 30 + i * 24;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#000000" stroke-width="1.6"/>`;
  }).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${cx}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#000000">${escXml(title)}</text>
    ${rings}
    <circle cx="${cx}" cy="${cy}" r="11" fill="#FFFFFF" stroke="#000000" stroke-width="2"/>
    <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#000000">${escXml(cleanLabel(d.nucleus_label || "+"))}</text>
    <circle cx="${cx + 54}" cy="${cy}" r="4.5" fill="#000000"/>
    <circle cx="${cx + 78}" cy="${cy - 18}" r="4.5" fill="#000000"/>
    <line x1="${cx + 76}" y1="${cy - 16}" x2="${cx + 57}" y2="${cy - 3}" stroke="#000000" stroke-width="1.8" stroke-dasharray="3,2"/>
    ${d.transition_label ? `<text x="${cx + 92}" y="${cy - 22}" font-size="11" font-weight="700" fill="#000000">${escXml(cleanLabel(d.transition_label))}</text>` : ""}
  </svg>`;
  return { svg, width, height };
}

function renderFlowchartSvg(d: FlowchartDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 440;
  const stepH = 54;
  const height = Math.max(180, 44 + d.nodes.length * stepH);
  const title = cleanLabel(d.title || "ফ্লোচার্ট");
  const cx = width / 2;

  const shapes = d.nodes.map((n, idx) => {
    const cy = 54 + idx * stepH;
    const label = cleanLabel(n.text);
    const arrow =
      idx < d.nodes.length - 1
        ? `<line x1="${cx}" y1="${cy + 18}" x2="${cx}" y2="${cy + stepH - 18}" stroke="#0F172A" stroke-width="1.8"/><polygon points="${cx - 4},${cy + stepH - 22} ${cx + 4},${cy + stepH - 22} ${cx},${cy + stepH - 16}" fill="#0F172A"/>`
        : "";

    let shapeSvg = `<rect x="${cx - 96}" y="${cy - 17}" width="192" height="34" rx="4" fill="#F8FAFC" stroke="#0F172A" stroke-width="2"/>`;
    if (n.shape === "oval") {
      shapeSvg = `<rect x="${cx - 72}" y="${cy - 17}" width="144" height="34" rx="17" fill="#ECFDF5" stroke="#0F172A" stroke-width="2"/>`;
    } else if (n.shape === "parallelogram") {
      shapeSvg = `<polygon points="${cx - 88},${cy - 17} ${cx + 104},${cy - 17} ${cx + 88},${cy + 17} ${cx - 104},${cy + 17}" fill="#F0F9FF" stroke="#0F172A" stroke-width="2"/>`;
    } else if (n.shape === "diamond") {
      shapeSvg = `<polygon points="${cx},${cy - 20} ${cx + 92},${cy} ${cx},${cy + 20} ${cx - 92},${cy}" fill="#FEF3C7" stroke="#0F172A" stroke-width="2"/>`;
    }

    return `${shapeSvg}<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(label)}</text>${arrow}`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${cx}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    ${shapes.join("")}
  </svg>`;
  return { svg, width, height };
}

function renderVennDiagramSvg(d: VennDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 440;
  const height = 200;
  const title = cleanLabel(d.title || "ভেনচিত্র");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <rect x="44" y="34" width="352" height="150" fill="#F8FAFC" stroke="#0F172A" stroke-width="2"/>
    <text x="56" y="52" font-size="12" font-weight="700" fill="#0F172A">${escXml(cleanLabel(d.universal_label || "U"))}</text>
    <circle cx="182" cy="112" r="56" fill="#E0F2FE" fill-opacity="0.55" stroke="#0F172A" stroke-width="2"/>
    <circle cx="258" cy="112" r="56" fill="#DCFCE7" fill-opacity="0.55" stroke="#0F172A" stroke-width="2"/>
    <text x="150" y="96" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0F172A">${escXml(cleanLabel(d.left_label))}</text>
    <text x="290" y="96" text-anchor="middle" font-size="12.5" font-weight="700" fill="#0F172A">${escXml(cleanLabel(d.right_label))}</text>
    ${d.left_value ? `<text x="150" y="122" text-anchor="middle" font-size="12" font-weight="600" fill="#1E293B">${escXml(cleanLabel(d.left_value))}</text>` : ""}
    ${d.intersection_value ? `<text x="220" y="116" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">${escXml(cleanLabel(d.intersection_value))}</text>` : ""}
    ${d.right_value ? `<text x="290" y="122" text-anchor="middle" font-size="12" font-weight="600" fill="#1E293B">${escXml(cleanLabel(d.right_value))}</text>` : ""}
  </svg>`;
  return { svg, width, height };
}

function renderBiologySchematicSvg(d: BiologySchematicDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 460;
  const height = 160;
  const title = cleanLabel(d.title || "জীববিজ্ঞান প্রবাহচিত্র");
  const count = d.steps.length;
  const boxW = Math.min(96, Math.floor((width - 40 - (count - 1) * 20) / count));
  const startX = Math.round((width - (count * boxW + (count - 1) * 20)) / 2);

  const boxes = d.steps.map((st, idx) => {
    const x = startX + idx * (boxW + 20);
    const arrow =
      idx < count - 1
        ? `<line x1="${x + boxW}" y1="92" x2="${x + boxW + 18}" y2="92" stroke="#0F172A" stroke-width="2"/><polygon points="${x + boxW + 13},88 ${x + boxW + 19},92 ${x + boxW + 13},96" fill="#0F172A"/>`
        : "";
    return `
      <rect x="${x}" y="68" width="${boxW}" height="48" rx="8" fill="#F0FDF4" stroke="#0F172A" stroke-width="2"/>
      <text x="${x + boxW / 2}" y="96" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(cleanLabel(st))}</text>
      ${arrow}
    `;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF"/>
    <text x="${width / 2}" y="26" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    ${boxes.join("")}
  </svg>`;
  return { svg, width, height };
}

/**
 * Pure TypeScript, DOM-independent vector SVG generator for ALL HSC subjects:
 * Chemistry apparatus, Physics circuits/optics/mechanics, Coordinate graphs,
 * ICT logic circuits & flowcharts, Math Venn diagrams, and Biology schematics.
 */
export function renderApparatusSvgString(
  diagram: QuestionDiagram
): { svg: string; width: number; height: number } | null {
  switch (diagram.type) {
    case "gas_container":
      return renderGasContainerSvg(diagram);
    case "titration_setup":
      return renderTitrationSetupSvg(diagram);
    case "electrolysis_cell":
      return renderElectrolysisCellSvg(diagram);
    case "galvanic_cell":
      return renderGalvanicCellSvg(diagram);
    case "logic_circuit":
      return renderLogicCircuitFallbackSvg(diagram);
    case "physics_circuit":
      return renderPhysicsCircuitSvg(diagram);
    case "physics_optics_mechanics":
      return renderPhysicsOpticsMechanicsSvg(diagram);
    case "coordinate_graph":
      return renderCoordinateGraphSvg(diagram);
    case "flowchart":
      return renderFlowchartSvg(diagram);
    case "venn_diagram":
      return renderVennDiagramSvg(diagram);
    case "biology_schematic":
      return renderBiologySchematicSvg(diagram);
    case "bohr_atom":
      return renderBohrAtomSvg(diagram);
    default:
      return null;
  }
}
