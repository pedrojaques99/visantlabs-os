/**
 * The app's ONE door to keyboard shortcuts.
 *
 * react-hotkeys-hook memoizes the callback with `useCallback(cb, deps ?? [])`: a call without a
 * deps array keeps the FIRST render's closure forever. That froze Ctrl+Z on the canvas (undo ran
 * against the history as it was when the page opened). Here the hook always gets a stable function
 * that calls the latest callback, so no call site has to remember deps.
 */
import { useLayoutEffect, useRef } from 'react';
import { useHotkeys as useHotkeysRaw } from 'react-hotkeys-hook';

type RawArgs = Parameters<typeof useHotkeysRaw>;
type Keys = RawArgs[0];
type Callback = RawArgs[1];
type Options = Exclude<RawArgs[2], ReadonlyArray<unknown> | unknown[] | undefined>;

export function useHotkeys(keys: Keys, callback: Callback, options?: Options) {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useHotkeysRaw(keys, (event, handler) => latest.current(event, handler), options, []);
}

export { isHotkeyPressed } from 'react-hotkeys-hook';
