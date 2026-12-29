import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaybackBar, type PlaybackRate } from './PlaybackBar';

afterEach(() => {
  cleanup();
});

function ControlledPlaybackBar({ initialRate = 1 }: { initialRate?: PlaybackRate }) {
  const [rate, setRate] = useState<PlaybackRate>(initialRate);
  return (
    <PlaybackBar
      currentTime={0}
      duration={10}
      isPlaying={false}
      playbackRate={rate}
      onTogglePlay={vi.fn()}
      onReset={vi.fn()}
      onSeek={vi.fn()}
      onPlaybackRateChange={setRate}
    />
  );
}

describe('PlaybackBar speed radiogroup keyboard navigation', () => {
  it('sets roving tabIndex [-1, 0, -1] when 1x is selected', () => {
    render(<ControlledPlaybackBar initialRate={1} />);

    const radios = screen.getAllByRole('radio');
    expect(radios.map((el) => el.textContent)).toEqual(['0.5x', '1x', '2x']);
    expect(radios.map((el) => el.tabIndex)).toEqual([-1, 0, -1]);
    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
  });

  it('moves focus and selection with ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, and End', () => {
    render(<ControlledPlaybackBar initialRate={1} />);

    const [half, normal, double] = screen.getAllByRole('radio');
    normal.focus();

    // ArrowRight: 1x -> 2x
    fireEvent.keyDown(normal, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(double);
    expect(double).toHaveAttribute('aria-checked', 'true');
    expect([half.tabIndex, normal.tabIndex, double.tabIndex]).toEqual([-1, -1, 0]);

    // ArrowDown wraps: 2x -> 0.5x
    fireEvent.keyDown(double, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(half);
    expect(half).toHaveAttribute('aria-checked', 'true');
    expect([half.tabIndex, normal.tabIndex, double.tabIndex]).toEqual([0, -1, -1]);

    // ArrowLeft wraps: 0.5x -> 2x
    fireEvent.keyDown(half, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(double);
    expect(double).toHaveAttribute('aria-checked', 'true');

    // ArrowUp: 2x -> 1x
    fireEvent.keyDown(double, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(normal);
    expect(normal).toHaveAttribute('aria-checked', 'true');

    // Home -> 0.5x
    fireEvent.keyDown(normal, { key: 'Home' });
    expect(document.activeElement).toBe(half);
    expect(half).toHaveAttribute('aria-checked', 'true');

    // End -> 2x
    fireEvent.keyDown(half, { key: 'End' });
    expect(document.activeElement).toBe(double);
    expect(double).toHaveAttribute('aria-checked', 'true');
  });
});

describe('PlaybackBar accessible button labels (WCAG 2.2 SC 2.5.3)', () => {
  it('prefixes Play/Pause aria-label with exact visible button text', () => {
    const { rerender } = render(
      <PlaybackBar
        currentTime={0}
        duration={10}
        isPlaying={false}
        playbackRate={1}
        onTogglePlay={vi.fn()}
        onReset={vi.fn()}
        onSeek={vi.fn()}
        onPlaybackRateChange={vi.fn()}
      />,
    );

    const playButton = screen.getByRole('button', { name: 'Play, avvia simulazione' });
    expect(playButton.textContent?.trim()).toBe('Play');
    expect(playButton.getAttribute('aria-label')?.startsWith('Play')).toBe(true);

    rerender(
      <PlaybackBar
        currentTime={1}
        duration={10}
        isPlaying={true}
        playbackRate={1}
        onTogglePlay={vi.fn()}
        onReset={vi.fn()}
        onSeek={vi.fn()}
        onPlaybackRateChange={vi.fn()}
      />,
    );

    const pauseButton = screen.getByRole('button', { name: 'Pausa, metti in pausa' });
    expect(pauseButton.textContent?.trim()).toBe('Pausa');
    expect(pauseButton.getAttribute('aria-label')?.startsWith('Pausa')).toBe(true);
  });
});
