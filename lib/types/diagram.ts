import { z } from "zod";

export const chemicalReactionDiagramSchema = z.object({
  type: z.literal("chemical_reaction"),
  title: z.string().optional(),
  equations: z
    .array(
      z.object({
        ce: z.string().min(1),
        condition_above: z.string().optional(),
        condition_below: z.string().optional(),
        delta_h: z.string().optional(),
        note: z.string().optional(),
      })
    )
    .min(1),
});

export const organicMoleculeSchema = z.object({
  smiles: z.string().min(1),
  formula: z.string().optional(),
  label: z.string().optional(),
});

export const organicReactionDiagramSchema = z.object({
  type: z.literal("organic_reaction"),
  title: z.string().optional(),
  steps: z
    .array(
      z.object({
        reactants: z.array(organicMoleculeSchema).min(1),
        arrow_top: z.string().optional(),
        arrow_bottom: z.string().optional(),
        arrow_type: z.enum(["forward", "reversible"]).optional(),
        products: z.array(organicMoleculeSchema).min(1),
        note: z.string().optional(),
      })
    )
    .min(1),
});

export const LOGIC_GATE_TYPES = [
  "AND",
  "OR",
  "NOT",
  "NAND",
  "NOR",
  "XOR",
  "XNOR",
] as const;

export const logicCircuitDiagramSchema = z.object({
  type: z.literal("logic_circuit"),
  title: z.string().optional(),
  expression: z.string().optional(),
  inputs: z.array(z.string().min(1)).min(1),
  gates: z
    .array(
      z.object({
        id: z.string().min(1),
        gate: z.enum(LOGIC_GATE_TYPES),
        inputs: z.array(z.string().min(1)).min(1),
      })
    )
    .min(1),
  output_from: z.string().min(1),
  output_label: z.string().optional(),
});

export const galvanicCellDiagramSchema = z.object({
  type: z.literal("galvanic_cell"),
  title: z.string().optional(),
  anode_metal: z.string().min(1),
  anode_solution: z.string().min(1),
  anode_molarity: z.string().optional(),
  cathode_metal: z.string().min(1),
  cathode_solution: z.string().min(1),
  cathode_molarity: z.string().optional(),
  salt_bridge: z.string().optional(),
  voltmeter_label: z.string().optional(),
  electron_flow: z.enum(["left_to_right", "right_to_left"]).optional(),
});

export const electrolysisCellDiagramSchema = z.object({
  type: z.literal("electrolysis_cell"),
  title: z.string().optional(),
  anode_label: z.string().min(1),
  cathode_label: z.string().min(1),
  electrolyte: z.string().min(1),
  battery_label: z.string().optional(),
  note: z.string().optional(),
});

export const titrationSetupDiagramSchema = z.object({
  type: z.literal("titration_setup"),
  title: z.string().optional(),
  burette_solution: z.string().min(1),
  burette_molarity: z.string().optional(),
  burette_volume: z.string().optional(),
  flask_solution: z.string().min(1),
  flask_molarity: z.string().optional(),
  flask_volume: z.string().optional(),
  indicator: z.string().optional(),
});

export const gasContainerDiagramSchema = z.object({
  type: z.literal("gas_container"),
  title: z.string().optional(),
  connected_stopcock: z.boolean().optional(),
  stopcock_label: z.string().optional(),
  containers: z
    .array(
      z.object({
        id: z.string().min(1),
        gas_name: z.string().min(1),
        pressure: z.string().optional(),
        volume: z.string().optional(),
        temperature: z.string().optional(),
        amount: z.string().optional(),
      })
    )
    .min(1)
    .max(3),
});

export const dataTableDiagramSchema = z.object({
  type: z.enum(["data_table", "truth_table"]),
  title: z.string().optional(),
  headers: z.array(z.string()).min(1),
  rows: z.array(z.array(z.string())).min(1),
  note: z.string().optional(),
});

export const physicsCircuitDiagramSchema = z.object({
  type: z.literal("physics_circuit"),
  title: z.string().optional(),
  configuration: z
    .enum(["series", "parallel", "mixed", "wheatstone"])
    .optional()
    .default("series"),
  battery_label: z.string().optional(),
  resistors: z.array(z.string().min(1)).min(1).max(6),
  ammeter: z.boolean().optional(),
  voltmeter: z.boolean().optional(),
  note: z.string().optional(),
});

