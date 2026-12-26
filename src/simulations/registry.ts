export type SimulationId = 'projectile-motion' | 'harmonic-oscillator' | 'calculus';

export type SimulationStatus = 'active' | 'coming-soon';

export interface SimulationMeta {
  id: SimulationId;
  title: string;
  shortDescription: string;
  category: 'Cinematica' | 'Oscillazioni' | 'Analisi';
  status: SimulationStatus;
  badge?: string;
  formulaLatex: string;
  formulaLabel: string;
}

export const SIMULATIONS: readonly SimulationMeta[] = [
  {
    id: 'projectile-motion',
    title: 'Moto Parabolico',
    shortDescription: 'Traiettoria di un corpo lanciato con velocità iniziale in campo gravitazionale uniforme.',
    category: 'Cinematica',
    status: 'active',
    formulaLabel: 'Equazione della traiettoria',
    formulaLatex: 'y(x) = x \\tan(\\theta) - \\frac{g x^2}{2 v_0^2 \\cos^2(\\theta)}',
  },
  {
    id: 'harmonic-oscillator',
    title: 'Oscillatore Armonico',
    shortDescription: 'Moto periodico massa-molla con smorzamento e forza forzante.',
    category: 'Oscillazioni',
    status: 'coming-soon',
    badge: 'In arrivo',
    formulaLabel: 'Legge oraria ideale',
    formulaLatex: 'x(t) = A \\cos(\\omega t + \\varphi)',
  },
  {
    id: 'calculus',
    title: 'Derivate e Integrali',
    shortDescription: 'Visualizzazione geometrica di retta tangente e area sottesa.',
    category: 'Analisi',
    status: 'coming-soon',
    badge: 'In arrivo',
    formulaLabel: 'Teorema fondamentale del calcolo',
    formulaLatex: '\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)',
  },
] as const;

export function getSimulationById(id: SimulationId): SimulationMeta {
  const found = SIMULATIONS.find((sim) => sim.id === id);
  return found ?? SIMULATIONS[0];
}
