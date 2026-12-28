import type { ProjectileMetrics, ProjectileSample } from '../../engine/projectile';
import type { ThemeMode } from '../../store/useAppStore';
import { ProjectileCanvas } from '../../components/canvas/ProjectileCanvas';
import { PlaybackBar } from '../../components/controls/PlaybackBar';
import { useSimulationPlayback } from '../../hooks/useSimulationPlayback';

export interface ProjectilePlaybackStageProps {
  samples: readonly ProjectileSample[];
  idealSamples: readonly ProjectileSample[];
  metrics: ProjectileMetrics;
  duration: number;
  y0: number;
  dragCoeff: number;
  theme: ThemeMode;
  showVelocityVectors: boolean;
  showPeakMarker: boolean;
  showIdealTrajectory: boolean;
  resetVersion: number;
}

export function ProjectilePlaybackStage({
  samples,
  idealSamples,
  metrics,
  duration,
  y0,
  dragCoeff,
  theme,
  showVelocityVectors,
  showPeakMarker,
  showIdealTrajectory,
  resetVersion,
}: ProjectilePlaybackStageProps) {
  const { currentTime, isPlaying, playbackRate, togglePlay, reset, seek, setPlaybackRate } =
    useSimulationPlayback({
      duration,
      resetKey: resetVersion,
    });

  return (
    <>
      {/* Interactive Canvas */}
      <ProjectileCanvas
        samples={samples}
        idealSamples={idealSamples}
        metrics={metrics}
        currentTime={currentTime}
        y0={y0}
        dragCoeff={dragCoeff}
        theme={theme}
        showVelocityVectors={showVelocityVectors}
        showPeakMarker={showPeakMarker}
        showIdealTrajectory={showIdealTrajectory}
        isPlaying={isPlaying}
      />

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
