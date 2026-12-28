import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TrendingUp } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VisualToggle } from './VisualToggle';

afterEach(() => {
  cleanup();
});

function getSwitchTrack(toggle: HTMLElement): HTMLElement {
  const track = toggle.querySelector('span[aria-hidden="true"]');
  if (!(track instanceof HTMLElement)) {
    throw new Error('Expected sliding switch track element');
  }
  return track;
}

describe('VisualToggle', () => {
  it('renders an unchecked native switch button with flex-start thumb alignment and high-contrast track tokens', () => {
    const onChange = vi.fn();
    render(
      <VisualToggle
        checked={false}
        onChange={onChange}
        label="Mostra tangente"
        icon={TrendingUp}
      />,
    );

    const toggle = screen.getByRole('switch', { name: 'Mostra tangente' });
    expect(toggle).toHaveAttribute('type', 'button');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).toHaveClass('w-full', 'rounded-lg');
    expect(toggle.style.borderColor).toBe('var(--nb-control-border)');

    const track = getSwitchTrack(toggle);
    expect(track.style.justifyContent).toBe('flex-start');
    expect(track.style.backgroundColor).toBe('var(--nb-track-bg)');
    expect(track.style.border).toBe('1px solid transparent');

    const thumb = track.firstElementChild as HTMLElement;
    expect(thumb).not.toBeNull();
    expect(thumb.style.backgroundColor).toBe('var(--nb-surface)');
    expect(thumb.style.border).toBe('1px solid transparent');

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('renders a checked switch with flex-end thumb alignment and toggles back to false on click', () => {
    const onChange = vi.fn();
    render(
      <VisualToggle
        checked={true}
        onChange={onChange}
        label="Mostra tangente"
        icon={TrendingUp}
      />,
    );

    const toggle = screen.getByRole('switch', { name: 'Mostra tangente' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    const track = getSwitchTrack(toggle);
    expect(track.style.justifyContent).toBe('flex-end');
    expect(track.style.backgroundColor).toBe('var(--nb-accent)');

    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('supports both row and pill variants with sliding thumb alignment', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <VisualToggle
        checked={false}
        onChange={onChange}
        label="Mostra area Riemann"
        icon={TrendingUp}
        variant="pill"
      />,
    );

    const pillToggle = screen.getByRole('switch', { name: 'Mostra area Riemann' });
    expect(pillToggle).toHaveClass('inline-flex', 'rounded-full');
    expect(pillToggle).not.toHaveClass('w-full');
    expect(pillToggle.style.backgroundColor).toBe('var(--nb-surface)');
    expect(getSwitchTrack(pillToggle).style.justifyContent).toBe('flex-start');

    rerender(
      <VisualToggle
        checked={true}
        onChange={onChange}
        label="Mostra area Riemann"
        icon={TrendingUp}
        variant="pill"
      />,
    );

    expect(pillToggle).toHaveAttribute('aria-checked', 'true');
    expect(pillToggle.style.backgroundColor).toBe('var(--nb-accent-soft)');
    expect(getSwitchTrack(pillToggle).style.justifyContent).toBe('flex-end');

    rerender(
      <VisualToggle
        checked={false}
        onChange={onChange}
        label="Mostra area Riemann"
        icon={TrendingUp}
        variant="row"
      />,
    );

    expect(pillToggle).toHaveClass('flex', 'w-full', 'rounded-lg');
    expect(pillToggle.style.backgroundColor).toBe('var(--nb-surface-muted)');
    expect(getSwitchTrack(pillToggle).style.justifyContent).toBe('flex-start');
  });
});
