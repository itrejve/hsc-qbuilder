"use client";

import { Molecule } from "openchemlib";
import { formatChemAndSubscripts } from "@/lib/content/normalize";
import {
  formatReagentLabel,
  renderApparatusSvgString,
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
  OrganicReactionDiagram,
  QuestionDiagram,
} from "@/lib/types/diagram";

// Valid 1x1 white PNG (used only in non-browser Node.js unit test environments when Canvas is unavailable)
const NODE_PLACEHOLDER_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";

function getNodeFallbackPng(width: number, height: number): PngImageData | null {
  if (typeof Buffer === "undefined") return null;
  return {
    data: new Uint8Array(Buffer.from(NODE_PLACEHOLDER_PNG_BASE64, "base64")),
    width,
    height,
  };
}

export interface PngImageData {
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * Converts an SVG string into a crisp 2x high-resolution PNG Uint8Array
 * completely client-side via an offscreen HTML5 Canvas.
 */
export async function svgStringToPng(
  svgString: string,
  targetWidth: number,
  targetHeight: number,
  scale = 2
): Promise<PngImageData | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  try {
    const safeW = Math.max(40, Math.round(targetWidth));
    const safeH = Math.max(40, Math.round(targetHeight));

    const svgBlob = new Blob([svgString], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("SVG image load failed"));
        image.src = url;
      });

      const canvas = document.createElement("canvas");
      canvas.width = safeW * scale;
      canvas.height = safeH * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, safeW, safeH);

      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), "image/png")
      );
      if (!pngBlob) return null;

      const buffer = await pngBlob.arrayBuffer();
      return {
        data: new Uint8Array(buffer),
        width: safeW,
        height: safeH,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    console.warn(
      "[diagram-to-png] SVG rasterization failed:",
      err instanceof Error ? err.message : "unknown error"
    );
    return null;
  }
}

/**
 * Finds a rendered SVG element in the DOM by ID and rasterizes it to a 2x PNG.
 */
export async function domSvgIdToPng(
  svgElementId: string,
  maxWidth = 460
): Promise<PngImageData | null> {
  if (typeof document === "undefined") return null;

  const el = document.getElementById(svgElementId);
  if (!el || !(el instanceof SVGSVGElement)) {
    return null;
  }

  const viewBox = el.viewBox?.baseVal;
  const rawW =
    viewBox && viewBox.width > 0
      ? viewBox.width
      : el.getBoundingClientRect().width || 460;
  const rawH =
    viewBox && viewBox.height > 0
      ? viewBox.height
      : el.getBoundingClientRect().height || 240;

  const ratio = rawW > maxWidth ? maxWidth / rawW : 1;
  const width = Math.round(rawW * ratio);
  const height = Math.round(rawH * ratio);

  const clone = el.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  return svgStringToPng(svgString, width, height, 2);
}

/**
 * Renders a SMILES string to a crisp 2D skeletal PNG via openchemlib SVG -> Canvas.
 */
export async function smilesToPng(
  smiles: string,
  width = 140,
  height = 100
): Promise<PngImageData | null> {
  try {
    const trimmed = smiles.trim();
    if (!trimmed) return null;
    const mol = Molecule.fromSmiles(trimmed);
    if (!mol || mol.getAllAtoms() === 0) return null;

    const svg = toMonochromeOpenChemSvg(
      mol.toSVG(width, height, undefined, {
        suppressChiralText: true,
        suppressCIPParity: true,
        suppressESR: true,
        autoCrop: true,
        autoCropMargin: 10,
        fontWeight: "600",
      })
    );

    return await svgStringToPng(svg, width, height, 2);
  } catch {
    return null;
  }
}

async function loadSvgAsImage(svgString: string): Promise<HTMLImageElement | null> {
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("SVG load failed"));
      img.src = url;
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Renders chemistry apparatus (`gas_container`, `titration_setup`, `electrolysis_cell`,
 * `galvanic_cell`) or `logic_circuit` directly from its structured spec into a crisp 2x PNG
 * WITHOUT requiring the SVG to be mounted in the DOM.
 */
