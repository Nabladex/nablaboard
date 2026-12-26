/**
 * Placeholder utilities for future PDF and LaTeX export features.
 */

export type ExportFormat = 'pdf' | 'latex';

export interface ExportPayload {
  title: string;
  formulaLatex: string;
  format: ExportFormat;
}

export function exportFormulaAsLatex(formula: string): string {
  return `\\[\n${formula}\n\\]`;
}

export * from './worksheetExport';