export const physicsOpticsMechanicsDiagramSchema = z.object({
  type: z.literal("physics_optics_mechanics"),
  title: z.string().optional(),
  subtype: z.enum([
    "mirror",
    "lens",
    "prism",
    "inclined_plane",
    "projectile",
    "pendulum",
    "pulley",
    "vector",
  ]),
  labels: z.array(z.string()).optional().default([]),
  angle_deg: z.string().optional(),
  note: z.string().optional(),
});

export const coordinateGraphDiagramSchema = z.object({
  type: z.literal("coordinate_graph"),
  title: z.string().optional(),
  x_label: z.string().optional().default("x"),
  y_label: z.string().optional().default("y"),
  curve_type: z
    .enum([
      "linear",
      "parabola",
      "circle",
      "ellipse",
      "hyperbola",
      "sine",
      "enthalpy",
      "enzyme",
      "bell",
      "step",
    ])
    .optional()
    .default("linear"),
  annotations: z.array(z.string()).optional().default([]),
});

export const mathMatrixDiagramSchema = z.object({
  type: z.literal("math_matrix"),
  title: z.string().optional(),
  name: z.string().optional(),
  kind: z.enum(["matrix", "determinant"]).optional().default("matrix"),
  rows: z.array(z.array(z.string()).min(1)).min(1),
});

export const punnettSquareDiagramSchema = z.object({
  type: z.literal("punnett_square"),
  title: z.string().optional(),
  parent1_label: z.string().optional(),
  parent2_label: z.string().optional(),
  parent1_gametes: z.array(z.string().min(1)).min(2).max(4),
  parent2_gametes: z.array(z.string().min(1)).min(2).max(4),
  cells: z.array(z.array(z.string()).min(2)).min(2),
});

export const flowchartDiagramSchema = z.object({
  type: z.literal("flowchart"),
  title: z.string().optional(),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        shape: z
          .enum(["oval", "parallelogram", "rectangle", "diamond"])
          .optional()
          .default("rectangle"),
        text: z.string().min(1),
      })
    )
    .min(2)
    .max(8),
  edges: z
    .array(
      z.object({
        from: z.string().min(1),
        to: z.string().min(1),
        label: z.string().optional(),
      })
    )
    .optional()
    .default([]),
});

export const vennDiagramSchema = z.object({
  type: z.literal("venn_diagram"),
  title: z.string().optional(),
  universal_label: z.string().optional(),
  left_label: z.string().min(1),
  right_label: z.string().min(1),
  left_value: z.string().optional(),
  right_value: z.string().optional(),
  intersection_value: z.string().optional(),
});

export const biologySchematicDiagramSchema = z.object({
  type: z.literal("biology_schematic"),
  title: z.string().optional(),
  subtype: z.enum(["dna_helix", "food_chain", "pedigree", "process_flow"]),
  steps: z.array(z.string().min(1)).min(2).max(6),
});

export const matchTableDiagramSchema = z.object({
  type: z.literal("match_table"),
  title: z.string().optional(),
  headers: z.array(z.string()).min(2),
  rows: z.array(z.array(z.string()).min(2)).min(1),
});

export const bohrAtomDiagramSchema = z.object({
  type: z.literal("bohr_atom"),
  title: z.string().optional(),
  nucleus_label: z.string().optional(),
  shells: z.coerce.number().int().min(2).max(4).optional().default(3),
  transition_label: z.string().optional(),
});

export const diagramSchema = z.discriminatedUnion("type", [
  chemicalReactionDiagramSchema,
  organicReactionDiagramSchema,
  logicCircuitDiagramSchema,
  galvanicCellDiagramSchema,
  electrolysisCellDiagramSchema,
  titrationSetupDiagramSchema,
  gasContainerDiagramSchema,
  dataTableDiagramSchema,
  physicsCircuitDiagramSchema,
  physicsOpticsMechanicsDiagramSchema,
  coordinateGraphDiagramSchema,
  mathMatrixDiagramSchema,
  punnettSquareDiagramSchema,
  flowchartDiagramSchema,
  vennDiagramSchema,
  biologySchematicDiagramSchema,
  matchTableDiagramSchema,
  bohrAtomDiagramSchema,
]);

