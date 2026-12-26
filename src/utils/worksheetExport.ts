/**
 * Pure TypeScript worksheet generator and LaTeX exporter for NablaBoard.
 *
 * RULE: Zero React imports. Reuses calculation functions from `src/engine/` only.
 */

import {
  computeIdealProjectileMetrics,
  degToRad,
  evaluateCalculusFunction,
  simulateCalculus,
  simulateOscillator,
  simulateProjectile,
  type CalculusParams,
  type CalculusSimulationResult,
  type DampingRegime,
  type FunctionEvaluation,
  type OscillatorParams,
  type OscillatorSimulationResult,
  type ProjectileMetrics,
  type ProjectileParams,
  type ProjectileSimulationResult,
  type RiemannMethod,
} from '../engine';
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

const DEFAULT_FOOTER_TEXT = `Generato con ${BRAND.name} — ${BRAND.signature}`;

const REGIME_LABELS: Record<DampingRegime, string> = {
  undamped: 'Non smorzato',
  underdamped: 'Sottocritico',
  'critically-damped': 'Critico',
  overdamped: 'Sovracritico',
};

const RIEMANN_METHOD_LABELS: Record<RiemannMethod, string> = {
  left: 'sinistra',
  right: 'destra',
  midpoint: 'punto medio',
  trapezoid: 'trapezi',
};

