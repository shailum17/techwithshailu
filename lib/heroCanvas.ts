/** Keep one frame pending only while the hero is visible and motion is allowed. */
export function startHeroCanvas(canvas: HTMLCanvasElement, resize: () => void, draw: () => void) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let inView = false;
  let needsResize = true;
  let frame: number | null = null;
  let disposed = false;

  function paint() {
    if (needsResize) {
      resize();
      needsResize = false;
    }
    draw();
  }

  function tick() {
    frame = null;
    if (disposed || !inView || document.hidden || reducedMotion.matches) return;
    paint();
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }

  function sync() {
    if (disposed) return;
    if (!inView || document.hidden) {
      pause();
    } else if (reducedMotion.matches || !observer) {
      pause();
      // Keep the last frame, or draw a still image on first display and resize.
      if (needsResize) paint();
    } else if (frame === null) {
      frame = requestAnimationFrame(tick);
    }
  }

  function onResize() {
    needsResize = true;
    sync();
  }

  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    inView = entries[entries.length - 1].isIntersecting;
    sync();
  });
  if (observer) observer.observe(canvas);
  else inView = true;
  document.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', sync);
  window.addEventListener('resize', onResize);
  sync();

  return () => {
    disposed = true;
    pause();
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
    reducedMotion.removeEventListener('change', sync);
    window.removeEventListener('resize', onResize);
  };
}
