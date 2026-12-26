import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CenterRegisterForm } from "./form";
import {
  centerGoogleOnboardingCookie,
  centerSessionCookie,
  fetchCenterDashboard,
} from "@/services";
import { AuthStudioScene } from "../components/auth-studio-scene";

export const instant = false;

export default async function CenterAdminRegister() {
  const cookieStore = await cookies();
  const token = cookieStore.get(centerSessionCookie)?.value;

  if (token) {
    const response = await fetchCenterDashboard(token).catch(() => null);
    if (response?.ok) {
      redirect("/center-admin");
    }
    if (response?.status === 403) {
      redirect("/center-admin/purchase");
    }
  }

  let googleProfile: { email: string; name: string } | null = null;
  const rawGoogle = cookieStore.get(centerGoogleOnboardingCookie)?.value;
  if (rawGoogle) {
    try {
      const parsed = JSON.parse(rawGoogle) as {
        token?: string;
        email?: string;
        name?: string;
      };
      if (parsed?.token && parsed?.email) {
        googleProfile = {
          email: parsed.email,
          name: parsed.name || parsed.email.split("@")[0] || "Center Admin",
        };
      }
    } catch {
      googleProfile = null;
    }
  }

  return (
    <main className="h-dvh w-full grid grid-cols-1 lg:grid-cols-12 bg-[#171717] overflow-hidden">
      {/* LEFT HALF: 3D STUDIO ILLUSTRATION */}
      <div className="hidden lg:block lg:col-span-6 relative h-dvh overflow-hidden">
        <AuthStudioScene variant="register" />
      </div>

      {/* RIGHT HALF: WHITE ROUNDED ACCOUNT CARD */}
      <div className="lg:col-span-6 p-3 sm:p-4 lg:p-6 flex items-center justify-center h-dvh overflow-hidden">
        <section
          aria-labelledby="center-register-title"
          className="w-full h-full bg-zinc-900 rounded-[22px] sm:rounded-[28px] px-5 py-4 sm:px-10 sm:py-6 shadow-[0_18px_50px_rgba(22,22,22,0.12)] flex flex-col justify-between text-zinc-50 overflow-hidden"
        >
          <div className="w-full max-w-md mx-auto flex-1 flex flex-col items-center justify-center">
            <div className="flex items-center gap-2 mb-2.5 sm:mb-4">
              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#c8f031] flex items-center justify-center text-zinc-950 font-black text-xs sm:text-sm shadow-sm">
                P
              </span>
              <span className="font-bold text-base sm:text-lg tracking-tight text-zinc-50">
                PlayLedger
              </span>
            </div>

            <h1
              id="center-register-title"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50 text-center leading-tight mb-4 sm:mb-5"
            >
              {googleProfile ? "Complete center setup" : "Create account"}
            </h1>

            <CenterRegisterForm googleProfile={googleProfile} />

            <p className="text-[11px] text-zinc-400 text-center mt-3.5 max-w-xs leading-snug">
              By creating an account you agree to PlayLedger&apos;s{" "}
              <span className="text-[#e3f98a] font-medium">Terms of Services</span>{" "}
              and{" "}
              <span className="text-[#e3f98a] font-medium">Privacy Policy</span>.
            </p>
          </div>

          <div className="pt-2 text-center text-xs text-zinc-500 shrink-0">
            Have an account?{" "}
            <Link
              href="/center-admin/login"
              className="text-[#e3f98a] hover:text-[#e3f98a] font-semibold hover:underline"
            >
              Log in
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
