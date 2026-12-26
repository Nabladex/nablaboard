import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRovingGroup, type RovingOrientation } from './useRovingGroup';

afterEach(() => {
  cleanup();
});

const ITEMS = ['a', 'b', 'c'] as const;

function RovingHarness({
  initial = 'b',
  orientation = 'horizontal',
  loop = true,
  onSelectSpy,
}: {
  initial?: string;
  orientation?: RovingOrientation;
  loop?: boolean;
  onSelectSpy?: (value: string) => void;
}) {
  const [active, setActive] = useState(initial);
  const { getItemProps } = useRovingGroup({
    items: ITEMS,
    activeValue: active,
    onSelect: (next) => {
      setActive(next);
      onSelectSpy?.(next);
    },
    orientation,
    loop,
  });

  return (
    <div role="radiogroup">
      {ITEMS.map((item, index) => (
        <button
          key={item}
          type="button"
          role="radio"
          aria-checked={active === item}
          {...getItemProps(item, index)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

describe('useRovingGroup', () => {
  it('assigns tabIndex 0 only to the active item and -1 to inactive items', () => {
    render(<RovingHarness initial="b" />);

    const radios = screen.getAllByRole('radio');
    expect(radios.map((el) => el.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('falls back to tabIndex 0 on the first item when activeValue is not in items', () => {
    render(<RovingHarness initial="missing" />);

    const radios = screen.getAllByRole('radio');
    expect(radios.map((el) => el.tabIndex)).toEqual([0, -1, -1]);
  });

  it('navigates with ArrowRight, ArrowLeft, Home, and End with wrapping', () => {
    render(<RovingHarness initial="b" orientation="horizontal" loop />);

    const [a, b, c] = screen.getAllByRole('radio');
    b.focus();

    fireEvent.keyDown(b, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(c);
    expect(c).toHaveAttribute('aria-checked', 'true');
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([-1, -1, 0]);

    // Wraps from last to first
    fireEvent.keyDown(c, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(a);
    expect(a).toHaveAttribute('aria-checked', 'true');
    expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([0, -1, -1]);

    // Wraps from first to last
    fireEvent.keyDown(a, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(c);
    expect(c).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(c, { key: 'Home' });
    expect(document.activeElement).toBe(a);
    expect(a).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(a, { key: 'End' });
    expect(document.activeElement).toBe(c);
    expect(c).toHaveAttribute('aria-checked', 'true');
  });

  it('supports vertical arrow keys when orientation is both or vertical and ignores them when horizontal', () => {
    const onSelectHorizontal = vi.fn();
    const { unmount } = render(
      <RovingHarness initial="b" orientation="horizontal" onSelectSpy={onSelectHorizontal} />,
    );

    const bHorizontal = screen.getByRole('radio', { name: 'b' });
    bHorizontal.focus();
    fireEvent.keyDown(bHorizontal, { key: 'ArrowDown' });
    expect(onSelectHorizontal).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(bHorizontal);
    unmount();

    render(<RovingHarness initial="b" orientation="both" />);
    const [a, b, c] = screen.getAllByRole('radio');
    b.focus();

    fireEvent.keyDown(b, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(c);
    expect(c).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(c, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(b);
    expect(b).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(b, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(a);
    expect(a).toHaveAttribute('aria-checked', 'true');
  });

  it('does not wrap when loop is false and ignores modified key presses', () => {
    const onSelectSpy = vi.fn();
    render(<RovingHarness initial="c" orientation="horizontal" loop={false} onSelectSpy={onSelectSpy} />);

    const c = screen.getByRole('radio', { name: 'c' });
    c.focus();

    fireEvent.keyDown(c, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(c);
    expect(onSelectSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(c, { key: 'ArrowLeft', altKey: true });
    expect(document.activeElement).toBe(c);
    expect(onSelectSpy).not.toHaveBeenCalled();
  });
});
