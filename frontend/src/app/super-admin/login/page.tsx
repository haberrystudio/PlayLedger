import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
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
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <div className="brand"><span className="brand-mark" aria-hidden="true">P</span> PlayLedger</div>
        <h1 id="login-title">Super Admin sign-in</h1>
        <p className="muted">Use your PlayLedger platform administrator account.</p>
        {notice === "session" && <p role="status" className="muted">Signed out of this browser. The server could not revoke the previous session.</p>}
        <LoginForm />
        <div className="mt-5 pt-4 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
          <span>Managing a gaming center?</span>
          <Link href="/center-admin/login" className="text-orange-400 hover:text-orange-300 font-semibold">
            Center Admin Sign-in →
          </Link>
        </div>
      </section>
    </main>
  );
}
