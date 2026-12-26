/**
 * Shared pure TypeScript types for NablaBoard simulation modules.
 *
 * RULE: Zero React, DOM, browser storage, or Zustand imports are allowed here.
 */

export interface Vector2D {
  x: number;
  y: number;
}

export interface ParameterDefinition {
  id: string;
  label: string;
  symbolLatex: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface SimulationPreset<TParams> {
  id: string;
  label: string;
  description?: string;
  params: TParams;
}
