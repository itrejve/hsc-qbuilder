import type {
  OrganicReactionDiagram,
  QuestionDiagram,
} from "@/lib/types/diagram";

/**
 * Normalizes punctuation glitches in chemical/physics parenthetical values:
 * `(0.1 M 20 mL)` -> `(0.1 M, 20 mL)`, `( 25 mL)` -> `(25 mL)`, `ব্যুরেট` -> `বুরেট`.
 */
export function normalizeMeasurementPunctuation(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/ব্যুরেট/g, "বুরেট")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(
      /\((\d+(?:\.\d+)?\s*(?:M|N|atm|mol|g|kg|V|A|Ω))\s+(\d+(?:\.\d+)?\s*(?:mL|L|°C|K|s|m))\)/g,
      "($1, $2)"
    );
}

/**
 * Deterministic DOCX-time parser (Layer B):
 * Reconstructs structured `QuestionDiagram` from plain-text apparatus descriptions
 * (including older DB records) and returns `strippedStimulus` without the duplicate text line.
 */
export function inferDiagramFromText(
  stimulusText?: string | null
): { diagram: QuestionDiagram; strippedStimulus: string } | null {
  if (!stimulusText || !stimulusText.trim()) return null;

  const cleaned = normalizeMeasurementPunctuation(stimulusText);
  const lines = cleaned.split(/\r?\n/);

  // 1. Gas Container: `পাত্র A: N2 (1.5 atm, 2 L, 27°C) | পাত্র B: O2 (2.0 atm, 3 L, 27°C)`
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/পাত্র\s*[A-Za-zক-ঘ]\s*:/.test(line) && line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim());
      const containers = parts
        .map((part, idx) => {
          const m = part.match(
            /পাত্র\s*([A-Za-zক-ঘ0-9]+)\s*:\s*([A-Za-z0-9₀-₉]+)?\s*(?:\(([^)]+)\))?/
          );
          if (!m) return null;
          const id = m[1] || String.fromCharCode(65 + idx);
          const gas_name = (m[2] || "গ্যাস").trim();
          const details = (m[3] || "")
            .split(",")
            .map((d) => d.trim())
            .filter(Boolean);
          let pressure: string | undefined;
          let volume: string | undefined;
          let temperature: string | undefined;
          let amount: string | undefined;
          for (const d of details) {
            if (/atm|Pa|mmHg|bar/i.test(d)) pressure = d;
            else if (/\b(?:mL|L|dm3|cm3)\b/i.test(d)) volume = d;
            else if (/°C|\bK\b/i.test(d)) temperature = d;
            else amount = d;
          }
          return { id, gas_name, pressure, volume, temperature, amount };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null);

      if (containers.length >= 2) {
        const remaining = lines.filter((_, idx) => idx !== i).join("\n").trim();
        return {
          diagram: {
            type: "gas_container",
            title: "দুটি গ্যাস পাত্র ও স্টপকক",
            connected_stopcock: true,
            stopcock_label: "স্টপকক",
            containers,
          },
          strippedStimulus: remaining,
        };
      }
    }
  }

  // 2. Titration Setup: `টাইট্রেশন: বুরেট HCl (0.1 M, 20 mL), ফ্লাস্ক Na2CO3 (25 mL)`
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = line.match(
      /টাইট্রেশন\s*:\s*বুরেট\s+([^,(]+?)\s*(?:\(([^)]*)\))?\s*,\s*ফ্লাস্ক\s+([^,(]+?)\s*(?:\(([^)]*)\))?(?:,\s*নির্দেশক\s*:?\s*(.+))?$/
    );
    if (m) {
      const parseVolMol = (raw?: string) => {
        const parts = (raw ?? "")
          .replace(/(\d+(?:\.\d+)?\s*[MN])\s+(\d+(?:\.\d+)?\s*m?L)/i, "$1, $2")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        let molarity: string | undefined;
        let volume: string | undefined;
        for (const p of parts) {
          if (/\b(?:M|N)\b/.test(p)) molarity = p;
          else if (/m?L\b/i.test(p)) volume = p;
        }
        return { molarity, volume };
      };
      const bur = parseVolMol(m[2]);
      const flk = parseVolMol(m[4]);
      const remaining = lines.filter((_, idx) => idx !== i).join("\n").trim();
      return {
        diagram: {
          type: "titration_setup",
          title: "অম্ল-ক্ষার টাইট্রেশন সেটআপ",
          burette_solution: m[1].trim(),
          burette_molarity: bur.molarity,
          burette_volume: bur.volume,
          flask_solution: m[3].trim(),
          flask_molarity: flk.molarity,
          flask_volume: flk.volume,
          indicator: m[5]?.trim(),
        },
        strippedStimulus: remaining,
      };
    }
  }

  // 3. Electrolysis Cell: `তড়িৎ বিশ্লেষণ কোষ: অ্যানোড ..., ক্যাথোড ..., তড়িৎ বিশ্লেষ্য: ...`
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = line.match(
      /তড়িৎ\s*বিশ্লেষণ\s*কোষ\s*:\s*অ্যানোড\s+([^,]+?)\s*,\s*ক্যাথোড\s+([^,]+?)\s*,\s*তড়িৎ\s*বিশ্লেষ্য\s*:?\s*(.+)$/
    );
    if (m) {
      const remaining = lines.filter((_, idx) => idx !== i).join("\n").trim();
      return {
        diagram: {
          type: "electrolysis_cell",
          title: "তড়িৎ বিশ্লেষণ কোষ",
          anode_label: m[1].trim(),
          cathode_label: m[2].trim(),
          electrolyte: m[3].trim(),
          battery_label: "ব্যাটারি",
        },
        strippedStimulus: remaining,
      };
    }
  }

  // 4. Galvanic / Daniell Cell: `গ্যালভানিক কোষ: অ্যানোড Zn (ZnSO4 ...), ক্যাথোড Cu (CuSO4 ...), লবণ সেতু: KCl`
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = line.match(
      /গ্যালভানিক\s*কোষ\s*:\s*অ্যানোড\s+([^,(]+?)\s*(?:\(([^)]*)\))?\s*,\s*ক্যাথোড\s+([^,(]+?)\s*(?:\(([^)]*)\))?(?:,\s*লবণ\s*সেতু\s*:?\s*(.+))?$/
    );
    if (m) {
      const remaining = lines.filter((_, idx) => idx !== i).join("\n").trim();
      return {
        diagram: {
          type: "galvanic_cell",
          title: "গ্যালভানিক / ড্যানিয়েল কোষ",
          anode_metal: m[1].trim(),
          anode_solution: (m[2] || `${m[1].trim()}SO4`).trim(),
          cathode_metal: m[3].trim(),
          cathode_solution: (m[4] || `${m[3].trim()}SO4`).trim(),
          salt_bridge: (m[5] || "KCl").trim(),
        },
        strippedStimulus: remaining,
      };
    }
  }

  // 5. Logic Circuit text line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = line.match(
      /লজিক\s*সার্কিট\s*:\s*ইনপুট\s*\(([^)]+)\)\s*,\s*আউটপুট\s*([A-Za-z0-9]+)/
    );
    if (m) {
      const inputs = m[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const remaining = lines.filter((_, idx) => idx !== i).join("\n").trim();
      return {
        diagram: {
          type: "logic_circuit",
          title: "লজিক সার্কিট",
          inputs: inputs.length > 0 ? inputs : ["A", "B"],
          gates: [{ id: "g1", gate: "AND", inputs: inputs.length > 0 ? inputs : ["A", "B"] }],
          output_from: "g1",
          output_label: m[2].trim(),
        },
        strippedStimulus: remaining,
      };
    }
  }

  return null;
}