function fmt(value: number, decimals = 2): string {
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

function buildMetadata(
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

export interface ProjectileWorksheetPrecomputed {
  simulation?: ProjectileSimulationResult;
  idealMetrics?: ProjectileMetrics | null;
}

export interface OscillatorWorksheetPrecomputed {
  simulation?: OscillatorSimulationResult;
}

export interface CalculusWorksheetPrecomputed {
  simulation?: CalculusSimulationResult;
  pointEval?: FunctionEvaluation;
}

/**
 * Builds a structured worksheet for the Projectile Motion simulation.
 */
export function buildProjectileWorksheet(
  params: ProjectileParams,
  overrides?: Partial<WorksheetMetadata>,
  precomputed?: ProjectileWorksheetPrecomputed,
): WorksheetDocument {
  const simulation = precomputed?.simulation ?? simulateProjectile(params);
  const { metrics } = simulation;
  const hasDrag = params.dragCoeff > 0;
  const ideal = hasDrag
    ? (precomputed?.idealMetrics ?? computeIdealProjectileMetrics({ ...params, dragCoeff: 0 }))
    : null;

  const angleRad = degToRad(params.angleDeg);
  const vx0 = params.v0 * Math.cos(angleRad);
  const vy0 = params.v0 * Math.sin(angleRad);

  const givenData: WorksheetGivenItem[] = [
    { label: 'Velocità iniziale', symbolLatex: 'v_0', value: `${fmt(params.v0)} m/s` },
    { label: 'Angolo di lancio', symbolLatex: '\\theta', value: `${fmt(params.angleDeg, 1)}°` },
    { label: 'Altezza iniziale', symbolLatex: 'y_0', value: `${fmt(params.y0)} m` },
    { label: 'Accelerazione di gravità', symbolLatex: 'g', value: `${fmt(params.gravity)} m/s²` },
  ];

  if (hasDrag) {
    givenData.push({
      label: 'Attrito quadratico (c/m)',
      symbolLatex: 'k',
      value: `${fmt(params.dragCoeff, 3)} m⁻¹`,
    });
  }

  const scenarioText = hasDrag
    ? `Un proiettile viene lanciato da una quota iniziale di ${fmt(params.y0)} m con velocità iniziale di ${fmt(params.v0)} m/s e inclinazione di ${fmt(params.angleDeg, 1)}° rispetto all’orizzontale, in presenza di resistenza aerodinamica quadratica (k = ${fmt(params.dragCoeff, 3)} m⁻¹).`
    : `Un proiettile viene lanciato da una quota iniziale di ${fmt(params.y0)} m con velocità iniziale di ${fmt(params.v0)} m/s e inclinazione di ${fmt(params.angleDeg, 1)}° rispetto all’orizzontale, in assenza di attrito dell’aria.`;

  const questions: WorksheetQuestion[] = [
    {
      number: 1,
      prompt:
        'Determina le componenti orizzontale e verticale della velocità iniziale.',
      promptLatex: 'v_{0x} = v_0 \\cos(\\theta), \\quad v_{0y} = v_0 \\sin(\\theta)',
      solution:
        'Scomponendo il vettore velocità iniziale lungo gli assi cartesiani si ottengono le componenti vx0 e vy0.',
      solutionLatex: `v_{0x} = ${fmt(params.v0)} \\cdot \\cos(${fmt(params.angleDeg, 1)}^\\circ) = ${fmt(vx0)}\\,\\text{m/s}, \\quad v_{0y} = ${fmt(params.v0)} \\cdot \\sin(${fmt(params.angleDeg, 1)}^\\circ) = ${fmt(vy0)}\\,\\text{m/s}`,
      answer: `v₀ₓ = ${fmt(vx0)} m/s; v₀ᵧ = ${fmt(vy0)} m/s`,
    },
    {
      number: 2,
      prompt: hasDrag
        ? 'Calcola il tempo di salita fino al punto di quota massima e l’altezza massima raggiunta (confrontando con il caso ideale privo di attrito).'
        : 'Calcola il tempo di salita fino al punto di quota massima e l’altezza massima raggiunta rispetto al suolo.',
      promptLatex: hasDrag
        ? 't_s, \\; H_{\\max} \\quad \\text{(vs. caso ideale } k = 0\\text{)}'
        : 't_s = \\frac{v_{0y}}{g}, \\quad H_{\\max} = y_0 + \\frac{v_{0y}^2}{2g}',
      solution:
        hasDrag && ideal
          ? `Con integrazione numerica RK4 in presenza di attrito si ottiene t_s = ${fmt(metrics.timeToPeak)} s e H_max = ${fmt(metrics.maxHeight)} m. Nel caso ideale (k = 0) si avrebbe t_s = ${fmt(ideal.timeToPeak)} s e H_max = ${fmt(ideal.maxHeight)} m.`
          : 'Nel punto di massima altezza la componente verticale della velocità si annulla (vy = 0). Sostituendo nella legge oraria si ricava H_max.',
      solutionLatex:
        hasDrag && ideal
          ? `t_s = ${fmt(metrics.timeToPeak)}\\,\\text{s}\\;(\\text{id. } ${fmt(ideal.timeToPeak)}\\,\\text{s}), \\quad H_{\\max} = ${fmt(metrics.maxHeight)}\\,\\text{m}\\;(\\text{id. } ${fmt(ideal.maxHeight)}\\,\\text{m})`
          : `t_s = ${fmt(metrics.timeToPeak)}\\,\\text{s}, \\quad H_{\\max} = ${fmt(metrics.maxHeight)}\\,\\text{m}`,
      answer:
        hasDrag && ideal
          ? `tₛ = ${fmt(metrics.timeToPeak)} s; Hₘₐₓ = ${fmt(metrics.maxHeight)} m (ideale: ${fmt(ideal.maxHeight)} m)`
          : `tₛ = ${fmt(metrics.timeToPeak)} s; Hₘₐₓ = ${fmt(metrics.maxHeight)} m`,
    },
    {
      number: 3,
      prompt: hasDrag
        ? 'Determina il tempo totale di volo e la gittata orizzontale al momento dell’impatto con il suolo (y = 0), confrontando con la traiettoria ideale.'
        : 'Determina il tempo totale di volo e la gittata orizzontale al momento dell’impatto con il suolo (y = 0).',
      promptLatex: hasDrag
        ? 'T, \\; R = x(T)'
        : 'y(T) = 0, \\quad R = v_{0x} \\cdot T',
      solution:
        hasDrag && ideal
          ? `Con attrito quadratico la traiettoria è asimmetrica: T = ${fmt(metrics.flightTime)} s e R = ${fmt(metrics.range)} m, ridotta di ${fmt(ideal.range - metrics.range)} m rispetto al caso ideale (${fmt(ideal.range)} m).`
          : 'Risolvendo l’equazione y(t) = 0 per il tempo positivo T si ricava il tempo di volo e quindi la gittata R = v₀ₓ·T.',
      solutionLatex:
        hasDrag && ideal
          ? `T = ${fmt(metrics.flightTime)}\\,\\text{s}\\;(\\text{id. } ${fmt(ideal.flightTime)}\\,\\text{s}), \\quad R = ${fmt(metrics.range)}\\,\\text{m}\\;(\\text{id. } ${fmt(ideal.range)}\\,\\text{m})`
          : `T = ${fmt(metrics.flightTime)}\\,\\text{s}, \\quad R = ${fmt(metrics.range)}\\,\\text{m}`,
      answer:
        hasDrag && ideal
          ? `T = ${fmt(metrics.flightTime)} s; R = ${fmt(metrics.range)} m (ideale: ${fmt(ideal.range)} m)`
          : `T = ${fmt(metrics.flightTime)} s; R = ${fmt(metrics.range)} m`,
    },
    {
      number: 4,
      prompt:
        'Calcola il modulo della velocità di impatto e l’angolo rispetto all’orizzontale con cui il proiettile colpisce il suolo.',
      promptLatex: 'v_f = \\sqrt{v_{fx}^2 + v_{fy}^2}, \\quad \\theta_f = \\arctan\\left(\\frac{v_{fy}}{v_{fx}}\\right)',
      solution:
        hasDrag && ideal
          ? `L’attrito riduce l’energia cinetica: v_f = ${fmt(metrics.impactSpeed)} m/s con angolo ${fmt(metrics.impactAngleDeg, 1)}° (nel caso ideale: ${fmt(ideal.impactSpeed)} m/s a ${fmt(ideal.impactAngleDeg, 1)}°).`
          : 'Valutando le componenti della velocità all’istante T si calcolano il modulo v_f e la direzione dell’impatto.',
      solutionLatex:
        hasDrag && ideal
          ? `v_f = ${fmt(metrics.impactSpeed)}\\,\\text{m/s}\\;(\\text{id. } ${fmt(ideal.impactSpeed)}\\,\\text{m/s}), \\quad \\theta_f = ${fmt(metrics.impactAngleDeg, 1)}^\\circ`
          : `v_f = ${fmt(metrics.impactSpeed)}\\,\\text{m/s}, \\quad \\theta_f = ${fmt(metrics.impactAngleDeg, 1)}^\\circ`,
      answer: `v_f = ${fmt(metrics.impactSpeed)} m/s; θ_f = ${fmt(metrics.impactAngleDeg, 1)}°`,
    },
  ];

  return {
    simulationId: 'projectile',
    metadata: buildMetadata(
      'Scheda Esercizi — Moto Parabolico',
      hasDrag
        ? 'Cinematica bidimensionale con attrito aerodinamico quadratico'
        : 'Cinematica bidimensionale nel vuoto',
      overrides,
    ),
    scenarioText,
    givenData,
    questions,
    footerText: DEFAULT_FOOTER_TEXT,
  };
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