export type ChemicalReactionDiagram = z.infer<
  typeof chemicalReactionDiagramSchema
>;
export type OrganicReactionDiagram = z.infer<
  typeof organicReactionDiagramSchema
>;
export type LogicCircuitDiagram = z.infer<typeof logicCircuitDiagramSchema>;
export type GalvanicCellDiagram = z.infer<typeof galvanicCellDiagramSchema>;
export type ElectrolysisCellDiagram = z.infer<
  typeof electrolysisCellDiagramSchema
>;
export type TitrationSetupDiagram = z.infer<typeof titrationSetupDiagramSchema>;
export type GasContainerDiagram = z.infer<typeof gasContainerDiagramSchema>;
export type DataTableDiagram = z.infer<typeof dataTableDiagramSchema>;
export type PhysicsCircuitDiagram = z.infer<typeof physicsCircuitDiagramSchema>;
export type PhysicsOpticsMechanicsDiagram = z.infer<
  typeof physicsOpticsMechanicsDiagramSchema
>;
export type CoordinateGraphDiagram = z.infer<
  typeof coordinateGraphDiagramSchema
>;
export type MathMatrixDiagram = z.infer<typeof mathMatrixDiagramSchema>;
export type PunnettSquareDiagram = z.infer<typeof punnettSquareDiagramSchema>;
export type FlowchartDiagram = z.infer<typeof flowchartDiagramSchema>;
export type VennDiagram = z.infer<typeof vennDiagramSchema>;
export type BiologySchematicDiagram = z.infer<
  typeof biologySchematicDiagramSchema
>;
export type MatchTableDiagram = z.infer<typeof matchTableDiagramSchema>;
export type BohrAtomDiagram = z.infer<typeof bohrAtomDiagramSchema>;
export type QuestionDiagram = z.infer<typeof diagramSchema>;

const TYPE_ALIAS_MAP: Readonly<Record<string, string>> = {
  // gas_container
  gas: "gas_container",
  container: "gas_container",
  gas_cylinder: "gas_container",
  gas_cylinders: "gas_container",
  gas_jar: "gas_container",
  cylinders: "gas_container",

  // titration_setup
  titration: "titration_setup",
  burette: "titration_setup",
  acid_base_titration: "titration_setup",

  // galvanic_cell
  galvanic: "galvanic_cell",
  cell_diagram: "galvanic_cell",
  daniell_cell: "galvanic_cell",
  voltaic_cell: "galvanic_cell",
  electrochemical_cell: "galvanic_cell",

  // electrolysis_cell
  electrolysis: "electrolysis_cell",
  electrolytic_cell: "electrolysis_cell",

  // chemical_reaction
  reaction: "chemical_reaction",
  equation: "chemical_reaction",
  chemical_equation: "chemical_reaction",

  // organic_reaction
  organic: "organic_reaction",
  organic_scheme: "organic_reaction",
  reaction_scheme: "organic_reaction",

  // data_table / truth_table
  table: "data_table",
  data: "data_table",
  truth: "truth_table",

  // logic_circuit
  logic: "logic_circuit",
  circuit: "logic_circuit",
  logic_gate: "logic_circuit",
  logic_gates: "logic_circuit",

  // physics / math / biology / english universal diagram aliases
  electric_circuit: "physics_circuit",
  resistor_circuit: "physics_circuit",
  wheatstone_bridge: "physics_circuit",
  optics: "physics_optics_mechanics",
  mechanics: "physics_optics_mechanics",
  graph: "coordinate_graph",
  energy_profile: "coordinate_graph",
  matrix: "math_matrix",
  determinant: "math_matrix",
  punnett: "punnett_square",
  flow_chart: "flowchart",
  venn: "venn_diagram",
  food_chain: "biology_schematic",
  dna: "biology_schematic",
  match_column: "match_table",
  substitution_table: "match_table",
  bohr: "bohr_atom",
  bohr_model: "bohr_atom",
  atom_model: "bohr_atom",
};

