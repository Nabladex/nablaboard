/**
 * Damped Harmonic Oscillator worksheet builder.
 *
 * RULE: Zero React imports. Imports only from `src/engine/oscillator` and `./worksheetCore`.
 */

import {
  simulateOscillator,
  type DampingRegime,
  type OscillatorParams,
  type OscillatorSimulationResult,
} from '../engine/oscillator';
import {
  DEFAULT_FOOTER_TEXT,
  buildMetadata,
  fmt,
  type WorksheetDocument,
  type WorksheetGivenItem,
  type WorksheetMetadata,
  type WorksheetQuestion,
} from './worksheetCore';

const REGIME_LABELS: Record<DampingRegime, string> = {
  undamped: 'Non smorzato',
  underdamped: 'Sottocritico',
  'critically-damped': 'Critico',
  overdamped: 'Sovracritico',
};

export interface OscillatorWorksheetPrecomputed {
  simulation?: OscillatorSimulationResult;
}

/**
 * Builds a structured worksheet for the Damped Harmonic Oscillator simulation.
 */
export function buildOscillatorWorksheet(
  params: OscillatorParams,
  overrides?: Partial<WorksheetMetadata>,
  precomputed?: OscillatorWorksheetPrecomputed,
): WorksheetDocument {
  const simulation = precomputed?.simulation ?? simulateOscillator(params);
  const { metrics, samples } = simulation;
  const lastSample = samples[samples.length - 1];
  const dissipatedEnergy = lastSample
    ? lastSample.dissipatedEnergy
    : Math.max(0, metrics.initialEnergy - metrics.finalEnergy);
  const regimeLabel = REGIME_LABELS[metrics.regime];

  const givenData: WorksheetGivenItem[] = [
    { label: 'Massa', symbolLatex: 'm', value: `${fmt(params.mass)} kg` },
    { label: 'Costante elastica', symbolLatex: 'k', value: `${fmt(params.stiffness)} N/m` },
    { label: 'Smorzamento viscoso', symbolLatex: 'c', value: `${fmt(params.damping)} N·s/m` },
    { label: 'Posizione iniziale', symbolLatex: 'x_0', value: `${fmt(params.x0)} m` },
    { label: 'Velocità iniziale', symbolLatex: 'v_0', value: `${fmt(params.v0)} m/s` },
    { label: 'Finestra temporale', symbolLatex: 'T_{\\text{fin}}', value: `${fmt(params.duration, 1)} s` },
  ];

  const scenarioText = `Un sistema massa-molla-smorzatore di massa ${fmt(params.mass)} kg e costante elastica ${fmt(params.stiffness)} N/m è sottoposto a smorzamento viscoso c = ${fmt(params.damping)} N·s/m. Viene osservato nell’intervallo [0, ${fmt(params.duration, 1)}] s a partire dalle condizioni iniziali x₀ = ${fmt(params.x0)} m e v₀ = ${fmt(params.v0)} m/s.`;

  const hasDampedPeriod = metrics.dampedPeriod !== null && metrics.dampedOmega !== null;

  const questions: WorksheetQuestion[] = [
    {
      number: 1,
      prompt:
        'Calcola la pulsazione naturale ω₀ e il periodo proprio T₀ dell’oscillatore libero non smorzato.',
      promptLatex: '\\omega_0 = \\sqrt{\\frac{k}{m}}, \\quad T_0 = \\frac{2\\pi}{\\omega_0}',
      solution:
        'La pulsazione naturale dipende esclusivamente dal rapporto tra costante elastica e massa.',
      solutionLatex: `\\omega_0 = \\sqrt{\\frac{${fmt(params.stiffness)}}{${fmt(params.mass)}}} = ${fmt(metrics.naturalOmega)}\\,\\text{rad/s}, \\quad T_0 = \\frac{2\\pi}{${fmt(metrics.naturalOmega)}} = ${fmt(metrics.naturalPeriod)}\\,\\text{s}`,
      answer: `ω₀ = ${fmt(metrics.naturalOmega)} rad/s; T₀ = ${fmt(metrics.naturalPeriod)} s`,
    },
    {
      number: 2,
      prompt:
        'Determina il fattore di smorzamento ζ e classifica il regime dinamico del sistema (non smorzato, sottocritico, critico o sovracritico).',
      promptLatex: '\\zeta = \\frac{c}{2\\sqrt{mk}}',
      solution: `Confrontando ζ = ${fmt(metrics.dampingRatio, 3)} con i valori critici 0 e 1, il sistema risulta in regime ${regimeLabel.toLowerCase()}.`,
      solutionLatex: `\\zeta = \\frac{${fmt(params.damping)}}{2\\sqrt{${fmt(params.mass)} \\cdot ${fmt(params.stiffness)}}} = ${fmt(metrics.dampingRatio, 3)} \\implies \\text{${regimeLabel}}`,
      answer: `ζ = ${fmt(metrics.dampingRatio, 3)} — Regime: ${regimeLabel}`,
    },
    {
      number: 3,
      prompt:
        'Calcola l’energia meccanica iniziale E₀ immagazzinata nel sistema all’istante t = 0.',
      promptLatex: 'E_0 = \\frac{1}{2} m v_0^2 + \\frac{1}{2} k x_0^2',
      solution:
        'Sommando l’energia cinetica iniziale e l’energia potenziale elastica iniziale si ottiene E₀.',
      solutionLatex: `E_0 = \\frac{1}{2}(${fmt(params.mass)})(${fmt(params.v0)})^2 + \\frac{1}{2}(${fmt(params.stiffness)})(${fmt(params.x0)})^2 = ${fmt(metrics.initialEnergy)}\\,\\text{J}`,
      answer: `E₀ = ${fmt(metrics.initialEnergy)} J`,
    },
    {
      number: 4,
      prompt: hasDampedPeriod
        ? `Calcola il periodo delle oscillazioni smorzate T_d e l’energia meccanica residua e dissipata al termine della finestra temporale (${fmt(params.duration, 1)} s).`
        : `Spiega perché il sistema non presenta oscillazioni periodiche e determina l’energia meccanica residua e dissipata a t = ${fmt(params.duration, 1)} s.`,
      promptLatex: hasDampedPeriod
        ? 'T_d = \\frac{2\\pi}{\\omega_0\\sqrt{1 - \\zeta^2}}, \\quad E_{\\text{diss}} = E_0 - E_{\\text{fin}}'
        : 'E_{\\text{diss}} = E_0 - E_{\\text{fin}}',
      solution: hasDampedPeriod
        ? `Poiché ζ < 1, il moto è oscillatorio con periodo T_d = ${fmt(metrics.dampedPeriod!)} s. Al termine della simulazione l’energia meccanica residua è ${fmt(metrics.finalEnergy)} J (${fmt(dissipatedEnergy)} J dissipati).`
        : `Poiché ζ ≥ 1, il sistema ritorna verso l’equilibrio senza oscillare (non esiste T_d reale). Al termine della simulazione l’energia residua è ${fmt(metrics.finalEnergy)} J (${fmt(dissipatedEnergy)} J dissipati).`,
      solutionLatex: hasDampedPeriod
        ? `T_d = ${fmt(metrics.dampedPeriod!)}\\,\\text{s}, \\quad E_{\\text{fin}} = ${fmt(metrics.finalEnergy)}\\,\\text{J}, \\quad E_{\\text{diss}} = ${fmt(dissipatedEnergy)}\\,\\text{J}`
        : `E_{\\text{fin}} = ${fmt(metrics.finalEnergy)}\\,\\text{J}, \\quad E_{\\text{diss}} = ${fmt(dissipatedEnergy)}\\,\\text{J}`,
      answer: hasDampedPeriod
        ? `T_d = ${fmt(metrics.dampedPeriod!)} s; E_fin = ${fmt(metrics.finalEnergy)} J; E_diss = ${fmt(dissipatedEnergy)} J`
        : `Nessuna oscillazione periodica; E_fin = ${fmt(metrics.finalEnergy)} J; E_diss = ${fmt(dissipatedEnergy)} J`,
    },
  ];

  return {
    simulationId: 'harmonic-oscillator',
    metadata: buildMetadata(
      'Scheda Esercizi — Oscillatore Armonico Smorzato',
      'Dinamica vibratoria, smorzamento viscoso e bilancio energetico',
      overrides,
    ),
    scenarioText,
    givenData,
    questions,
    footerText: DEFAULT_FOOTER_TEXT,
  };
}
