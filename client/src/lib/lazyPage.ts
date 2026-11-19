import { lazy, type ComponentType } from "react";

const RELOADED_KEY = "coachos.reloadedForNewVersion";

/**
 * Like React.lazy, for pages. Every push to main deploys a new build whose
 * files have new names, so a tab left open from before can ask for a file
 * that no longer exists. Then the page reloads once to pick up the new
 * version, instead of showing an error.
 */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const module = await load();
      safeSession(storage => storage.removeItem(RELOADED_KEY));
      return module;
    } catch (error) {
      const alreadyReloaded = safeSession(storage => storage.getItem(RELOADED_KEY) === "1");
      if (!alreadyReloaded) {
        safeSession(storage => storage.setItem(RELOADED_KEY, "1"));
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined); // the reload takes over
      }
      throw error;
    }
  });
}

function safeSession<R>(use: (storage: Storage) => R): R | undefined {
  try {
    return use(window.sessionStorage);
  } catch {
    return undefined; // storage blocked (private mode): fall back to the error screen
  }
}