function asString(val: unknown): string | undefined {
  return typeof val === "string" && val.trim().length > 0
    ? val.trim()
    : undefined;
}

/**
 * Coerces common LLM diagram shape/alias variations (e.g. `data` wrapper,
 * `caption` vs `title`, `burette` vs `burette_solution`, `{ from, to, reagents }`
 * in `organic_reaction`, `cell_diagram` -> `galvanic_cell`) into our strict Zod schema.
 */
export function coerceDiagramPayload(raw: unknown): unknown {
  if (typeof raw === "string") {
    return { _rawTitle: raw.trim() };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }

  const obj = raw as Record<string, unknown>;
  const rawType = asString(
    obj.type ?? obj.diagram_type ?? obj.kind ?? obj.chart_type ?? obj.diagramType
  );
  const normalizedKey = rawType ? rawType.toLowerCase().replace(/[\s-]+/g, "_") : "";
  const canonicalType = TYPE_ALIAS_MAP[normalizedKey] ?? normalizedKey;
  const title = asString(obj.title ?? obj.caption ?? obj.label);

  // Merge nested `data` object if AI wrapped fields inside `data: { ... }`
  const nestedObj =
    obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : null;
  const base: Record<string, unknown> = {
    ...(nestedObj ?? {}),
    ...obj,
    type: canonicalType || obj.type,
    ...(title ? { title } : {}),
  };

  if (canonicalType === "organic_reaction") {
    const rawSteps = Array.isArray(base.steps)
      ? base.steps
      : Array.isArray(obj.data)
        ? obj.data
        : Array.isArray(base.reactions)
          ? base.reactions
          : null;

    if (rawSteps) {
      base.steps = rawSteps
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s) => {
          if (Array.isArray(s.reactants) && Array.isArray(s.products)) {
            return s;
          }
          const fromSmiles = asString(s.from ?? s.reactant ?? s.start);
          const toSmiles = asString(s.to ?? s.product ?? s.end);
          if (fromSmiles && toSmiles) {
            return {
              reactants: [{ smiles: fromSmiles }],
              arrow_top: asString(s.reagents ?? s.condition ?? s.arrow_top),
              arrow_bottom: asString(s.arrow_bottom ?? s.temperature),
              arrow_type: s.arrow_type === "reversible" ? "reversible" : "forward",
              products: [{ smiles: toSmiles }],
              note: asString(s.description ?? s.note),
            };
          }
          return s;
        });
    }
  } else if (canonicalType === "titration_setup") {
    base.burette_solution = asString(
      base.burette_solution ?? base.burette ?? base.titrant
    );
    base.flask_solution = asString(
      base.flask_solution ?? base.conical_flask ?? base.flask ?? base.analyte
    );
    base.indicator = asString(base.indicator);
  } else if (canonicalType === "galvanic_cell") {
    base.anode_metal = asString(base.anode_metal ?? base.anode);
    base.cathode_metal = asString(base.cathode_metal ?? base.cathode);
    base.anode_solution = asString(
      base.anode_solution ?? base.electrolyte_anode ?? base.anode_electrolyte
    );
    base.cathode_solution = asString(
      base.cathode_solution ??
        base.electrolyte_cathode ??
        base.cathode_electrolyte
    );
    base.salt_bridge = asString(base.salt_bridge);
  } else if (canonicalType === "electrolysis_cell") {
    base.anode_label = asString(base.anode_label ?? base.anode);
    base.cathode_label = asString(base.cathode_label ?? base.cathode);
    base.electrolyte = asString(base.electrolyte ?? base.solution);
  } else if (canonicalType === "gas_container") {
    const rawContainers = Array.isArray(base.containers)
      ? base.containers
      : Array.isArray(base.cylinders)
        ? base.cylinders
        : Array.isArray(obj.data)
          ? obj.data
          : null;
    if (rawContainers) {
      base.containers = rawContainers
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c, idx) => ({
          id: asString(c.id ?? c.label) ?? String.fromCharCode(65 + idx),
          gas_name: asString(c.gas_name ?? c.gas ?? c.name) ?? "Gas",
          pressure: asString(c.pressure ?? c.P),
          volume: asString(c.volume ?? c.V),
          temperature: asString(c.temperature ?? c.T),
          amount: asString(c.amount ?? c.mass ?? c.moles),
        }));
    }
  } else if (canonicalType === "chemical_reaction") {
    if (!Array.isArray(base.equations) && Array.isArray(obj.data)) {
      base.equations = obj.data;
    }
  }

  return base;
}

