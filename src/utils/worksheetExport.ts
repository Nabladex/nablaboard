/**
 * Backward-compatible barrel re-exporting core worksheet utilities and
 * per-simulation builders.
 *
 * Runtime simulation modules should lazily import their dedicated builder
 * (`worksheetProjectile`, `worksheetOscillator`, or `worksheetCalculus`)
 * instead of this barrel to keep simulation chunks isolated.
 */

export {
  downloadLatexFile,
  escapeLatex,
  generateWorksheetLatex,
  getWorksheetFilename,
  type WorksheetDocument,
  type WorksheetGivenItem,
  type WorksheetMetadata,
  type WorksheetQuestion,
  type WorksheetSimulationId,
} from './worksheetCore';
export {
  buildProjectileWorksheet,
  type ProjectileWorksheetPrecomputed,
} from './worksheetProjectile';
export {
  buildOscillatorWorksheet,
  type OscillatorWorksheetPrecomputed,
} from './worksheetOscillator';
export {
  buildCalculusWorksheet,
  type CalculusWorksheetPrecomputed,
} from './worksheetCalculus';
