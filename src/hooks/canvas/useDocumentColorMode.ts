import { useEffect, useState } from 'react';

type ColorMode = 'light' | 'dark';

const read = (): ColorMode =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light';

/**
 * The app theme as the `<html class="dark">` says it. `useTheme` keeps its own
 * per-instance state, so a second instance can disagree; the class is the truth.
 */
export function useDocumentColorMode(): ColorMode {
  const [mode, setMode] = useState<ColorMode>(read);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setMode(read()));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    setMode(read());
    return () => observer.disconnect();
  }, []);
  return mode;
}
