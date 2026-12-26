/**
 * Core pure TypeScript worksheet types, LaTeX serialization, and file download
 * helpers for NablaBoard.
 *
 * RULE: Zero React imports and zero physics engine imports.
 */

import { BRAND } from '../config/brand';

export interface WorksheetGivenItem {
  label: string;
  symbolLatex: string;
  value: string;
}

export interface WorksheetQuestion {
  number: number;
  prompt: string;
  promptLatex?: string;
  solution: string;
  solutionLatex?: string;
  answer: string;
}

export interface WorksheetMetadata {
  title: string;
  subtitle: string;
  className?: string;
  date?: string;
  includeSolutions: boolean;
}

export type WorksheetSimulationId =
  | 'projectile'
  | 'harmonic-oscillator'
  | 'calculus';

export interface WorksheetDocument {
  simulationId: WorksheetSimulationId;
  metadata: WorksheetMetadata;
  scenarioText: string;
  givenData: WorksheetGivenItem[];
  questions: WorksheetQuestion[];
  footerText: string;
}

export const DEFAULT_FOOTER_TEXT = `Generato con ${BRAND.name} — ${BRAND.signature}`;

export function fmt(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  const clean = Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
  return clean.toFixed(decimals);
}

function defaultDateString(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function buildMetadata(
  defaultTitle: string,
  defaultSubtitle: string,
  overrides?: Partial<WorksheetMetadata>,
): WorksheetMetadata {
  return {
    title:
      overrides?.title && overrides.title.trim().length > 0
        ? overrides.title.trim()
        : defaultTitle,
    subtitle:
      overrides?.subtitle && overrides.subtitle.trim().length > 0
        ? overrides.subtitle.trim()
        : defaultSubtitle,
    className:
      overrides?.className !== undefined && overrides.className.trim().length > 0
        ? overrides.className.trim()
        : undefined,
    date:
      overrides?.date !== undefined && overrides.date.trim().length > 0
        ? overrides.date.trim()
        : defaultDateString(),
    includeSolutions: overrides?.includeSolutions ?? true,
  };
}

/**
 * Escapes LaTeX special characters inside free-text fields.
 */
export function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([%&#_{}$])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function escapeLatexWithUnits(text: string): string {
  return escapeLatex(text)
    .replace(/°/g, '$^\\circ$')
    .replace(/²/g, '$^2$')
    .replace(/³/g, '$^3$')
    .replace(/⁻¹/g, '$^{-1}$')
    .replace(/₀/g, '$_0$')
    .replace(/ₓ/g, '$_x$')
    .replace(/ᵧ/g, '$_y$')
    .replace(/ₘ/g, '$_m$')
    .replace(/ₐ/g, '$_a$')
    .replace(/ₙ/g, '$_n$')
    .replace(/ₛ/g, '$_s$')
    .replace(/ω/g, '$\\omega$')
    .replace(/ζ/g, '$\\zeta$')
    .replace(/θ/g, '$\\theta$')
    .replace(/·/g, '$\\cdot$');
}

/**
 * Generates a complete, standalone, compilable LaTeX document from a WorksheetDocument.
 */
export function generateWorksheetLatex(doc: WorksheetDocument): string {
  const { metadata, scenarioText, givenData, questions, footerText } = doc;

  const metaLineParts: string[] = [];
  if (metadata.className) {
    metaLineParts.push(`\\textbf{Classe:} ${escapeLatex(metadata.className)}`);
  }
  if (metadata.date) {
    metaLineParts.push(`\\textbf{Data:} ${escapeLatex(metadata.date)}`);
  }
  metaLineParts.push('\\textbf{Studente:} \\rule{4.5cm}{0.4pt}');

  const givenLines = givenData
    .map((item) => {
      const valuePart = item.value
        ? ` = ${escapeLatexWithUnits(item.value)}`
        : '';
      return `  \\item ${escapeLatex(item.label)}: $${item.symbolLatex}$${valuePart}`;
    })
    .join('\n');

  const questionBlocks = questions
    .map((q) => {
      const promptLine = `  \\item ${escapeLatexWithUnits(q.prompt)}`;
      if (q.promptLatex) {
        return `${promptLine}\n  \\[\n    ${q.promptLatex}\n  \\]`;
      }
      return promptLine;
    })
    .join('\n\n');

  const solutionSection = metadata.includeSolutions
    ? [
        '',
        '\\vspace{0.8em}',
        '\\section*{Soluzioni e Svolgimento}',
        '\\begin{enumerate}',
        ...questions.map((q) => {
          const lines: string[] = [
            `  \\item ${escapeLatexWithUnits(q.solution)}`,
          ];
          if (q.solutionLatex) {
            lines.push(`  \\[\n    ${q.solutionLatex}\n  \\]`);
          }
          lines.push(`  \\textbf{Risposta:} ${escapeLatexWithUnits(q.answer)}`);
          return lines.join('\n');
        }),
        '\\end{enumerate}',
      ].join('\n')
    : '';

  return [
    '\\documentclass[a4paper,11pt]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage[italian]{babel}',
    '\\usepackage{amsmath}',
    '\\usepackage{amssymb}',
    '\\usepackage[a4paper,margin=2cm]{geometry}',
    '\\usepackage{fancyhdr}',
    '',
    '\\pagestyle{fancy}',
    '\\fancyhf{}',
    `\\fancyfoot[C]{\\footnotesize ${escapeLatex(footerText)}}`,
    '\\renewcommand{\\headrulewidth}{0pt}',
    '',
    '\\begin{document}',
    '',
    '\\begin{center}',
    `  {\\Large\\textbf{${escapeLatex(metadata.title)}}}\\\\[0.3em]`,
    `  {\\normalsize\\textit{${escapeLatex(metadata.subtitle)}}}`,
    '\\end{center}',
    '',
    '\\vspace{0.5em}',
    `\\noindent ${metaLineParts.join(' \\hfill ')}`,
    '\\par\\noindent\\rule{\\textwidth}{0.6pt}',
    '',
    '\\section*{Testo del Problema}',
    escapeLatexWithUnits(scenarioText),
    '',
    '\\subsection*{Dati}',
    '\\begin{itemize}',
    givenLines,
    '\\end{itemize}',
    '',
    '\\section*{Quesiti}',
    '\\begin{enumerate}',
    questionBlocks,
    '\\end{enumerate}',
    solutionSection,
    '',
    '\\vfill',
    '\\begin{center}',
    `  \\footnotesize ${escapeLatex(footerText)}`,
    '\\end{center}',
    '',
    '\\end{document}',
    '',
  ].join('\n');
}

/**
 * Produces a clean download filename for a worksheet's `.tex` source.
 */
export function getWorksheetFilename(doc: WorksheetDocument): string {
  switch (doc.simulationId) {
    case 'projectile':
      return 'nablaboard-moto-parabolico.tex';
    case 'harmonic-oscillator':
      return 'nablaboard-oscillatore-armonico.tex';
    case 'calculus':
      return 'nablaboard-derivate-integrali.tex';
  }
}

/**
 * Browser-safe helper to trigger a `.tex` file download.
 */
export function downloadLatexFile(filename: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const safeName = filename.endsWith('.tex') ? filename : `${filename}.tex`;
  const blob = new Blob([content], { type: 'application/x-tex;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = safeName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(objectUrl);
}
