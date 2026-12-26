import { afterEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../engine';
import {
  CALCULUS_PRESETS,
  OSCILLATOR_PRESETS,
  PROJECTILE_PRESETS,
  computeIdealProjectileMetrics,
  evaluateCalculusFunction,
  simulateCalculus,
  simulateOscillator,
  simulateProjectile,
} from '../engine';
import {
  buildCalculusWorksheet,
  buildOscillatorWorksheet,
  buildProjectileWorksheet,
  escapeLatex,
  generateWorksheetLatex,
  getWorksheetFilename,
  type WorksheetDocument,
} from './worksheetExport';

function assertNoInvalidValues(doc: WorksheetDocument): void {
  const serialized = JSON.stringify(doc);
  expect(serialized).not.toContain('NaN');
  expect(serialized).not.toContain('undefined');
  expect(doc.scenarioText.trim().length).toBeGreaterThan(0);
  expect(doc.givenData.length).toBeGreaterThan(0);
  expect(doc.questions.length).toBeGreaterThanOrEqual(3);
  expect(doc.questions.length).toBeLessThanOrEqual(4);
  expect(doc.footerText).toContain('NablaBoard');
  expect(doc.footerText).toContain('Nabladex');

  for (const q of doc.questions) {
    expect(q.prompt.trim().length).toBeGreaterThan(0);
    expect(q.solution.trim().length).toBeGreaterThan(0);
    expect(q.answer.trim().length).toBeGreaterThan(0);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('worksheetExport builders', () => {
  it('builds a coherent projectile worksheet for ideal and drag cases', () => {
    const idealParams = PROJECTILE_PRESETS[0].params;
    const idealDoc = buildProjectileWorksheet(idealParams);
    const idealSim = simulateProjectile(idealParams);

    assertNoInvalidValues(idealDoc);
    expect(idealDoc.simulationId).toBe('projectile');
    expect(idealDoc.questions[2].answer).toContain(idealSim.metrics.range.toFixed(2));
    expect(idealDoc.questions[1].answer).toContain(idealSim.metrics.maxHeight.toFixed(2));

    const dragParams = PROJECTILE_PRESETS.find((p) => p.params.dragCoeff > 0)!.params;
    const dragDoc = buildProjectileWorksheet(dragParams);
    const dragSim = simulateProjectile(dragParams);

    assertNoInvalidValues(dragDoc);
    expect(dragDoc.givenData.some((item) => item.symbolLatex === 'k')).toBe(true);
    expect(dragDoc.questions[2].answer).toContain('ideale');
    expect(dragDoc.questions[2].answer).toContain(dragSim.metrics.range.toFixed(2));
  });

  it('builds a coherent harmonic oscillator worksheet for underdamped and overdamped regimes', () => {
    const underdampedParams = OSCILLATOR_PRESETS.find((p) => p.id === 'underdamped')!.params;
    const underdampedDoc = buildOscillatorWorksheet(underdampedParams);
    const underdampedSim = simulateOscillator(underdampedParams);

    assertNoInvalidValues(underdampedDoc);
    expect(underdampedDoc.simulationId).toBe('harmonic-oscillator');
    expect(underdampedDoc.questions[0].answer).toContain(
      underdampedSim.metrics.naturalOmega.toFixed(2),
    );
    expect(underdampedDoc.questions[1].answer).toContain('Sottocritico');
    expect(underdampedDoc.questions[2].answer).toContain(
      underdampedSim.metrics.initialEnergy.toFixed(2),
    );
    expect(underdampedDoc.questions[3].answer).toContain(
      underdampedSim.metrics.dampedPeriod!.toFixed(2),
    );

    const overdampedParams = OSCILLATOR_PRESETS.find((p) => p.id === 'overdamped')!.params;
    const overdampedDoc = buildOscillatorWorksheet(overdampedParams);

    assertNoInvalidValues(overdampedDoc);
    expect(overdampedDoc.questions[1].answer).toContain('Sovracritico');
    expect(overdampedDoc.questions[3].answer).toContain('Nessuna oscillazione');
  });

  it('builds a coherent calculus worksheet matching engine derivatives and integrals', () => {
    const params = CALCULUS_PRESETS[0].params;
    const doc = buildCalculusWorksheet(params);
    const sim = simulateCalculus(params);

    assertNoInvalidValues(doc);
    expect(doc.simulationId).toBe('calculus');
    expect(doc.questions[2].answer).toContain(sim.integral.exactArea.toFixed(3));
    expect(doc.questions[3].answer).toContain(sim.integral.approximateArea.toFixed(3));
    expect(doc.questions[3].answer).toContain(sim.integral.absoluteError.toFixed(3));
  });

  it('reuses precomputed simulation results for projectile (ideal and drag) without re-running engine simulations', () => {
    const idealParams = PROJECTILE_PRESETS[0].params;
    const idealFresh = buildProjectileWorksheet(idealParams, { className: '4A' });
    const idealSim = simulateProjectile(idealParams);

    const simSpy = vi.spyOn(engine, 'simulateProjectile');
    const idealMetricsSpy = vi.spyOn(engine, 'computeIdealProjectileMetrics');

    const idealReused = buildProjectileWorksheet(
      idealParams,
      { className: '4A' },
      { simulation: idealSim, idealMetrics: null },
    );

    expect(simSpy).not.toHaveBeenCalled();
    expect(idealMetricsSpy).not.toHaveBeenCalled();
    expect(idealReused).toEqual(idealFresh);
    expect(generateWorksheetLatex(idealReused)).toBe(generateWorksheetLatex(idealFresh));

    vi.restoreAllMocks();

    const dragParams = PROJECTILE_PRESETS.find((p) => p.params.dragCoeff > 0)!.params;
    const dragFresh = buildProjectileWorksheet(dragParams, { includeSolutions: true });
    const dragSim = simulateProjectile(dragParams);
    const dragIdealMetrics = computeIdealProjectileMetrics({ ...dragParams, dragCoeff: 0 });

    const dragSimSpy = vi.spyOn(engine, 'simulateProjectile');
    const dragIdealSpy = vi.spyOn(engine, 'computeIdealProjectileMetrics');

    const dragReused = buildProjectileWorksheet(
      dragParams,
      { includeSolutions: true },
      { simulation: dragSim, idealMetrics: dragIdealMetrics },
    );

    expect(dragSimSpy).not.toHaveBeenCalled();
    expect(dragIdealSpy).not.toHaveBeenCalled();
    expect(dragReused).toEqual(dragFresh);
    expect(generateWorksheetLatex(dragReused)).toBe(generateWorksheetLatex(dragFresh));
  });

  it('reuses precomputed simulation results for oscillator without re-running simulateOscillator', () => {
    const params = OSCILLATOR_PRESETS.find((p) => p.id === 'underdamped')!.params;
    const fresh = buildOscillatorWorksheet(params, { title: 'Test Oscillatore' });
    const sim = simulateOscillator(params);

    const simSpy = vi.spyOn(engine, 'simulateOscillator');

    const reused = buildOscillatorWorksheet(
      params,
      { title: 'Test Oscillatore' },
      { simulation: sim },
    );

    expect(simSpy).not.toHaveBeenCalled();
    expect(reused).toEqual(fresh);
    expect(generateWorksheetLatex(reused)).toBe(generateWorksheetLatex(fresh));
  });

  it('reuses precomputed simulation results for calculus without re-running simulateCalculus or evaluateCalculusFunction', () => {
    const params = CALCULUS_PRESETS[0].params;
    const fresh = buildCalculusWorksheet(params, { includeSolutions: false });
    const sim = simulateCalculus(params);
    const pointEval = evaluateCalculusFunction(params, params.xPoint);

    const simSpy = vi.spyOn(engine, 'simulateCalculus');
    const evalSpy = vi.spyOn(engine, 'evaluateCalculusFunction');

    const reused = buildCalculusWorksheet(
      params,
      { includeSolutions: false },
      { simulation: sim, pointEval },
    );

    expect(simSpy).not.toHaveBeenCalled();
    expect(evalSpy).not.toHaveBeenCalled();
    expect(reused).toEqual(fresh);
    expect(generateWorksheetLatex(reused)).toBe(generateWorksheetLatex(fresh));
  });
});

describe('generateWorksheetLatex', () => {
  it('generates a complete compilable LaTeX document with and without solutions', () => {
    const withSolutions = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params, {
      includeSolutions: true,
      className: '4A Liceo',
    });
    const latexWith = generateWorksheetLatex(withSolutions);

    expect(latexWith).toContain('\\documentclass[a4paper,11pt]{article}');
    expect(latexWith).toContain('\\usepackage[italian]{babel}');
    expect(latexWith).toContain('\\usepackage{amsmath}');
    expect(latexWith).toContain('\\usepackage{amssymb}');
    expect(latexWith).toContain('\\begin{document}');
    expect(latexWith).toContain('\\end{document}');
    expect(latexWith).toContain('\\section*{Soluzioni e Svolgimento}');
    expect(latexWith).toContain('Generato con NablaBoard — by Nabladex');

    const withoutSolutions = buildProjectileWorksheet(PROJECTILE_PRESETS[0].params, {
      includeSolutions: false,
    });
    const latexWithout = generateWorksheetLatex(withoutSolutions);

    expect(latexWithout).toContain('\\begin{document}');
    expect(latexWithout).toContain('\\end{document}');
    expect(latexWithout).not.toContain('\\section*{Soluzioni e Svolgimento}');
  });

  it('escapes LaTeX special characters in title and className fields', () => {
    expect(escapeLatex('Verifica 100% — A & B _ C')).toBe(
      'Verifica 100\\% — A \\& B \\_ C',
    );

    const doc = buildCalculusWorksheet(CALCULUS_PRESETS[0].params, {
      title: 'Verifica 50% & Studio_Funzioni',
      className: '5^A #1 $Test$',
      includeSolutions: false,
    });
    const latex = generateWorksheetLatex(doc);

    expect(latex).toContain('Verifica 50\\% \\& Studio\\_Funzioni');
    expect(latex).toContain('5\\textasciicircum{}A \\#1 \\$Test\\$');
  });

  it('returns clean .tex filenames for each simulation id', () => {
    expect(getWorksheetFilename(buildProjectileWorksheet(PROJECTILE_PRESETS[0].params))).toBe(
      'nablaboard-moto-parabolico.tex',
    );
    expect(getWorksheetFilename(buildOscillatorWorksheet(OSCILLATOR_PRESETS[0].params))).toBe(
      'nablaboard-oscillatore-armonico.tex',
    );
    expect(getWorksheetFilename(buildCalculusWorksheet(CALCULUS_PRESETS[0].params))).toBe(
      'nablaboard-derivate-integrali.tex',
    );
  });
});
