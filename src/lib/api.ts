import type { useNavigate } from "@builder.io/qwik-city";

export const API_BASE = (
  import.meta.env.PUBLIC_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const AFTER_MOTION_V3_BETA_APK_URL =
  "https://drive.google.com/file/d/1Hmcrlu5xeUAnc3HpQszdU5Yum7Sg7iSq/view?usp=sharing";

export const GOOGLE_CLIENT_ID =
  import.meta.env.PUBLIC_GOOGLE_CLIENT_ID ||
  "512164843791-q6ivi4qlcsspupcfrouudrgau78siovd.apps.googleusercontent.com";

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

let lastWarmupAt = 0;
let inflightWarmup: Promise<void> | null = null;

export function warmUpBackend(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const now = Date.now();
  if (now - lastWarmupAt < 45_000) return inflightWarmup ?? Promise.resolve();
  lastWarmupAt = now;
  inflightWarmup = fetch(`${API_BASE}/health`, { method: "GET", mode: "cors" })
    .then(() => {})
    .catch(() => {})
    .finally(() => {
      inflightWarmup = null;
    });
  return inflightWarmup;
}

const isTransientStatus = (status: number) =>
  status === 502 || status === 503 || status === 504;

export async function apiFetchJson<T = any>(
  path: string,
  init?: RequestInit,
  retries = 1,
): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_BASE}${path}`;

  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new ApiError(
        "Unable to reach server (it may be waking up). Please try again in a few seconds.",
      );
    }

    const raw = await res.text();
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      if (attempt < retries && isTransientStatus(res.status)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      const msg =
        parsed?.error ||
        parsed?.message ||
        (isTransientStatus(res.status)
          ? "Backend server is waking up. Please try again in a moment."
          : `Request failed (HTTP ${res.status})`);
      throw new ApiError(msg, res.status);
    }

    return (parsed ?? {}) as T;
  }
}

export async function ensureGoogleGsi(timeoutMs = 8000): Promise<any> {
  if (typeof window === "undefined") {
    throw new Error("Google Sign-In is only available in the browser.");
  }
  const win = window as any;
  if (win.google?.accounts?.oauth2 || win.google?.accounts?.id) {
    return win.google;
  }

  const existing = document.querySelector<HTMLScriptElement>(
    'script[src^="https://accounts.google.com/gsi/client"]',
  );
  if (!existing) {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (win.google?.accounts?.oauth2 || win.google?.accounts?.id) {
      return win.google;
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  throw new Error(
    "Google Sign-In failed to load. Please disable ad-blockers or refresh the page.",
  );
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(";").shift() ?? null;
  return null;
}

export function setAuthCookie(token: string) {
  if (typeof document === "undefined") return;
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  document.cookie = `zenthra_auth_token=${token}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax${secure}`;
}

export function clearAuthSession() {
  if (typeof document !== "undefined") {
    document.cookie =
      "zenthra_auth_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;";
  }
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem("zenthra_user");
    localStorage.removeItem("zenthra_admin_user");
  }
}

export function getSafeRedirect(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("redirect");
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return null;
}

export function getSafeAppCallback(): string | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("app_callback");
  if (!raw) return null;
  return /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}(\/[^\s]*)?$/.test(raw)
    ? raw
    : null;
}

export function buildAuthHref(basePath: string): string {
  if (typeof window === "undefined") return basePath;
  const next = new URLSearchParams();
  const appCb = getSafeAppCallback();
  const redir = getSafeRedirect();
  if (appCb) next.set("app_callback", appCb);
  if (redir) next.set("redirect", redir);
  const qs = next.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function finishAuthSession(
  data: any,
  nav: ReturnType<typeof useNavigate>,
  delayMs = 500,
) {
  if (data?.token) {
    setAuthCookie(data.token);
  }
  if (typeof window !== "undefined" && data?.user) {
    if (data.user.role === "ADMIN") {
      localStorage.setItem("zenthra_admin_user", JSON.stringify(data.user));
    } else {
      localStorage.setItem("zenthra_user", JSON.stringify(data.user));
    }
  }

  const appCallback = getSafeAppCallback();
  if (appCallback && typeof window !== "undefined" && data?.token) {
    const sep = appCallback.includes("?") ? "&" : "?";
    window.location.href = `${appCallback}${sep}token=${encodeURIComponent(data.token)}`;
    return;
  }

  setTimeout(() => {
    const redirectTarget = getSafeRedirect();
    if (redirectTarget) {
      nav(redirectTarget);
    } else if (data?.user?.role === "ADMIN") {
      nav("/admin/dashboard");
    } else {
      nav("/dashboard");
    }
  }, delayMs);
}
