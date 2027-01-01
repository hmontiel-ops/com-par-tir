const SIMPLE_MODE_STORAGE_KEY = "cpt_simple_mode";
const SIMPLE_MODE_EVENT = "cpt:simple-mode-change";

export function isSimpleDrawingMode(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(SIMPLE_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSimpleDrawingMode(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (enabled) {
      window.localStorage.setItem(SIMPLE_MODE_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(SIMPLE_MODE_STORAGE_KEY);
    }
    window.dispatchEvent(
      new CustomEvent<boolean>(SIMPLE_MODE_EVENT, { detail: enabled }),
    );
  } catch {
    // Ignore restricted private-mode storage errors
  }
}

export function getServerSimpleDrawingMode(): boolean {
  return false;
}

export function subscribeSimpleDrawingMode(
  onChange: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleCustom = (event: Event): void => {
    const custom = event as CustomEvent<boolean>;
    onChange(Boolean(custom.detail));
  };

  const handleStorage = (event: StorageEvent): void => {
    if (event.key === SIMPLE_MODE_STORAGE_KEY) {
      onChange(event.newValue === "1");
    }
  };

  window.addEventListener(SIMPLE_MODE_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(SIMPLE_MODE_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}
