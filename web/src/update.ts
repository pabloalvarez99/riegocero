// The page opens from its stored copy, so a visit with signal would still show the old version,
// and with it the old way of computing. When a newer one takes over, the page is loaded again:
// at once if nothing has been touched, and otherwise only when the reader says, so that answers
// half given are not lost by going to another app.

/** `offer` shows the notice with its button; it is given what the button does. */
export function keepFresh(offer: (reload: () => void) => void): void {
  const sw = navigator.serviceWorker;
  // The first visit has no stored copy to replace.
  let had = sw.controller !== null;
  let touched = false;
  let waiting = false;
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, () => (touched = true), { capture: true, passive: true });
  const reload = () => location.reload();
  sw.addEventListener("controllerchange", () => {
    if (!had) {
      had = true;
      return;
    }
    if (!touched) return reload();
    if (!waiting) offer(reload);
    waiting = true;
  });
  // Without it the page still works; it just needs signal next time.
  sw.register("./sw.js", { updateViaCache: "none" }).then(
    (registration) => {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration.update().catch(() => {});
      });
    },
    () => {},
  );
}
