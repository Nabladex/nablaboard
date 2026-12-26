import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlaybackRate } from '../components/controls/PlaybackBar';

export interface UseSimulationPlaybackOptions {
  duration: number;
  resetKey: number;
}

export interface UseSimulationPlaybackResult {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: PlaybackRate;
  togglePlay: () => void;
  reset: () => void;
  seek: (time: number) => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
}

export function useSimulationPlayback({
  duration,
  resetKey,
}: UseSimulationPlaybackOptions): UseSimulationPlaybackResult {
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);

  const lastFrameRef = useRef<number | null>(null);
  const currentTimeRef = useRef(currentTime);

  // Immediately pause and reset time to zero when parent signals a parameter/preset change
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setIsPlaying(false);
    setCurrentTime(0);
  }

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  // Keep currentTime inside valid bounds when duration changes
  useEffect(() => {
    setCurrentTime((prev) => Math.min(prev, duration));
  }, [duration]);

  // Smooth animation loop synced via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || duration <= 0) {
      lastFrameRef.current = null;
      return;
    }

    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }

    let rafId = 0;

    const tick = (timestamp: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = timestamp;
      }
      const deltaSeconds = (timestamp - lastFrameRef.current) / 1000;
      lastFrameRef.current = timestamp;

      setCurrentTime((prev) => {
        const next = prev + deltaSeconds * playbackRate;
        if (next >= duration) {
          setIsPlaying(false);
          return duration;
        }
        return next;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [isPlaying, duration, playbackRate]);

  const togglePlay = useCallback(() => {
    if (duration <= 0) {
      return;
    }
    setIsPlaying((prev) => {
      if (!prev && currentTimeRef.current >= duration - 1e-4) {
        setCurrentTime(0);
      }
      return !prev;
    });
  }, [duration]);

  const reset = useCallback(() => {
    currentTimeRef.current = 0;
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const seek = useCallback(
    (time: number) => {
      const clamped = Math.min(Math.max(0, time), duration);
      currentTimeRef.current = clamped;
      setIsPlaying(false);
      setCurrentTime(clamped);
    },
    [duration],
  );

  return {
    currentTime,
    isPlaying,
    playbackRate,
    togglePlay,
    reset,
    seek,
    setPlaybackRate,
  };
}
