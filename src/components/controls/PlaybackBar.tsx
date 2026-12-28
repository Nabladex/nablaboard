import { Pause, Play, RotateCcw } from 'lucide-react';
import type { ChangeEvent } from 'react';
import { useRovingGroup } from '../../hooks/useRovingGroup';

export const PLAYBACK_RATES = [0.5, 1, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export interface PlaybackBarProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: PlaybackRate;
  onTogglePlay: () => void;
  onReset: () => void;
  onSeek: (time: number) => void;
  onPlaybackRateChange: (rate: PlaybackRate) => void;
  className?: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function PlaybackBar({
  currentTime,
  duration,
  isPlaying,
  playbackRate,
  onTogglePlay,
  onReset,
  onSeek,
  onPlaybackRateChange,
  className = '',
}: PlaybackBarProps) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeTime = clamp(Number.isFinite(currentTime) ? currentTime : 0, 0, safeDuration);
  const progressPercent = safeDuration > 0 ? (safeTime / safeDuration) * 100 : 0;

  const { getItemProps: getRateItemProps } = useRovingGroup({
    items: PLAYBACK_RATES,
    activeValue: playbackRate,
    onSelect: onPlaybackRateChange,
    orientation: 'both',
    loop: true,
  });

  const handleScrub = (event: ChangeEvent<HTMLInputElement>) => {
    const parsed = Number(event.target.value);
    if (Number.isFinite(parsed)) {
      onSeek(clamp(parsed, 0, safeDuration));
    }
  };

  return (
    <div
      className={`nb-theme-transition flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 sm:flex-nowrap sm:px-4 ${className}`}
      style={{
        backgroundColor: 'var(--nb-surface)',
        borderColor: 'var(--nb-border)',
        boxShadow: 'var(--nb-shadow)',
      }}
      role="group"
      aria-label="Controlli di riproduzione"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onTogglePlay}
          className="nb-theme-transition inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold hover:opacity-90"
          style={{
            backgroundColor: 'var(--nb-accent)',
            color: 'var(--nb-surface)',
          }}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Pausa <span className="sr-only">simulazione</span>
              </span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Play <span className="sr-only">simulazione</span>
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onReset}
          aria-label="Riavvia simulazione"
          title="Reset"
          className="nb-theme-transition inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border hover:opacity-85"
          style={{
            backgroundColor: 'var(--nb-surface-muted)',
            borderColor: 'var(--nb-control-border)',
            color: 'var(--nb-text)',
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="order-last flex w-full items-center gap-2.5 sm:order-none sm:w-auto sm:min-w-44 sm:flex-1">
        <input
          type="range"
          min={0}
          max={safeDuration > 0 ? safeDuration : 1}
          step={safeDuration > 0 ? Math.max(safeDuration / 400, 0.001) : 0.01}
          value={safeDuration > 0 ? safeTime : 0}
          disabled={safeDuration <= 0}
          onChange={handleScrub}
          aria-label="Tempo simulazione"
          aria-valuetext={`${safeTime.toFixed(2)} secondi su ${safeDuration.toFixed(2)}`}
          className="nb-slider min-w-0 flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          style={{
            accentColor: 'var(--nb-accent)',
            background: `linear-gradient(to right, var(--nb-accent) 0%, var(--nb-accent) ${progressPercent}%, var(--nb-track-bg) ${progressPercent}%, var(--nb-track-bg) 100%)`,
          }}
        />
        <span
          className="shrink-0 whitespace-nowrap text-right font-mono text-[11px]"
          style={{ color: 'var(--nb-text-muted)' }}
          data-testid="playback-time"
        >
          <strong style={{ color: 'var(--nb-text)' }}>{safeTime.toFixed(2)}s</strong> /{' '}
          {safeDuration.toFixed(2)}s
        </span>
      </div>

      <div
        className="flex items-center gap-0.5 rounded-lg border p-0.5"
        style={{
          backgroundColor: 'var(--nb-surface-muted)',
          borderColor: 'var(--nb-control-border)',
        }}
        role="radiogroup"
        aria-label="Velocità di riproduzione"
      >
        {PLAYBACK_RATES.map((rate, index) => {
          const active = rate === playbackRate;
          const rovingProps = getRateItemProps(rate, index);
          return (
            <button
              key={rate}
              type="button"
              role="radio"
              aria-checked={active}
              {...rovingProps}
              onClick={() => onPlaybackRateChange(rate)}
              className="nb-theme-transition cursor-pointer rounded-md px-2 py-1 font-mono text-[11px] font-medium"
              style={
                active
                  ? {
                      backgroundColor: 'var(--nb-surface)',
                      color: 'var(--nb-accent)',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--nb-text-muted)',
                    }
              }
            >
              {rate}x
            </button>
          );
        })}
      </div>
    </div>
  );
}
