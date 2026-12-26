"use client";

import { useEffect, useRef, useState } from "react";
import { beginGoogleSignIn, centerGoogleAuthAction } from "../actions";

declare global {
  interface Window {
    counterAuth?: {
      isGoogleAvailable: () => Promise<boolean>;
      googleSignIn: () => Promise<
        | { ok: true; code: string; redirectUri: string; codeVerifier: string }
        | { ok: false; error: string }
      >;
    };
    google?: {
      accounts?: {
        id?: {
          initialize: (options: {
            client_id: string;
            nonce:string;
            callback: (response: { credential?: string }) => void;
            ux_mode?: "popup" | "redirect";
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: "standard" | "icon";
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill" | "circle" | "square";
              width?: number;
            },
          ) => void;
        };
      };
    };
  }
}

const WEB_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || "";

function loadGsiScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi="1"]');
    if (existing) {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Sign-In.")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = "1";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Sign-In."));
    document.head.appendChild(script);
  });
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function GoogleAuthButton({
  onCredential,
  onMfaRequired,
  mode = "login",
  disabled = false,
  compact = false,
  onError,
}: {
  onCredential?: (idToken:string)=>Promise<void>;
  onMfaRequired?: (mfaToken: string) => void;
  mode?: "login" | "register";
  disabled?: boolean;
  compact?: boolean;
  onError?: (message: string) => void;
}) {
  const [envKind, setEnvKind] = useState<"unknown" | "desktop" | "web" | "unavailable">("unknown");
  const [attempt,setAttempt]=useState(0);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [gsiReady, setGsiReady] = useState(false);
  const buttonHostRef = useRef<HTMLDivElement | null>(null);

  const reportError = (msg: string) => {
    setLocalError(msg);
    onError?.(msg);
  };

  useEffect(() => {
    let active = true;
    async function detectEnvironment() {
      if (typeof window === "undefined") return;
      if (window.counterAuth) {
        try {
          const ok = await window.counterAuth.isGoogleAvailable();
          if (active) setEnvKind(ok ? "desktop" : "unavailable");
        } catch {
          if (active) setEnvKind("unavailable");
        }
        return;
      }
      if (active) {
        setEnvKind(WEB_CLIENT_ID ? "web" : "unavailable");
      }
    }
    void detectEnvironment();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (envKind !== "web" || !WEB_CLIENT_ID) return;
    let cancelled = false;

    async function initWebButton() {
      try {
        await loadGsiScript();
        if(cancelled)return;
        const nonce=await beginGoogleSignIn();
        if (cancelled || !buttonHostRef.current || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: WEB_CLIENT_ID,
          nonce,
          ux_mode: "popup",
          callback: async (response) => {
            if (!response.credential) {
              reportError("Google sign-in did not return a credential.");
              return;
            }
            setLocalError("");
            setBusy(true);
            try {
              if(onCredential)return await onCredential(response.credential);
              const res = await centerGoogleAuthAction({ factor: document.querySelector<HTMLInputElement>('input[name="factor"]')?.value, idToken: response.credential });
              if (res && "mfaRequired" in res && res.mfaRequired && res.mfaToken) {
                onMfaRequired?.(res.mfaToken);
                return;
              }
              if (res && !res.ok) {
                reportError(res.error);
              }
            } catch (err: any) {
              if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
              reportError(err?.message || "Could not sign in with Google.");
            } finally {
              setBusy(false);
              if(!cancelled)setAttempt(n=>n+1);
            }
          },
        });

        const host = buttonHostRef.current;
        host.innerHTML = "";
        const width = Math.min(400, Math.max(240, host.offsetWidth || 360));
        window.google.accounts.id.renderButton(host, {
          type: "standard",
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: mode === "register" ? "signup_with" : "continue_with",
          width,
        });
        if (!cancelled) setGsiReady(true);
      } catch {
        if (!cancelled) setEnvKind("unavailable");
      }
    }

    void initWebButton();
    return () => {
      cancelled = true;
    };
  }, [envKind, mode, attempt]);

  const handleDesktopClick = async () => {
    if(onCredential)return reportError("Link Google from the web dashboard.");
    if (busy || disabled || !window.counterAuth) return;
    setLocalError("");
    setBusy(true);
    try {
      const desktopAuth = await window.counterAuth.googleSignIn();
      if (!desktopAuth.ok) {
        reportError(desktopAuth.error);
        return;
      }
      const res = await centerGoogleAuthAction({ factor: document.querySelector<HTMLInputElement>('input[name="factor"]')?.value,
        code: desktopAuth.code,
        redirectUri: desktopAuth.redirectUri,
        codeVerifier: desktopAuth.codeVerifier,
      });
      if (res && "mfaRequired" in res && res.mfaRequired && res.mfaToken) {
        onMfaRequired?.(res.mfaToken);
        return;
      }
      if (res && !res.ok) {
        reportError(res.error);
      }
    } catch (err: any) {
      if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
      reportError(err?.message || "Could not sign in with Google.");
    } finally {
      setBusy(false);
    }
  };

  if (envKind === "unknown" || envKind === "unavailable") {
    return null;
  }

  return (
    <div className="w-full space-y-2">
      <div className="flex items-center gap-3 px-1">
        <div className="h-px flex-1 bg-zinc-800" />
        <span className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
          or
        </span>
        <div className="h-px flex-1 bg-zinc-800" />
      </div>

      {envKind === "desktop" ? (
        <button
          type="button"
          onClick={handleDesktopClick}
          disabled={busy || disabled}
          className={`w-full rounded-full border border-zinc-800 bg-zinc-950/70 hover:bg-zinc-800/80 active:scale-[0.99] text-zinc-100 font-medium ${
            compact ? "py-2 text-xs sm:text-sm" : "py-2.5 text-sm"
          } transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60`}
        >
          <GoogleIcon />
          <span>
            {busy
              ? "Waiting for Google…"
              : mode === "register"
              ? "Sign up with Google"
              : "Continue with Google"}
          </span>
        </button>
      ) : (
        <div className="relative w-full flex justify-center">
          <div
            ref={buttonHostRef}
            className={`w-full flex justify-center min-h-[40px] ${
              busy || disabled ? "pointer-events-none opacity-60" : ""
            }`}
          />
          {!gsiReady && (
            <div className="absolute inset-0 rounded-full border border-zinc-800 bg-zinc-950/60 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <GoogleIcon />
              <span>Loading Google Sign-In…</span>
            </div>
          )}
          {busy && (
            <div className="mt-1.5 text-center text-[11px] text-[#e3f98a] font-medium">
              Verifying Google account…
            </div>
          )}
        </div>
      )}

      {localError && !onError && (
        <p
          className="text-xs text-red-600 text-center font-medium bg-red-50 border border-red-200 rounded-full py-1.5 px-3"
          role="alert"
        >
          {localError}
        </p>
      )}
    </div>
  );
}
