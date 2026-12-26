/**
 * Derivatives and Riemann Integrals worksheet builder.
 *
 * RULE: Zero React imports. Imports only from `src/engine/calculus` and `./worksheetCore`.
 */

import {
  evaluateCalculusFunction,
  simulateCalculus,
  type CalculusParams,
  type CalculusSimulationResult,
  type FunctionEvaluation,
  type RiemannMethod,
} from '../engine/calculus';
import {
  DEFAULT_FOOTER_TEXT,
  buildMetadata,
  fmt,
  type WorksheetDocument,
  type WorksheetGivenItem,
  type WorksheetMetadata,
  type WorksheetQuestion,
} from './worksheetCore';

const RIEMANN_METHOD_LABELS: Record<RiemannMethod, string> = {
  left: 'sinistra',
  right: 'destra',
  midpoint: 'punto medio',
  trapezoid: 'trapezi',
};

export interface CalculusWorksheetPrecomputed {
  simulation?: CalculusSimulationResult;
  pointEval?: FunctionEvaluation;
}

function getConcavityDescription(secondDerivative: number): string {
  if (secondDerivative > 1e-4) return 'Convessa (concavità verso l’alto)';
  if (secondDerivative < -1e-4) return 'Concava (concavità verso il basso)';
  return 'Punto di flesso o derivata seconda nulla';
}

/**
 * Builds a structured worksheet for the Derivatives and Riemann Integrals simulation.
 */
export function buildCalculusWorksheet(
  params: CalculusParams,
  overrides?: Partial<WorksheetMetadata>,
  precomputed?: CalculusWorksheetPrecomputed,
): WorksheetDocument {
  const simulation = precomputed?.simulation ?? simulateCalculus(params);
  const pointEval = precomputed?.pointEval ?? evaluateCalculusFunction(params, params.xPoint);
  const { tangent, integral, functionLatex, derivativeLatex } = simulation;
  const methodLabel = RIEMANN_METHOD_LABELS[params.riemannMethod];
  const concavity = getConcavityDescription(pointEval.secondDerivative);
  const relErrPct = fmt(integral.relativeError * 100, 2);

  const givenData: WorksheetGivenItem[] = [
    { label: 'Funzione', symbolLatex: 'f(x)', value: functionLatex.replace(/^f\(x\)\s*=\s*/, '') },
    { label: 'Punto di tangenza', symbolLatex: 'x_0', value: fmt(params.xPoint) },
    { label: 'Intervallo di integrazione', symbolLatex: '[x_1, x_2]', value: `[${fmt(params.intervalStart)}, ${fmt(params.intervalEnd)}]` },
    { label: 'Suddivisioni Riemann', symbolLatex: 'n', value: String(simulation.params.riemannCount) },
    { label: 'Metodo Riemann', symbolLatex: 'M', value: methodLabel },
  ];

  const scenarioText = `Si consideri la funzione assegnata e il suo studio nell’intorno del punto x₀ = ${fmt(params.xPoint)} e sull’intervallo di integrazione [${fmt(params.intervalStart)}, ${fmt(params.intervalEnd)}] con n = ${simulation.params.riemannCount} suddivisioni (metodo: ${methodLabel}).`;

  const questions: WorksheetQuestion[] = [
    {
      number: 1,
      prompt:
        'Determina l’espressione della derivata prima f\'(x) e calcola la pendenza della curva nel punto x₀.',
      promptLatex: `${functionLatex}, \\quad x_0 = ${fmt(params.xPoint)}`,
      solution:
        'Derivando analiticamente f(x) rispetto a x e valutando il risultato in x₀ si ottiene il coefficiente angolare della tangente.',
      solutionLatex: `${derivativeLatex}, \\quad f'(${fmt(params.xPoint)}) = ${fmt(pointEval.derivative)}`,
      answer: `f'(${fmt(params.xPoint)}) = ${fmt(pointEval.derivative)}`,
    },
    {
      number: 2,
      prompt:
        'Scrivi l’equazione della retta tangente al grafico in x₀ e stabilisci la concavità della funzione nello stesso punto tramite il segno di f\'\'(x₀).',
      promptLatex: 'y - f(x_0) = f\'(x_0)(x - x_0)',
      solution: `In x₀ = ${fmt(params.xPoint)} si ha f(x₀) = ${fmt(pointEval.y)} e f''(x₀) = ${fmt(pointEval.secondDerivative)}, quindi la curva è: ${concavity.toLowerCase()}.`,
      solutionLatex: `${tangent.equationLatex}, \\quad f''(${fmt(params.xPoint)}) = ${fmt(pointEval.secondDerivative)}`,
      answer: `${tangent.equationLatex.replace(/\s+/g, ' ')}; ${concavity}`,
    },
    {
      number: 3,
      prompt:
        'Calcola il valore esatto dell’integrale definito sull’intervallo [x₁, x₂] applicando il Teorema Fondamentale del Calcolo.',
      promptLatex: `I = \\int_{${fmt(params.intervalStart)}}^{${fmt(params.intervalEnd)}} f(x)\\,dx`,
      solution:
        'Individuando una primitiva F(x) di f(x) si calcola I = F(x₂) - F(x₁).',
      solutionLatex: `I = \\int_{${fmt(params.intervalStart)}}^{${fmt(params.intervalEnd)}} f(x)\\,dx = ${fmt(integral.exactArea, 3)}`,
      answer: `I = ${fmt(integral.exactArea, 3)}`,
    },
    {
      number: 4,
      prompt: `Confronta l’integrale esatto con la somma di Riemann Sₙ calcolata con n = ${simulation.params.riemannCount} suddivisioni (metodo: ${methodLabel}) e determina l’errore assoluto |E|.`,
      promptLatex: '|E| = |S_n - I|',
      solution: `La stima numerica vale Sₙ = ${fmt(integral.approximateArea, 3)}. La discrepanza rispetto al valore analitico è |E| = ${fmt(integral.absoluteError, 3)} (${relErrPct}% relativo).`,
      solutionLatex: `S_{${simulation.params.riemannCount}} = ${fmt(integral.approximateArea, 3)}, \\quad |E| = ${fmt(integral.absoluteError, 3)}\\;(${relErrPct}\\%)`,
      answer: `Sₙ = ${fmt(integral.approximateArea, 3)}; |E| = ${fmt(integral.absoluteError, 3)} (${relErrPct}%)`,
    },
  ];

  return {
    simulationId: 'calculus',
    metadata: buildMetadata(
      'Scheda Esercizi — Derivate e Integrali',
      'Analisi matematica: retta tangente, concavità e approssimazione di Riemann',
      overrides,
    ),
    scenarioText,
    givenData,
    questions,
    footerText: DEFAULT_FOOTER_TEXT,
  };
}
