import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "./form";
import { fetchPlatformOverview, sessionCookie } from "@/services";

export const instant = false;

export default async function Login({ searchParams }: PageProps<"/super-admin/login">) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookie)?.value;

  if (token) {
    const response = await fetchPlatformOverview(token).catch(() => null);
    if (response?.ok) {
      redirect("/super-admin");
    }
  }

  const { notice } = await searchParams;

  return (
    <main className="h-dvh w-full grid grid-cols-1 lg:grid-cols-2 bg-zinc-950 overflow-hidden">
      <section aria-labelledby="login-title" className="flex items-center justify-center px-6 text-zinc-50">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-center gap-2 mb-4">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500 text-sm font-black text-zinc-950">P</span>
            <span className="font-bold tracking-tight">PlayLedger</span>
          </div>
          <h1 id="login-title" className="text-3xl font-bold text-center mb-1.5">Super admin</h1>
          <p className="text-xs text-zinc-400 text-center mb-6">Platform admin access</p>

          {notice === "session" && (
            <p role="status" className="mb-4 rounded-full border border-zinc-700 px-3.5 py-1.5 text-center text-xs text-zinc-300">
              Signed out of this browser. Sign in again to continue.
            </p>
          )}

          <LoginForm />
        </div>
      </section>
      <div className="hidden lg:block lx-hero" aria-hidden="true">
        <p>Every<br />floor.</p>
      </div>
    </main>
  );
}
