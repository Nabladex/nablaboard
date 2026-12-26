/**
 * Projectile Motion worksheet builder.
 *
 * RULE: Zero React imports. Imports only from `src/engine/projectile` and `./worksheetCore`.
 */

import {
  computeIdealProjectileMetrics,
  simulateProjectile,
  type ProjectileMetrics,
  type ProjectileParams,
  type ProjectileSimulationResult,
} from '../engine/projectile';
import {
  DEFAULT_FOOTER_TEXT,
  buildMetadata,
  fmt,
  type WorksheetDocument,
  type WorksheetGivenItem,
  type WorksheetMetadata,
  type WorksheetQuestion,
} from './worksheetCore';

export interface ProjectileWorksheetPrecomputed {
  simulation?: ProjectileSimulationResult;
  idealMetrics?: ProjectileMetrics | null;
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

  const angleRad = (params.angleDeg * Math.PI) / 180;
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
