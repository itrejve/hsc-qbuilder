import { formatChemAndSubscripts } from "@/lib/content/normalize";
import type {
  ElectrolysisCellDiagram,
  GalvanicCellDiagram,
  GasContainerDiagram,
  LogicCircuitDiagram,
  OrganicReactionDiagram,
  QuestionDiagram,
  TitrationSetupDiagram,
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

const SVG_FONT = '"Hind Siliguri", "Nirmala UI", "Times New Roman", sans-serif';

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
      <circle cx="${cx}" cy="${cy}" r="58" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.2"/>
      <text x="${cx}" y="${cy - 34}" text-anchor="middle" font-size="13" font-weight="700" fill="#0F172A">${escXml(lbl)}</text>
      ${gas ? `<text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#065F46">${escXml(gas)}</text>` : ""}
      ${lines
        .slice(0, 3)
        .map(
          (ln, i) =>
            `<text x="${cx}" y="${cy + 6 + i * 16}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#1E293B">${escXml(ln)}</text>`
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
    <!-- Burette body -->
    <rect x="154" y="42" width="16" height="86" fill="#F8FAFC" stroke="#0F172A" stroke-width="2"/>
    <rect x="156" y="64" width="12" height="62" fill="#E0F2FE"/>
    <!-- Graduations -->
    <line x1="154" y1="54" x2="162" y2="54" stroke="#0F172A" stroke-width="1"/>
    <line x1="154" y1="68" x2="164" y2="68" stroke="#0F172A" stroke-width="1"/>
    <line x1="154" y1="82" x2="162" y2="82" stroke="#0F172A" stroke-width="1"/>
    <line x1="154" y1="96" x2="164" y2="96" stroke="#0F172A" stroke-width="1"/>
    <line x1="154" y1="110" x2="162" y2="110" stroke="#0F172A" stroke-width="1"/>
    <!-- Burette stopcock & tip -->
    <line x1="146" y1="133" x2="178" y2="133" stroke="#0F172A" stroke-width="3"/>
    <polygon points="158,128 166,128 163,147 161,147" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.6"/>
    <!-- Drop -->
    <circle cx="162" cy="154" r="2.6" fill="#0284C7"/>
    <!-- Conical flask -->
    <path d="M152 160 L172 160 L172 174 L196 212 Q198 215 193 215 L131 215 Q126 215 128 212 L152 174 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2"/>
    <path d="M140 194 L184 194 L194 213 L130 213 Z" fill="#FEF3C7"/>
    <!-- Labels (right side) -->
    <line x1="172" y1="78" x2="218" y2="78" stroke="#64748B" stroke-width="1.2" stroke-dasharray="3,2"/>
    <text x="224" y="74" font-size="12.5" font-weight="700" fill="#0F172A">বুরেট: ${escXml(buretteSol)}</text>
    ${buretteInfo ? `<text x="224" y="92" font-size="11.5" font-weight="600" fill="#334155">${escXml(buretteInfo)}</text>` : ""}
    <text x="224" y="136" font-size="11" font-weight="600" fill="#475569">← স্টপকক</text>
    <line x1="190" y1="198" x2="218" y2="198" stroke="#64748B" stroke-width="1.2" stroke-dasharray="3,2"/>
    <text x="224" y="194" font-size="12.5" font-weight="700" fill="#0F172A">কনিক্যাল ফ্লাস্ক: ${escXml(flaskSol)}</text>
    ${flaskInfo ? `<text x="224" y="211" font-size="11.5" font-weight="600" fill="#334155">${escXml(flaskInfo)}</text>` : ""}
    ${indicator ? `<text x="224" y="228" font-size="11" font-weight="600" fill="#065F46">নির্দেশক: ${escXml(indicator)}</text>` : ""}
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
    <!-- Beaker -->
    <path d="M126 98 L126 196 Q126 202 132 202 L328 202 Q334 202 334 196 L334 98" fill="none" stroke="#0F172A" stroke-width="2.4"/>
    <!-- Electrolyte fill -->
    <rect x="129" y="130" width="202" height="70" fill="#E0F2FE"/>
    <line x1="129" y1="130" x2="331" y2="130" stroke="#0284C7" stroke-width="1.5" stroke-dasharray="4,3"/>
    <!-- Electrodes -->
    <rect x="167" y="92" width="16" height="82" fill="#CBD5E1" stroke="#0F172A" stroke-width="2"/>
    <rect x="277" y="92" width="16" height="82" fill="#94A3B8" stroke="#0F172A" stroke-width="2"/>
    <!-- Labels -->
    <text x="116" y="114" text-anchor="end" font-size="12" font-weight="700" fill="#0F172A">${escXml(anode)}</text>
    <text x="344" y="114" text-anchor="start" font-size="12" font-weight="700" fill="#0F172A">${escXml(cathode)}</text>
    <text x="230" y="192" text-anchor="middle" font-size="12" font-weight="700" fill="#065F46">${escXml(electrolyte)}</text>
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
    <!-- Left Beaker (Anode) -->
    <path d="M64 114 L64 202 Q64 208 70 208 L194 208 Q200 208 200 202 L200 114" fill="none" stroke="#0F172A" stroke-width="2.2"/>
    <rect x="67" y="142" width="130" height="64" fill="#F1F5F9"/>
    <rect x="100" y="106" width="16" height="74" fill="#94A3B8" stroke="#0F172A" stroke-width="2"/>
    <text x="108" y="98" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">${escXml(anodeMetal)} (−)</text>
    <text x="132" y="198" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(anodeSol)}</text>
    <!-- Right Beaker (Cathode) -->
    <path d="M280 114 L280 202 Q280 208 286 208 L410 208 Q416 208 416 202 L416 114" fill="none" stroke="#0F172A" stroke-width="2.2"/>
    <rect x="283" y="142" width="130" height="64" fill="#E0F2FE"/>
    <rect x="364" y="106" width="16" height="74" fill="#D97706" stroke="#0F172A" stroke-width="2"/>
    <text x="372" y="98" text-anchor="middle" font-size="12" font-weight="700" fill="#0F172A">${escXml(cathodeMetal)} (+)</text>
    <text x="348" y="198" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0F172A">${escXml(cathodeSol)}</text>
    <!-- U-shaped Salt Bridge -->
    <path d="M172 162 L172 104 Q172 90 186 90 L294 90 Q308 90 308 104 L308 162" fill="none" stroke="#0F172A" stroke-width="14" stroke-linecap="round"/>
    <path d="M172 162 L172 104 Q172 90 186 90 L294 90 Q308 90 308 104 L308 162" fill="none" stroke="#FEF9C3" stroke-width="10" stroke-linecap="round"/>
    <text x="240" y="114" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">${escXml(saltBridge)}</text>
  </svg>`;

  return { svg, width, height };
}

function renderLogicCircuitFallbackSvg(d: LogicCircuitDiagram): {
  svg: string;
  width: number;
  height: number;
} {
  const width = 440;
  const height = 160;
  const title = cleanLabel(d.title || "লজিক সার্কিট");
  const desc = `ইনপুট: ${d.inputs.join(", ")} → আউটপুট: ${d.output_label || "Y"}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:${SVG_FONT}">
    <rect width="${width}" height="${height}" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.5"/>
    <text x="${width / 2}" y="32" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0F172A">${escXml(title)}</text>
    <text x="${width / 2}" y="86" text-anchor="middle" font-size="12.5" font-weight="600" fill="#1E293B">${escXml(desc)}</text>
  </svg>`;
  return { svg, width, height };
}

/**
 * Pure TypeScript, DOM-independent vector SVG generator for Chemistry Apparatus
 * (`gas_container`, `titration_setup`, `electrolysis_cell`, `galvanic_cell`) and `logic_circuit`.
 * Guarantees crisp white-background, high-contrast black-outline diagrams in `.docx` exports
 * even when the DOM SVG is not mounted (e.g. Booklet mode or headless verification).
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
    default:
      return null;
  }
}
