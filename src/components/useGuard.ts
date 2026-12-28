import { useEffect, useRef } from 'react';

const GUARD = 400;

/** False just after mounting: a double tap must not also press what takes the place of the first button. */
export function useGuard() {
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
  }, []);
  return () => performance.now() - since.current > GUARD;
}
