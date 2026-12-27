/**
 * The browser keeps a copy of the app so it opens offline. Left alone, it can go on showing
 * an old version for a while after an update, so check on opening and reload once the new
 * version is ready. An open form is never interrupted; it gets the new version next time.
 */
export const watchForUpdates = () => {
  const worker = navigator.serviceWorker;
  if (!worker?.controller) return;
  let reloading = false;
  worker.addEventListener("controllerchange", () => {
    if (reloading || document.querySelector("dialog[open]")) return;
    reloading = true;
    window.location.reload();
  });
  void worker
    .getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {}); // Offline, or the container is stopped. The saved copy still works.
};
