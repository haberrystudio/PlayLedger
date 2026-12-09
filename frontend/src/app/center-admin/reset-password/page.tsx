import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ResetPasswordForm } from "./form";
import { centerResetCookie } from "@/services";
import { AuthStudioScene } from "../components/auth-studio-scene";

export const instant = false;

export default async function CenterAdminResetPasswordPage() {
  const store = await cookies();
  const raw = store.get(centerResetCookie)?.value;

  let email = "";
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { email?: string; token?: string };
      if (parsed.email && parsed.token) {
        email = parsed.email;
      }
    } catch {
      email = "";
    }
  }

  if (!email) {
    redirect("/center-admin/forgot-password");
  }

  return (
    <main className="h-dvh w-full grid grid-cols-1 lg:grid-cols-12 bg-[#c7ef8a] overflow-hidden">
      {/* LEFT HALF: WHITE ROUNDED CARD */}
      <div className="lg:col-span-6 p-3 sm:p-4 lg:p-6 flex items-center justify-center h-dvh overflow-hidden order-1">
        <section
          aria-labelledby="reset-password-title"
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
              id="reset-password-title"
              className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 text-center leading-tight mb-1.5"
            >
              Set new password
            </h1>
            <p className="text-xs text-zinc-400 text-center mb-5 sm:mb-6">
              Create a new password for{" "}
              <span className="text-zinc-700 font-semibold">{email}</span>
            </p>

            <ResetPasswordForm />
          </div>

          <div className="pt-2 text-center text-xs text-zinc-500 shrink-0">
            Need another code?{" "}
            <Link
              href="/center-admin/forgot-password"
              className="text-[#6cb821] hover:text-[#559915] font-semibold hover:underline"
            >
              Start over
            </Link>
          </div>
        </section>
      </div>

      {/* RIGHT HALF: 3D STUDIO ILLUSTRATION */}
      <div className="hidden lg:block lg:col-span-6 relative h-dvh overflow-hidden order-2">
        <AuthStudioScene variant="login" />
      </div>
    </main>
  );
}
