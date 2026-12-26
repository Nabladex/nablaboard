import { useEffect, useState } from 'react';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
const DESKTOP_BREAKPOINT_PX = 1024;

export function getIsMobileViewport(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof window.matchMedia === 'function') {
    return !window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }
  return window.innerWidth < DESKTOP_BREAKPOINT_PX;
}

/**
 * Tracks whether the viewport is narrower than the desktop `lg` breakpoint (1024px)
 * using `matchMedia('(min-width: 1024px)')`, with a safe resize fallback for
 * environments where `matchMedia` is unavailable.
 */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(getIsMobileViewport);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
      setIsMobile(!mql.matches);

      const handleChange = (event: MediaQueryListEvent) => {
        setIsMobile(!event.matches);
      };

      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleChange);
        return () => mql.removeEventListener('change', handleChange);
      }

      mql.addListener(handleChange);
      return () => mql.removeListener(handleChange);
    }

    const handleResize = () => {
      setIsMobile(window.innerWidth < DESKTOP_BREAKPOINT_PX);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return isMobile;
}
