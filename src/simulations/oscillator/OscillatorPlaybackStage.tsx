import { useMemo } from 'react';
import type { OscillatorMetrics, OscillatorSample } from '../../engine/oscillator';
import type { ThemeMode } from '../../store/useAppStore';
import { EnergyBarPanel } from '../../components/canvas/EnergyBarPanel';
import {
  OscillatorCanvas,
  type OscillatorViewMode,
} from '../../components/canvas/OscillatorCanvas';
import { interpolateOscillatorSample } from '../../components/canvas/interpolateOscillatorSample';
import { PlaybackBar } from '../../components/controls/PlaybackBar';
import { useSimulationPlayback } from '../../hooks/useSimulationPlayback';

export interface OscillatorPlaybackStageProps {
  samples: readonly OscillatorSample[];
  metrics: OscillatorMetrics;
  duration: number;
  mass: number;
  stiffness: number;
  damping: number;
  x0: number;
  v0: number;
  viewMode: OscillatorViewMode;
  panelId?: string;
  panelLabelledBy?: string;
  theme: ThemeMode;
  showVelocityVector: boolean;
  showEnvelope: boolean;
  resetVersion: number;
}

export function OscillatorPlaybackStage({
  samples,
  metrics,
  duration,
  mass,
  stiffness,
  damping,
  x0,
  v0,
  viewMode,
  panelId,
  panelLabelledBy,
  theme,
  showVelocityVector,
  showEnvelope,
  resetVersion,
}: OscillatorPlaybackStageProps) {
  const { currentTime, isPlaying, playbackRate, togglePlay, reset, seek, setPlaybackRate } =
    useSimulationPlayback({
      duration,
      resetKey: resetVersion,
    });

  const currentSample = useMemo(
    () => interpolateOscillatorSample(samples, currentTime),
    [samples, currentTime],
  );

  return (
    <>
      {/* Interactive Canvas */}
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={panelLabelledBy}
        tabIndex={0}
        className="flex min-h-[380px] w-full flex-1 flex-col rounded-2xl"
      >
        <OscillatorCanvas
          samples={samples}
          metrics={metrics}
          currentTime={currentTime}
          currentSample={currentSample}
          duration={duration}
          mass={mass}
          stiffness={stiffness}
          damping={damping}
          x0={x0}
          v0={v0}
          viewMode={viewMode}
          theme={theme}
          showVelocityVector={showVelocityVector}
          showEnvelope={showEnvelope}
          isPlaying={isPlaying}
        />
      </div>

      {/* Energy Balance Panel */}
      <EnergyBarPanel currentSample={currentSample} initialEnergy={metrics.initialEnergy} />

      {/* Playback Controls */}
      <PlaybackBar
        currentTime={currentTime}
        duration={duration}
        isPlaying={isPlaying}
        playbackRate={playbackRate}
        onTogglePlay={togglePlay}
        onReset={reset}
        onSeek={seek}
        onPlaybackRateChange={setPlaybackRate}
      />
    </>
  );
}
