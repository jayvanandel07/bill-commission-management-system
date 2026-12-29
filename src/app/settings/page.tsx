"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/ui";

interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "OPERATOR";
  isActive: boolean;
}

function SettingsContent({ role, refreshMe }: { role: "ADMIN" | "OPERATOR"; refreshMe: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [days, setDays] = useState("13");
  const [pool, setPool] = useState("6500000");
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [feedback, setFeedback] = useState("");

  const [openAddUser, setOpenAddUser] = useState(false);
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPass, setUPass] = useState("");
  const [uRole, setURole] = useState<"ADMIN" | "OPERATOR">("OPERATOR");

  const load = async () => {
    const [sRes, uRes] = await Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/users", { cache: "no-store" }),
    ]);
    if (sRes.ok) {
      const c = (await sRes.json()).company;
      setName(c.name);
      setDays(String(c.overdueThresholdDays));
      setPool(String(c.workingCapitalPool));
    }
    if (uRes.ok) {
      setUsers((await uRes.json()).users || []);
    }
  };

  useEffect(() => {
    if (role !== "ADMIN") {
      router.replace("/batches");
      return;
    }
    load();
  }, [role, router]);

  if (role !== "ADMIN") return null;

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        overdueThresholdDays: Number(days),
        workingCapitalPool: Number(pool),
      }),
    });
    if (res.ok) {
      setFeedback("Settings saved.");
      refreshMe();
    }
  };

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: uName, email: uEmail, password: uPass, role: uRole }),
    });
    const data = await res.json();
    if (res.ok) {
      setOpenAddUser(false);
      setUName("");
      setUEmail("");
      setUPass("");
      setFeedback(`Added staff user ${data.user.email}.`);
      load();
    } else {
      setFeedback(data.error || "Failed to add user");
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={saveSettings}
          className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold">Company Configuration</h2>
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Company Name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Overdue Threshold (Days)</span>
              <input
                type="number"
                min="1"
                max="365"
                required
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Working Capital Pool (₹)</span>
              <input
                type="number"
                min="1"
                required
                value={pool}
                onChange={(e) => setPool(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              />
            </label>
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
          >
            Save Settings
          </button>
        </form>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Staff Users &amp; RBAC</h2>
            <button
              onClick={() => setOpenAddUser(true)}
              className="text-xs px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium whitespace-nowrap"
            >
              + Add Staff
            </button>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {users.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{u.name}</div>
                  <div className="text-[var(--muted)] truncate">{u.email}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full border border-[var(--border)] font-medium shrink-0">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Modal
        open={openAddUser}
        title="Add Staff User"
        subtitle="Role-based access control"
        onClose={() => setOpenAddUser(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenAddUser(false)}
              className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-staff-form"
              className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
            >
              Add Staff
            </button>
          </div>
        }
      >
        <form id="add-staff-form" onSubmit={addUser} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Full Name</span>
            <input
              required
              value={uName}
              onChange={(e) => setUName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Email</span>
            <input
              type="email"
              required
              value={uEmail}
              onChange={(e) => setUEmail(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Password (min 6 chars)</span>
              <input
                type="password"
                minLength={6}
                required
                value={uPass}
                onChange={(e) => setUPass(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Role</span>
              <select
                value={uRole}
                onChange={(e) => setURole(e.target.value as "ADMIN" | "OPERATOR")}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              >
                <option value="OPERATOR">Operator (Dock Staff)</option>
                <option value="ADMIN">Admin (Owner)</option>
              </select>
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell title="Settings" subtitle="Company & Staff">
      {({ user, refreshMe }) => <SettingsContent role={user.role} refreshMe={refreshMe} />}
    </AppShell>
  );
}
