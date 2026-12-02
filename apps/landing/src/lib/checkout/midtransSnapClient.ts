declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: Record<string, unknown>) => void;
          onPending?: (result: Record<string, unknown>) => void;
          onError?: (result: Record<string, unknown>) => void;
          onClose?: () => void;
        },
      ) => void;
    };
  }
}

const SNAP_PROD_URL = "https://app.midtrans.com/snap/snap.js";
const SNAP_SANDBOX_URL = "https://app.sandbox.midtrans.com/snap/snap.js";

let loadedSrc = "";
let loadedClientKey = "";
let loadPromise: Promise<void> | null = null;

export function preloadMidtransSnap(clientKey: string, isProduction: boolean): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Midtrans Snap hanya tersedia di browser."));
  }

  const cleanKey = String(clientKey || "").trim();
  const targetSrc = isProduction ? SNAP_PROD_URL : SNAP_SANDBOX_URL;

  if (window.snap && loadedSrc === targetSrc && (!cleanKey || loadedClientKey === cleanKey)) {
    return Promise.resolve();
  }

  if (loadPromise && loadedSrc === targetSrc && (!cleanKey || loadedClientKey === cleanKey)) {
    return loadPromise;
  }

  loadedSrc = targetSrc;
  loadedClientKey = cleanKey;

  loadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${targetSrc}"]`);
    if (existing) {
      if (cleanKey && existing.getAttribute("data-client-key") !== cleanKey) {
        existing.setAttribute("data-client-key", cleanKey);
      }
      if (window.snap) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => {
        loadPromise = null;
        reject(new Error("Gagal memuat Midtrans Snap.js"));
      }, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = targetSrc;
    script.async = true;
    if (cleanKey) {
      script.setAttribute("data-client-key", cleanKey);
    }
    script.onload = () => {
      if (window.snap) {
        resolve();
      } else {
        loadPromise = null;
        reject(new Error("window.snap tidak terinisialisasi setelah script dimuat."));
      }
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error("Gagal mengunduh Midtrans Snap.js"));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export async function payWithMidtransSnap(
  snapToken: string,
  options: {
    clientKey: string;
    isProduction: boolean;
    onSuccess?: (result: Record<string, unknown>) => void;
    onPending?: (result: Record<string, unknown>) => void;
    onError?: (result: Record<string, unknown>) => void;
    onClose?: () => void;
  },
): Promise<{ launched: boolean; error?: string }> {
  try {
    await preloadMidtransSnap(options.clientKey, options.isProduction);
    if (!window.snap) {
      return { launched: false, error: "Midtrans Snap belum siap." };
    }
    window.snap.pay(snapToken, {
      onSuccess: options.onSuccess,
      onPending: options.onPending,
      onError: options.onError,
      onClose: options.onClose,
    });
    return { launched: true };
  } catch (err: any) {
    return { launched: false, error: err?.message || "Gagal membuka popup Midtrans Snap." };
  }
}