export function parseDiagramSafe(raw: unknown): QuestionDiagram | null {
  if (!raw) return null;
  const coerced = coerceDiagramPayload(raw);
  const parsed = diagramSchema.safeParse(coerced);
  return parsed.success ? parsed.data : null;
}

export function parseDiagramWithError(
  raw: unknown
): { diagram: QuestionDiagram; error: null } | { diagram: null; error: string } {
  if (!raw) {
    return { diagram: null, error: "ডায়াগ্রাম ডেটা খালি।" };
  }
  const coerced = coerceDiagramPayload(raw);
  const parsed = diagramSchema.safeParse(coerced);
  if (parsed.success) {
    return { diagram: parsed.data, error: null };
  }
  const firstIssue = parsed.error.issues[0];
  const pathStr = firstIssue?.path?.join(".") || "diagram";
  return {
    diagram: null,
    error: `${pathStr}: ${firstIssue?.message ?? "অবৈধ ডায়াগ্রাম স্কিমা"}`,
  };
}

export interface LogicCircuitValidation {
  valid: boolean;
  error?: string;
  layers: Map<string, number>;
}

/**
 * Validates that a logic_circuit has no unknown input IDs, no duplicate gate IDs,
 * valid output_from, and no cyclic dependencies, returning topological column layers.
 */
export function validateLogicCircuit(
  diagram: LogicCircuitDiagram
): LogicCircuitValidation {
  const inputSet = new Set(diagram.inputs);
  const gateMap = new Map<string, LogicCircuitDiagram["gates"][number]>();

  for (const g of diagram.gates) {
    if (gateMap.has(g.id) || inputSet.has(g.id)) {
      return {
        valid: false,
        error: `ডুপ্লিকেট গেট বা ইনপুট আইডি: ${g.id}`,
        layers: new Map(),
      };
    }
    gateMap.set(g.id, g);
  }

  for (const g of diagram.gates) {
    for (const inp of g.inputs) {
      if (!inputSet.has(inp) && !gateMap.has(inp)) {
        return {
          valid: false,
          error: `অজানা ইনপুট আইডি "${inp}" (গেট: ${g.id})`,
          layers: new Map(),
        };
      }
    }
  }

  if (!inputSet.has(diagram.output_from) && !gateMap.has(diagram.output_from)) {
    return {
      valid: false,
      error: `অজানা আউটপুট উৎস "${diagram.output_from}"`,
      layers: new Map(),
    };
  }

  const layers = new Map<string, number>();
  const visiting = new Set<string>();

  function computeLayer(nodeId: string): number | null {
    if (inputSet.has(nodeId)) return 0;
    const cached = layers.get(nodeId);
    if (cached !== undefined) return cached;
    if (visiting.has(nodeId)) return null; // Cycle detected!

    visiting.add(nodeId);
    const gate = gateMap.get(nodeId);
    if (!gate) return null;

    let maxInputLayer = 0;
    for (const inp of gate.inputs) {
      const inpLayer = computeLayer(inp);
      if (inpLayer === null) return null;
      if (inpLayer > maxInputLayer) maxInputLayer = inpLayer;
    }

    visiting.delete(nodeId);
    const layer = maxInputLayer + 1;
    layers.set(nodeId, layer);
    return layer;
  }

  for (const g of diagram.gates) {
    if (computeLayer(g.id) === null) {
      return {
        valid: false,
        error: `লজিক সার্কিটে চক্রাকার (cyclic) সংযোগ ধরা পড়েছে (${g.id})।`,
        layers: new Map(),
      };
    }
  }

  return { valid: true, layers };
}