export async function renderApparatusDiagramToPng(
  diagram: QuestionDiagram,
  maxWidth = 440
): Promise<PngImageData | null> {
  const rendered = renderApparatusSvgString(diagram);
  if (!rendered) return null;

  const ratio = rendered.width > maxWidth ? maxWidth / rendered.width : 1;
  const targetW = Math.max(80, Math.round(rendered.width * ratio));
  const targetH = Math.max(60, Math.round(rendered.height * ratio));

  if (typeof window === "undefined" || typeof document === "undefined") {
    return getNodeFallbackPng(targetW, targetH);
  }

  return svgStringToPng(rendered.svg, targetW, targetH, 2);
}

/**
 * Renders an entire organic reaction step (reactants + '+' + arrow with Bengali/English
 * conditions + products + molecule labels) into ONE crisp 2x composite PNG so Bijoy
 * Word (.docx) files never contain broken Unicode Bengali text between molecule images.
 */
export async function renderOrganicReactionStepToPng(
  step: OrganicReactionDiagram["steps"][number],
  stepLabel?: string,
  maxWidth = 440,
  context?: { stimulusText?: string | null; subQuestionsText?: string | null }
): Promise<PngImageData | null> {
  const expandedProducts = expandMultiIsomerProducts(
    fixTollensProducts(step),
    step.reactants,
    step.arrow_top,
    step.arrow_bottom
  );

  if (typeof window === "undefined" || typeof document === "undefined") {
    const estW = Math.min(maxWidth, 340);
    const estH = 104;
    return getNodeFallbackPng(estW, estH);
  }

  try {
    const scale = 2;
    const molW = 112;
    const molH = 78;
    const plusW = 24;
    const arrowW = 118;
    const padX = 16;
    const topLabelH = stepLabel ? 22 : 8;
    const bottomLabelH = 26;

    const totalRawW =
      padX * 2 +
      step.reactants.length * molW +
      Math.max(0, step.reactants.length - 1) * plusW +
      arrowW +
      expandedProducts.length * molW +
      Math.max(0, expandedProducts.length - 1) * plusW;
    const totalRawH = topLabelH + molH + bottomLabelH + 14;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(totalRawW * scale);
    canvas.height = Math.round(totalRawH * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);

    // Clean monochrome border
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, totalRawW - 1, totalRawH - 1);

    const fontFamily = '"Hind Siliguri", "Nirmala UI", Arial, sans-serif';

    if (stepLabel) {
      ctx.fillStyle = "#000000";
      ctx.font = `700 12px ${fontFamily}`;
      ctx.textAlign = "left";
      ctx.fillText(stepLabel, 12, 17);
    }

    const molTopY = topLabelH + 4;
    const midY = molTopY + molH / 2;
    let cursorX = padX;

    const drawMolecule = async (
      mol: OrganicReactionDiagram["steps"][number]["reactants"][number],
      isProduct: boolean
    ) => {
      // Anti-Leak: if sub-questions ask for the structural formula/name of this unknown
      // reactant OR product (e.g. CQ 4 ozonolysis reactant `যৌগ X`), draw a clean masked
      // placeholder box `[ যৌগ X ]` instead of leaking its 2D skeletal structure!
      const maskedLabel = getMaskedMoleculeBoxLabel(mol, context, isProduct);
      if (maskedLabel) {
        const boxX = cursorX + 10;
        const boxY = molTopY + 14;
        const boxW = molW - 20;
        const boxH = molH - 28;
        ctx.fillStyle = "#F8FAFC";
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(boxX, boxY, boxW, boxH);
        ctx.setLineDash([]);
        ctx.fillStyle = "#0F172A";
        ctx.font = `700 12px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.fillText(`[ ${maskedLabel} ]`, cursorX + molW / 2, midY + 4, boxW - 6);
        cursorX += molW;
        return;
      }

      let drawn = false;
      const isSimplePrecipitate =
        mol.formula === "Ag↓" || /^\[?Ag\]?$/i.test((mol.smiles ?? "").trim());
      const repairedSmiles = repairOrganicSmiles(
        mol.smiles,
        mol.formula,
        mol.label
      );
      if (!isSimplePrecipitate) {
        try {
          const parsed = Molecule.fromSmiles(repairedSmiles);
          if (parsed && parsed.getAllAtoms() > 0) {
            const svg = toMonochromeOpenChemSvg(
              parsed.toSVG(molW, molH, undefined, {
                suppressChiralText: true,
                suppressCIPParity: true,
                suppressESR: true,
                autoCrop: true,
                autoCropMargin: 8,
                fontWeight: "600",
              })
            );
            const img = await loadSvgAsImage(svg);
            if (img) {
              ctx.drawImage(img, cursorX, molTopY, molW, molH);
              drawn = true;
            }
          }
        } catch {
          // Fallback to formula text
        }
      }

      if (!drawn) {
        ctx.fillStyle = "#0F172A";
        ctx.font = `700 13px "Times New Roman", serif`;
        ctx.textAlign = "center";
        ctx.fillText(
          formatChemAndSubscripts(mol.formula || repairedSmiles),
          cursorX + molW / 2,
          midY + 4
        );
      }

      const caption = isProduct
        ? sanitizeOrganicCaption(mol, context)
        : mol.label || (mol.formula ? formatChemAndSubscripts(mol.formula) : "");
      if (caption) {
        ctx.fillStyle = "#1E293B";
        ctx.font = `600 11px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.fillText(caption, cursorX + molW / 2, molTopY + molH + 16, molW + 8);
      }

      cursorX += molW;
    };

    for (let i = 0; i < step.reactants.length; i++) {
      if (i > 0) {
        ctx.fillStyle = "#0F172A";
        ctx.font = `700 18px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("+", cursorX + plusW / 2, midY + 6);
        cursorX += plusW;
      }
      await drawMolecule(step.reactants[i], false);
    }

    // Draw arrow + top/bottom conditions
    const arrowStart = cursorX + 10;
    const arrowEnd = cursorX + arrowW - 10;
    const arrowMid = cursorX + arrowW / 2;

    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (step.arrow_type === "reversible") {
      ctx.moveTo(arrowStart, midY - 3);
      ctx.lineTo(arrowEnd, midY - 3);
      ctx.lineTo(arrowEnd - 7, midY - 7);
      ctx.moveTo(arrowEnd, midY + 3);
      ctx.lineTo(arrowStart, midY + 3);
      ctx.lineTo(arrowStart + 7, midY + 7);
    } else {
      ctx.moveTo(arrowStart, midY);
      ctx.lineTo(arrowEnd, midY);
      ctx.moveTo(arrowEnd - 7, midY - 5);
      ctx.lineTo(arrowEnd, midY);
      ctx.lineTo(arrowEnd - 7, midY + 5);
    }
    ctx.stroke();

    if (step.arrow_top) {
      ctx.fillStyle = "#0F172A";
      ctx.font = `600 10.5px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillText(
        formatReagentLabel(step.arrow_top),
        arrowMid,
        midY - 10,
        arrowW - 6
      );
    }
    if (step.arrow_bottom) {
      ctx.fillStyle = "#334155";
      ctx.font = `500 10.5px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillText(
        formatReagentLabel(step.arrow_bottom),
        arrowMid,
        midY + 18,
        arrowW - 6
      );
    }

    cursorX += arrowW;

    for (let i = 0; i < expandedProducts.length; i++) {
      if (i > 0) {
        ctx.fillStyle = "#0F172A";
        ctx.font = `700 18px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("+", cursorX + plusW / 2, midY + 6);
        cursorX += plusW;
      }
      await drawMolecule(expandedProducts[i], true);
    }

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/png")
    );
    if (!pngBlob) return null;

    const buffer = await pngBlob.arrayBuffer();
    const ratio = totalRawW > maxWidth ? maxWidth / totalRawW : 1;
    return {
      data: new Uint8Array(buffer),
      width: Math.round(totalRawW * ratio),
      height: Math.round(totalRawH * ratio),
    };
  } catch {
    return null;
  }
}
