import { useCallback, useRef, type KeyboardEvent } from 'react';

export type RovingOrientation = 'horizontal' | 'vertical' | 'both';

export interface UseRovingGroupOptions<T> {
  items: readonly T[];
  activeValue: T;
  onSelect: (value: T) => void;
  orientation?: RovingOrientation;
  loop?: boolean;
}

export interface RovingItemProps {
  ref: (element: HTMLElement | null) => void;
  tabIndex: number;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Provides roving tabindex and arrow/Home/End keyboard navigation for ARIA
 * composite widgets such as `radiogroup` and `tablist`.
 */
export function useRovingGroup<T>({
  items,
  activeValue,
  onSelect,
  orientation = 'horizontal',
  loop = true,
}: UseRovingGroupOptions<T>) {
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  itemRefs.current.length = items.length;

  const activeIndex = items.indexOf(activeValue);
  const focusableIndex = activeIndex >= 0 ? activeIndex : 0;

  const handleKeyDown = useCallback(
    (index: number, event: KeyboardEvent<HTMLElement>) => {
      if (items.length === 0 || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const allowHorizontal = orientation === 'horizontal' || orientation === 'both';
      const allowVertical = orientation === 'vertical' || orientation === 'both';

      let nextIndex: number | null = null;

      if (
        (allowHorizontal && event.key === 'ArrowRight') ||
        (allowVertical && event.key === 'ArrowDown')
      ) {
        nextIndex = loop ? (index + 1) % items.length : Math.min(items.length - 1, index + 1);
      } else if (
        (allowHorizontal && event.key === 'ArrowLeft') ||
        (allowVertical && event.key === 'ArrowUp')
      ) {
        nextIndex = loop
          ? (index - 1 + items.length) % items.length
          : Math.max(0, index - 1);
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = items.length - 1;
      }

      if (nextIndex === null) {
        return;
      }

      event.preventDefault();

      const nextValue = items[nextIndex];
      if (nextValue !== activeValue) {
        onSelect(nextValue);
      }

      const target = itemRefs.current[nextIndex];
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    },
    [items, activeValue, onSelect, orientation, loop],
  );

  const getItemProps = useCallback(
    (_value: T, index: number): RovingItemProps => ({
      ref: (element: HTMLElement | null) => {
        itemRefs.current[index] = element;
      },
      tabIndex: index === focusableIndex ? 0 : -1,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => handleKeyDown(index, event),
    }),
    [focusableIndex, handleKeyDown],
  );

  return { getItemProps };
}
