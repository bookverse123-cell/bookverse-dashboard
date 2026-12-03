"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRightLeft, X, Loader2 } from "lucide-react";
import { shiftToUnassignedBatch } from "@/app/dashboard/members/actions";

export function MemberBatchShiftAction({
  membership,
}: {
  membership: {
    membership_id: string;
    member_id: string;
    batch: string | null;
    seat_code: string | null;
    status: string;
  };
}) {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [newBatch, setNewBatch] = useState<"Morning Batch" | "Evening Batch">("Morning Batch");
  const [location, setLocation] = useState<"reading_commons" | "nook">("reading_commons");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (
    membership.status !== "active" ||
    membership.batch !== "24x7 Batch" ||
    !membership.seat_code
  ) {
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await shiftToUnassignedBatch({
      membershipId: membership.membership_id,
      memberId: membership.member_id,
      newBatch,
      unassignedLocation: location,
    });
    setLoading(false);
    if (res?.error) { setError(res.error); return; }
    setShow(false);
    router.refresh();
  }

  return (
    <>
      <button
        onClick={() => { setShow(true); setError(null); }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-ink-line/25 bg-white/70 px-3 py-2 text-sm font-medium text-ink-text/70 transition hover:bg-ink-text/5"
      >
        <ArrowRightLeft size={14} />
        Shift to Morning / Evening
      </button>

      <AnimatePresence>
        {show && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShow(false)}
              className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed left-1/2 top-1/2 z-[70] w-[92%] max-w-md -translate-x-1/2 -translate-y-1/2 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-parchment p-6 shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between mb-6">
                <div>
                  <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-text/40">Shift batch</span>
                  <h2 className="font-display text-2xl text-ink-text mt-1">Free seat &amp; shift</h2>
                  <p className="mt-1 text-sm text-ink-text/55">
                    Seat <span className="font-mono font-medium">{membership.seat_code}</span> will be freed. Membership stays active.
                  </p>
                </div>
                <button
                  onClick={() => setShow(false)}
                  className="rounded-full p-2 text-ink-text/40 transition hover:bg-ink-text/5 hover:text-ink-text"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                    New batch
                  </label>
                  <select
                    value={newBatch}
                    onChange={(e) => setNewBatch(e.target.value as "Morning Batch" | "Evening Batch")}
                    className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                  >
                    <option value="Morning Batch">Morning Batch</option>
                    <option value="Evening Batch">Evening Batch</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                    Unassigned location
                  </label>
                  <select
                    value={location}
                    onChange={(e) => setLocation(e.target.value as "reading_commons" | "nook")}
                    className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                  >
                    <option value="reading_commons">Reading Commons</option>
                    <option value="nook">Nook</option>
                  </select>
                </div>

                {error && (
                  <p className="rounded-lg border border-terracotta/20 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
                    {error}
                  </p>
                )}

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileTap={{ scale: 0.98 }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink-text px-4 py-3 text-sm font-medium text-parchment transition hover:bg-ink disabled:opacity-50"
                >
                  {loading && <Loader2 size={16} className="animate-spin" />}
                  {loading ? "Shifting…" : "Free seat & shift batch"}
                </motion.button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
