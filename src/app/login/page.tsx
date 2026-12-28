"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@harborbooks.in");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        return;
      }
      router.replace(data.user.role === "ADMIN" ? "/" : "/batches");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg)]">
      <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center font-bold">
            HB
          </div>
          <div>
            <h1 className="text-lg font-bold">HarborBooks</h1>
            <p className="text-xs text-[var(--muted)]">
              Tally-backed Bill Commission Management
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-medium">
              {error}
            </div>
          )}

          <label className="block space-y-1 text-xs">
            <span className="text-[var(--muted)] font-medium">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-[var(--muted)] font-medium">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-semibold text-sm hover:opacity-90 disabled:opacity-60 transition"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--border)] space-y-2 text-xs text-[var(--muted)]">
          <div className="font-medium text-[var(--fg)]">Demo Accounts</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setEmail("admin@harborbooks.in");
                setPassword("admin123");
              }}
              className="text-left p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--accent)]"
            >
              <div className="font-semibold text-[var(--fg)]">Admin</div>
              <div className="truncate">admin@harborbooks.in</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail("staff@harborbooks.in");
                setPassword("staff123");
              }}
              className="text-left p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--accent)]"
            >
              <div className="font-semibold text-[var(--fg)]">Operator</div>
              <div className="truncate">staff@harborbooks.in</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
