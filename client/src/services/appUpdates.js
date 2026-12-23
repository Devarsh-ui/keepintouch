export const appVersion = __APP_VERSION__;

export async function getAppRegistration() {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.getRegistration();
}

export async function checkAppUpdate() {
  const registration = await getAppRegistration();
  if (!registration) return "unavailable";
  if (registration.waiting) return "ready";
  await registration.update();
  const worker = registration.installing;
  if (worker) {
    await new Promise((resolve) => {
      const finish = () => {
        if (["installed", "activated", "redundant"].includes(worker.state)) {
          clearTimeout(timer);
          worker.removeEventListener("statechange", finish);
          resolve();
        }
      };
      const timer = setTimeout(() => {
        worker.removeEventListener("statechange", finish);
        resolve();
      }, 15000);
      worker.addEventListener("statechange", finish);
      finish();
    });
  }
  return registration.waiting ? "ready" : worker?.state === "redundant" ? "failed" : "current";
}

export async function applyAppUpdate() {
  const registration = await getAppRegistration();
  if (!registration?.waiting) return false;
  const worker = registration.waiting;
  await new Promise((resolve, reject) => {
    const changed = () => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      resolve();
    };
    const timer = setTimeout(() => {
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      reject(new Error("Update activation timed out"));
    }, 15000);
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    worker.postMessage({ type: "SKIP_WAITING" });
  });
  window.location.reload();
  return true;
}
