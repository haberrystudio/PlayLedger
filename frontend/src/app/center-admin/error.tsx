"use client";

/** Shown instead of a blank page if a screen breaks. Saved sessions and bills are not affected. */
export default function CenterAdminError() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center p-6">
      <div role="alert" className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#171717] p-8 text-center">
        <h1 className="text-xl font-bold">This screen did not load</h1>
        <p className="mt-2 text-sm text-zinc-400">Check the internet, then try again. Sessions and bills already saved are safe.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 min-h-12 rounded-full bg-[#c8f031] px-7 text-sm font-bold text-[#141a00] cursor-pointer"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
