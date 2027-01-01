const TICK_MS = 5000;
const REPORT_SECONDS = 30;
/** Without a sign of the student for this long, they are away. Long enough to read a screen or wait for a run. */
const AWAY_MS = 120_000;

/** Tells the server how long the student works on a step, while the page is in sight and in use. */
// @lat: [[courses#Courses#Active time]]
export function useActiveTime(stepId: string) {
  let seenAt = Date.now();
  let seconds = 0;
  const see = () => { seenAt = Date.now(); };
  function report() {
    if (!seconds) return;
    const body = { seconds };
    seconds = 0;
    // `keepalive` lets the last one arrive when the page closes. A lost one costs half a minute, so nobody has to know.
    $fetch(`/api/steps/${stepId}/active`, { method: "POST", body, keepalive: true }).catch(() => {});
  }
  const signs = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
  const onVisibility = () => (document.hidden ? report() : see());
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    signs.forEach((sign) => window.addEventListener(sign, see, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onVisibility);
    timer = setInterval(() => {
      if (document.hidden || Date.now() - seenAt > AWAY_MS) return;
      seconds += TICK_MS / 1000;
      if (seconds >= REPORT_SECONDS) report();
    }, TICK_MS);
  });
  onBeforeUnmount(() => {
    signs.forEach((sign) => window.removeEventListener(sign, see, { capture: true }));
    document.removeEventListener("visibilitychange", onVisibility);
    clearInterval(timer);
    report();
  });
}
