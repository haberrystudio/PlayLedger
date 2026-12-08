import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#0a0a0c] text-white flex items-center justify-center p-4">
      <div className="text-center">
        <h1 className="text-xl font-bold mb-2">PlayLedger</h1>
        <p className="text-sm text-zinc-400 mb-4">Redirecting to Game Center Admin console...</p>
        <Link
          href="/center-admin/login"
          className="inline-block px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition"
        >
          Go to Center Admin →
        </Link>
      </div>
    </main>
  );
}
