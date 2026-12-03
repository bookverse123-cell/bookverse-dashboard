"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, X, Loader2 } from "lucide-react";
import { addNookAccess } from "@/app/dashboard/members/actions";

type PaymentMethod = "cash" | "upi" | "cash_upi";

export function AddNookAccessAction({
  membership,
}: {
  membership: {
    membership_id: string;
    member_id: string;
    status: string;
    start_date: string;
    end_date: string;
    nook_access: { id: string } | null;
  };
}) {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [price, setPrice] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cashAmount, setCashAmount] = useState(0);
  const [upiAmount, setUpiAmount] = useState(0);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (membership.status !== "active" || membership.nook_access) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (paymentMethod === "cash_upi") {
      if (cashAmount <= 0 || upiAmount <= 0) { setError("Enter both cash and UPI amounts"); return; }
      if (cashAmount + upiAmount !== price) { setError("Cash + UPI must match price"); return; }
    }
    setLoading(true);
    setError(null);
    const res = await addNookAccess({
      membershipId: membership.membership_id,
      memberId: membership.member_id,
      startDate: membership.start_date,
      endDate: membership.end_date,
      price,
      paymentMethod,
      cashAmount: paymentMethod === "cash_upi" ? cashAmount : undefined,
      upiAmount: paymentMethod === "cash_upi" ? upiAmount : undefined,
      notes: notes || undefined,
    });
    setLoading(false);
    if (res?.error) { setError(res.error); return; }
    setShow(false);
    router.refresh();
  }

  const inputCls = "w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30";
  const labelCls = "block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5";

  return (
    <>
      <button
        onClick={() => { setShow(true); setError(null); }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-ink-line/25 bg-white/70 px-3 py-2 text-sm font-medium text-ink-text/70 transition hover:bg-ink-text/5"
      >
        <MapPin size={14} />
        Add Nook access
      </button>

      <AnimatePresence>
        {show && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShow(false)} className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm" />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed left-1/2 top-1/2 z-[70] w-[92%] max-w-md -translate-x-1/2 -translate-y-1/2 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-parchment p-6 shadow-2xl sm:p-8"
            >
              <div className="flex items-start justify-between mb-6">
                <div>
                  <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-text/40">Add-on</span>
                  <h2 className="font-display text-2xl text-ink-text mt-1">Nook access</h2>
                  <p className="mt-1 text-sm text-ink-text/55">Member can sit in both locations for the same period.</p>
                </div>
                <button onClick={() => setShow(false)} className="rounded-full p-2 text-ink-text/40 transition hover:bg-ink-text/5 hover:text-ink-text">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Price (₹)</label>
                    <input type="text" inputMode="numeric" required value={price === 0 ? "" : String(price)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setPrice(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Payment method</label>
                    <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className={inputCls}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="cash_upi">Cash + UPI</option>
                    </select>
                  </div>
                </div>

                {paymentMethod === "cash_upi" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Cash (₹)</label>
                      <input type="text" inputMode="numeric" value={cashAmount === 0 ? "" : String(cashAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCashAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>UPI (₹)</label>
                      <input type="text" inputMode="numeric" value={upiAmount === 0 ? "" : String(upiAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setUpiAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                    </div>
                  </div>
                )}

                <div>
                  <label className={labelCls}>Notes (optional)</label>
                  <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any notes…" className={inputCls} />
                </div>

                {error && <p className="rounded-lg border border-terracotta/20 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}

                <motion.button type="submit" disabled={loading} whileTap={{ scale: 0.98 }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink-text px-4 py-3 text-sm font-medium text-parchment transition hover:bg-ink disabled:opacity-50">
                  {loading && <Loader2 size={16} className="animate-spin" />}
                  {loading ? "Saving…" : "Add Nook access"}
                </motion.button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