/**
 * Checks whether a molecule in an organic reaction should have its 2D skeletal
 * structure MASKED as `[ যৌগ X ]` / `[ ? ]` because the sub-questions ask students
 * to draw/identify its structural formula!
 */
export function getMaskedMoleculeBoxLabel(
  mol: OrganicReactionDiagram["steps"][number]["products"][number],
  context?: { stimulusText?: string | null; subQuestionsText?: string | null }
): string | null {
  const subQ = context?.subQuestionsText ?? "";
  const stim = context?.stimulusText ?? "";
  if (!subQ) return null;

  const asksStructure =
    /(?:গাঠনিক\s*সংকেত|গঠন\s*আঁক|গঠন\s*লেখ|সংকেত\s*ও\s*নাম|যৌগ\s*['‘"]?[A-Zক-ঘ]['’"]?\s*(?:শনাক্ত|কী|নির্ণয়))/i.test(
      subQ
    );
  if (!asksStructure) return null;

  const label = (mol.label ?? "").trim();
  const formula = (mol.formula ?? "").trim();

  // Extract unknown variable letter asked in sub-questions (e.g. "যৌগ X" or "X এর গাঠনিক সংকেত")
  const askedVarMatch = subQ.match(
    /(?:যৌগ\s*['‘"]?([A-Z])['’"]?|['‘"]?([A-Z])['’"]?\s*এর\s*গাঠনিক\s*সংকেত)/
  );
  const askedVar = askedVarMatch?.[1] || askedVarMatch?.[2] || null;

  if (askedVar) {
    const varRegex = new RegExp(`(?:যৌগ\\s*)?['‘"]?\\b${askedVar}\\b['’"]?`);
    if (varRegex.test(label) || varRegex.test(formula)) {
      return `যৌগ ${askedVar}`;
    }
  }

  // Also mask if label explicitly names an unknown symbol like `যৌগ X`, `যৌগ A`, `যৌগ D`, `?`
  const explicitUnknown = label.match(/^(?:যৌগ\s*['‘"]?([A-Z])['’"]?|([A-Z])|\?)$/);
  if (explicitUnknown) {
    const sym = explicitUnknown[1] || explicitUnknown[2];
    return sym ? `যৌগ ${sym}` : "?";
  }

  // If sub-question asks for structural formula and product's formula/name is NOT revealed in stimulus
  if (
    /গাঠনিক\s*সংকেত|গঠন\s*আঁক/i.test(subQ) &&
    label &&
    !stim.includes(label) &&
    !/(?:H2O|H₂O|NaCl|KBr|HCl|CO2|CO₂)/i.test(formula || label)
  ) {
    return askedVar ? `যৌগ ${askedVar}` : "উৎপাদ (?)";
  }

  return null;
}

/**
 * Expands a single `"অর্থো ও প্যারা-..."` organic reaction product into TWO side-by-side
 * isomer products (ortho + para) so both structures are drawn with `+` between them!
 */
export function expandMultiIsomerProducts(
  products: OrganicReactionDiagram["steps"][number]["products"]
): OrganicReactionDiagram["steps"][number]["products"] {
  if (products.length !== 1) return products;
  const p = products[0];
  const label = (p.label ?? "").trim();
  if (!/অর্থো\s*ও\s*প্যারা|ortho\s*(?:and|&)\s*para/i.test(label)) {
    return products;
  }

  const baseName = label
    .replace(/অর্থো\s*ও\s*প্যারা[-\s]*/i, "")
    .replace(/ortho\s*(?:and|&)\s*para[-\s]*/i, "")
    .trim();

  // Detect substituent on benzene ring from SMILES or name
  const sm = (p.smiles ?? "").trim();
  let orthoSmiles = "O=[N+]([O-])c1ccccc1Cl";
  let paraSmiles = "O=[N+]([O-])c1ccc(Cl)cc1";

  if (/ফেনল|phenol/i.test(label) || /\bO\b|Oc1/.test(sm)) {
    orthoSmiles = "O=[N+]([O-])c1ccccc1O";
    paraSmiles = "O=[N+]([O-])c1ccc(O)cc1";
  } else if (/টলুইন|toluene/i.test(label) || /Cc1/.test(sm)) {
    orthoSmiles = "O=[N+]([O-])c1ccccc1C";
    paraSmiles = "O=[N+]([O-])c1ccc(C)cc1";
  } else if (/অ্যানিলিন|aniline/i.test(label) || /Nc1/.test(sm)) {
    orthoSmiles = "O=[N+]([O-])c1ccccc1N";
    paraSmiles = "O=[N+]([O-])c1ccc(N)cc1";
  } else if (/ব্রোমো|bromo/i.test(label) || /Br/.test(sm)) {
    orthoSmiles = "O=[N+]([O-])c1ccccc1Br";
    paraSmiles = "O=[N+]([O-])c1ccc(Br)cc1";
  }

  return [
    {
      smiles: orthoSmiles,
      formula: p.formula,
      label: `অর্থো-${baseName || "সমাণু"}`,
    },
    {
      smiles: paraSmiles,
      formula: p.formula,
      label: `প্যারা-${baseName || "সমাণু"}`,
    },
  ];
}

/**
 * Universal Anti-Leak sanitizer for ANY `QuestionDiagram`:
 * Masks hidden acid/base/substance names in titration/apparatus diagrams when
 * the stimulus intentionally hides the identity (e.g. "একটি শক্তিশালী অম্ল দ্রবণ" without "HCl").
 */
export function sanitizeDiagramForAntiLeak(
  diagram: QuestionDiagram,
  stimulusText?: string | null,
  subQuestionsText?: string | null
): QuestionDiagram {
  const stim = stimulusText ?? "";
  const subQ = subQuestionsText ?? "";

  if (diagram.type === "titration_setup") {
    const next = { ...diagram };
    const hidesAcid =
      /(?:একটি\s*(?:শক্তিশালী|দুর্বল)?\s*(?:অম্ল|এসিড)|অজানা\s*(?:অম্ল|এসিড))/i.test(
        stim
      );
    const hidesBase =
      /(?:একটি\s*(?:শক্তিশালী|দুর্বল)?\s*ক্ষার|অজানা\s*ক্ষার)/i.test(stim);

    if (
      hidesAcid &&
      next.burette_solution &&
      !/অম্ল|এসিড|অজানা/i.test(next.burette_solution) &&
      !stim.includes(next.burette_solution)
    ) {
      next.burette_solution = "অম্ল দ্রবণ";
    }
    if (
      hidesBase &&
      next.flask_solution &&
      !/ক্ষার|অজানা/i.test(next.flask_solution) &&
      !stim.includes(next.flask_solution)
    ) {
      next.flask_solution = "ক্ষার দ্রবণ";
    }
    if (next.title && hidesAcid && !stim.includes("HCl")) {
      next.title = next.title.replace(/\bHCl\b/g, "অম্ল");
    }
    return next;
  }

  if (diagram.type === "physics_circuit") {
    if (/অজানা\s*রোধ|রোধ\s*R\s*নির্ণয়/i.test(stim + " " + subQ)) {
      return {
        ...diagram,
        resistors: diagram.resistors.map((r) =>
          !stim.includes(r) && /\d+\s*Ω/.test(r) ? "R = ?" : r
        ),
      };
    }
  }

  if (diagram.type === "organic_reaction") {
    return {
      ...diagram,
      steps: diagram.steps.map((step) => ({
        ...step,
        products: expandMultiIsomerProducts(step.products),
      })),
    };
  }

  return diagram;
}
