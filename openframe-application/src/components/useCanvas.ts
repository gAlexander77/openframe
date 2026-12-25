import { useCallback, useLayoutEffect, useRef } from "react";

/** The ref of a 2D canvas `paint` draws when `deps` change, and again when the
 * graphics driver stopped and left it empty. */
export function useCanvas(paint: (cv: HTMLCanvasElement) => void, deps: unknown[]) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(paint);
  useLayoutEffect(() => {
    latest.current = paint;
  });
  useLayoutEffect(() => {
    if (canvas.current) paint(canvas.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return useCallback((cv: HTMLCanvasElement) => {
    canvas.current = cv;
    const again = () => latest.current(cv);
    cv.addEventListener("contextrestored", again);
    return () => {
      canvas.current = null;
      cv.removeEventListener("contextrestored", again);
    };
  }, []);
}
