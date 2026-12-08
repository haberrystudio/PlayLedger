import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "./form";
import { superAdminRequest, sessionCookie } from "../api";

export const instant = false;

export default async function Login({ searchParams }: PageProps<"/super-admin/login">) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;

  if (token) {
    const response = await superAdminRequest("overview", {
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
    if (response?.ok) {
      redirect("/super-admin");
    }
  }

  const { notice } = await searchParams;

  return (
    <main className="relative h-dvh w-full bg-[#fdf6dc] flex items-center justify-center p-4 overflow-hidden">
      {/* Clean Curved Forest-Green Horizon */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] z-0 overflow-hidden">
        <svg
          className="w-full h-full"
          viewBox="0 0 1440 380"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 190 Q720 65 1440 190 L1440 380 L0 380 Z"
            fill="#07501f"
          />
        </svg>
      </div>

      {/* Centered Forest-Green Login Card */}
      <section
        aria-labelledby="login-title"
        className="relative z-10 w-full max-w-[390px] sm:max-w-[420px] rounded-[20px] bg-[#074d1e] px-7 py-8 sm:px-9 sm:py-10 shadow-[0_26px_65px_rgba(6,38,16,0.42)] text-white"
      >
        <div className="flex items-center justify-center gap-1.5 mb-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#a2e54b] text-[11px] font-black text-[#063816]">
            P
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#b9e8b8]">
            PlayLedger Super Admin
          </span>
        </div>

        <h1
          id="login-title"
          className="text-3xl sm:text-[34px] font-extrabold tracking-tight text-white text-center mb-6"
        >
          Login
        </h1>

        {notice === "session" && (
          <p
            role="status"
            className="mb-4 rounded-full bg-white/15 border border-white/25 px-3.5 py-1.5 text-center text-[11px] font-medium text-[#e4f7e5]"
          >
            Signed out of this browser. Sign in again to continue.
          </p>
        )}

        <LoginForm />
      </section>
    </main>
  );
}
