import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CenterLoginForm } from "./form";
import { centerAdminRequest, centerSessionCookie } from "../api";
import { AuthStudioScene } from "../components/auth-studio-scene";

export const instant = false;

export default async function CenterAdminLogin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(centerSessionCookie)?.value;

  if (token) {
    const response = await centerAdminRequest("dashboard", {
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
    if (response?.ok) {
      redirect("/center-admin");
    }
  }

  return (
    <main className="h-dvh w-full grid grid-cols-1 lg:grid-cols-12 bg-[#c7ef8a] overflow-hidden">
      {/* LEFT HALF (INVERTED): WHITE ROUNDED LOGIN CARD */}
      <div className="lg:col-span-6 p-3 sm:p-4 lg:p-6 flex items-center justify-center h-dvh overflow-hidden order-1">
        <section
          aria-labelledby="center-login-title"
          className="w-full h-full bg-white rounded-[22px] sm:rounded-[28px] px-5 py-4 sm:px-10 sm:py-6 shadow-[0_18px_50px_rgba(20,50,20,0.12)] flex flex-col justify-between text-zinc-900 overflow-hidden"
        >
          <div className="w-full max-w-md mx-auto flex-1 flex flex-col items-center justify-center">
            <div className="flex items-center gap-2 mb-3 sm:mb-5">
              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#9ee247] flex items-center justify-center text-zinc-900 font-black text-xs sm:text-sm shadow-sm">
                P
              </span>
              <span className="font-bold text-base sm:text-lg tracking-tight text-zinc-900">
                PlayLedger
              </span>
            </div>

            <h1
              id="center-login-title"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 text-center leading-tight mb-1.5"
            >
              Welcome back
            </h1>
            <p className="text-xs text-zinc-400 text-center mb-5 sm:mb-6">
              Sign in to manage your gaming center &amp; 2D floor plan
            </p>

            <CenterLoginForm />

            <p className="text-[11px] text-zinc-400 text-center mt-4 max-w-xs leading-snug">
              Protected by PlayLedger Center Isolation &amp;{" "}
              <span className="text-[#6cb821] font-medium">Session Security</span>.
            </p>
          </div>

          <div className="pt-2 space-y-1.5 text-center text-xs text-zinc-500 shrink-0">
            <div>
              Don&apos;t have an account?{" "}
              <Link
                href="/center-admin/register"
                className="text-[#6cb821] hover:text-[#559915] font-semibold hover:underline"
              >
                Create account
              </Link>
            </div>
            <div>
              <Link
                href="/super-admin/login"
                className="text-zinc-400 hover:text-zinc-700 text-[11px] font-medium hover:underline"
              >
                Platform Super Admin Sign-in →
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT HALF (INVERTED): 3D STUDIO ILLUSTRATION */}
      <div className="hidden lg:block lg:col-span-6 relative h-dvh overflow-hidden order-2">
        <AuthStudioScene variant="login" />
      </div>
    </main>
  );
}
