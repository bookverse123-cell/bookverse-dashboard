"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { X, Loader2, ChevronLeft, Lock } from "lucide-react";
import { BATCH_OPTIONS, type BatchOption } from "@/lib/batches";
import type { LockerStatus } from "@/lib/types";
import { addUnassignedMembership, addNookAccess } from "@/app/dashboard/members/actions";
import { allocateLocker } from "@/app/dashboard/lockers/actions";
import { DatePopover } from "@/components/ui/DatePopover";

const todayStr = () => new Date().toISOString().slice(0, 10);

const DURATION_OPTIONS = [
  { value: 1, label: "1 Month" },
  { value: 2, label: "2 Months" },
  { value: 3, label: "3 Months" },
  { value: 4, label: "4 Months" },
  { value: 6, label: "6 Months" },
] as const;

type TenureMode = "duration" | "custom";
type UnassignedLocation = "reading_commons" | "nook";
type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "other" | "upi_cash";
type LockerPaymentMethod = "cash" | "upi" | "cash_upi";
type LockerDuration = 1 | 3;

function addDaysToIsoDate(start: string, days: number) {
  const [year, month, day] = start.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonthsToDate(start: string, months: number) {
  const [year, month, day] = start.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  return date.toISOString().slice(0, 10);
}

export function AddUnassignedMemberModal({
  availableLockers = [],
  onClose,
  onAdded,
}: {
  availableLockers?: LockerStatus[];
  onClose: () => void;
  onAdded: () => void;
}) {
  // Step 1
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("+91");
  const [email, setEmail] = useState("");
  const [tenureMode, setTenureMode] = useState<TenureMode>("duration");
  const [duration, setDuration] = useState<1 | 2 | 3 | 4 | 6>(1);
  const [batch, setBatch] = useState<BatchOption>("24x7 Batch");
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState(addDaysToIsoDate(todayStr(), 30));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState(0);
  const [cashAmount, setCashAmount] = useState(0);
  const [upiAmount, setUpiAmount] = useState(0);
  const [unassignedLocation, setUnassignedLocation] = useState<UnassignedLocation>("reading_commons");
  const [remarks, setRemarks] = useState("");

  // Step 2: nook add-on
  const [wantsNook, setWantsNook] = useState<boolean | null>(null);
  const [nookPrice, setNookPrice] = useState(0);
  const [nookPaymentMethod, setNookPaymentMethod] = useState<LockerPaymentMethod>("cash");
  const [nookCashAmount, setNookCashAmount] = useState(0);
  const [nookUpiAmount, setNookUpiAmount] = useState(0);
  const [nookNotes, setNookNotes] = useState("");

  // Step 2: locker
  const [wantsLocker, setWantsLocker] = useState<boolean | null>(null);
  const [lockerId, setLockerId] = useState(availableLockers[0]?.locker_id ?? "");
  const [lockerStartDate, setLockerStartDate] = useState(todayStr());
  const [lockerDurationMode, setLockerDurationMode] = useState<"1" | "3" | "custom">("1");
  const [lockerEndDate, setLockerEndDate] = useState(addMonthsToDate(todayStr(), 1));
  const [lockerPrice, setLockerPrice] = useState(0);
  const [lockerPaymentMethod, setLockerPaymentMethod] = useState<LockerPaymentMethod>("cash");
  const [lockerCashAmount, setLockerCashAmount] = useState(0);
  const [lockerUpiAmount, setLockerUpiAmount] = useState(0);
  const [lockerNotes, setLockerNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function goToStep2(e: React.FormEvent) {
    e.preventDefault();
    if (tenureMode === "custom" && endDate <= startDate) { setError("End date must be after start date"); return; }
    if (paymentMethod === "upi_cash") {
      if (cashAmount <= 0 || upiAmount <= 0) { setError("Enter both cash and UPI amounts"); return; }
      if (cashAmount + upiAmount !== amount) { setError("Cash + UPI must match amount paid"); return; }
    }
    setError(null);
    setLockerStartDate(startDate);
    setLockerEndDate(addMonthsToDate(startDate, 1));
    setStep(2);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const nookIsOffered = unassignedLocation !== "nook";
    if (nookIsOffered && wantsNook === null) { setError("Choose Nook option"); return; }
    if (wantsNook && nookPaymentMethod === "cash_upi") {
      if (nookCashAmount <= 0 || nookUpiAmount <= 0) { setError("Enter both Nook cash and UPI amounts"); return; }
      if (nookCashAmount + nookUpiAmount !== nookPrice) { setError("Nook cash + UPI must match Nook price"); return; }
    }

    if (wantsLocker) {
      if (!lockerId) { setError("Select a locker"); return; }
      if (lockerDurationMode === "custom" && lockerEndDate <= lockerStartDate) { setError("Locker end date must be after start date"); return; }
      if (lockerPaymentMethod === "cash_upi") {
        if (lockerCashAmount <= 0 || lockerUpiAmount <= 0) { setError("Enter both locker cash and UPI amounts"); return; }
        if (lockerCashAmount + lockerUpiAmount !== lockerPrice) { setError("Locker cash + UPI must match locker price"); return; }
      }
    }

    setLoading(true);
    setError(null);

    let res;
    try {
      res = await addUnassignedMembership({
        fullName,
        phone,
        email: email || undefined,
        duration: tenureMode === "duration" ? duration : undefined,
        batch,
        startDate,
        endDate: tenureMode === "custom" ? endDate : undefined,
        amountPaid: amount,
        paymentMethod,
        cashAmount: paymentMethod === "upi_cash" ? cashAmount : undefined,
        upiAmount: paymentMethod === "upi_cash" ? upiAmount : undefined,
        remarks: remarks || undefined,
        unassignedLocation,
      });
    } finally {
      setLoading(false);
    }

    if (res?.error) { setError(res.error); return; }
    if (!res?.memberId) { onAdded(); return; }

    if (wantsNook && res.memberId && res.membershipId) {
      setLoading(true);
      const nookRes = await addNookAccess({
        membershipId: res.membershipId,
        memberId: res.memberId,
        startDate: startDate,
        endDate: res.membershipEndDate!,
        price: nookPrice,
        paymentMethod: nookPaymentMethod,
        cashAmount: nookPaymentMethod === "cash_upi" ? nookCashAmount : undefined,
        upiAmount: nookPaymentMethod === "cash_upi" ? nookUpiAmount : undefined,
        notes: nookNotes || undefined,
      });
      setLoading(false);
      if (nookRes?.error) { setError(`Member added, but Nook access failed: ${nookRes.error}`); return; }
    }

    if (wantsLocker && res.memberId) {
      setLoading(true);
      const lockerRes = await allocateLocker({
        lockerId,
        memberId: res.memberId,
        startDate: lockerStartDate,
        durationMonths: lockerDurationMode === "custom" ? null : (Number(lockerDurationMode) as LockerDuration),
        endDate: lockerDurationMode === "custom" ? lockerEndDate : undefined,
        price: lockerPrice,
        paymentMethod: lockerPaymentMethod,
        cashAmount: lockerPaymentMethod === "cash_upi" ? lockerCashAmount : undefined,
        upiAmount: lockerPaymentMethod === "cash_upi" ? lockerUpiAmount : undefined,
        notes: lockerNotes || undefined,
      });
      setLoading(false);
      if (lockerRes?.error) {
        setError(`Member added, but locker allocation failed: ${lockerRes.error}`);
        return;
      }
    }

    onAdded();
  }

  const inputCls = "w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30";
  const labelCls = "block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5";

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100vh-2rem)] w-[80vw] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-parchment shadow-2xl"
      >
        <div className="flex items-start justify-between px-6 pb-0 pt-6 sm:px-8">
          <div>
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-text/40">
              Unassigned membership · Step {step} of 2
            </span>
            <h2 className="font-display text-2xl text-ink-text mt-1">
              {step === 1 ? "Add member (no fixed seat)" : "Locker allocation"}
            </h2>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-ink-text/40 transition hover:bg-ink-text/5 hover:text-ink-text">
            <X size={20} />
          </button>
        </div>

        {step === 1 ? (
          <form onSubmit={goToStep2} className="mt-6 flex-1 space-y-4 overflow-y-auto px-6 pb-6 sm:px-8 sm:pb-8">
            <div>
              <label className={labelCls}>Member name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className={inputCls} />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Phone</label>
                <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91..." className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Email (optional)</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputCls} />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
              <label className={labelCls}>Membership range</label>
              <div className="flex flex-wrap gap-3">
                {(["duration", "custom"] as const).map((m) => (
                  <label key={m} className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name="tenureMode" value={m} checked={tenureMode === m} onChange={() => setTenureMode(m)} className="accent-brass" />
                    <span className="text-sm text-ink-text">{m === "duration" ? "By duration" : "Custom dates"}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
              <label className={labelCls}>Unassigned location</label>
              <div className="grid grid-cols-2 gap-2">
                {([{ value: "reading_commons", label: "Reading Commons" }, { value: "nook", label: "Nook" }] as const).map((opt) => (
                  <button key={opt.value} type="button" onClick={() => setUnassignedLocation(opt.value)}
                    className={`rounded-lg border px-3 py-2 text-sm transition ${unassignedLocation === opt.value ? "border-brass bg-brass/10 text-brass-soft" : "border-parchment-line bg-white/70 text-ink-text/70 hover:bg-ink-text/5"}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Start date</label>
                <DatePopover value={startDate} onChange={setStartDate} />
              </div>
              <div>
                <label className={labelCls}>{tenureMode === "duration" ? "Duration" : "End date"}</label>
                {tenureMode === "duration" ? (
                  <select value={duration} onChange={(e) => setDuration(Number(e.target.value) as 1 | 2 | 3 | 4 | 6)} className={inputCls}>
                    {DURATION_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                ) : (
                  <DatePopover value={endDate} onChange={setEndDate} min={startDate} />
                )}
              </div>
              <div>
                <label className={labelCls}>Batch</label>
                <select value={batch} onChange={(e) => setBatch(e.target.value as BatchOption)} className={inputCls}>
                  {BATCH_OPTIONS.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Amount paid (₹)</label>
                  <input type="text" inputMode="numeric" required value={amount === 0 ? "" : String(amount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Payment method</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className={inputCls}>
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="upi_cash">UPI + Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              {paymentMethod === "upi_cash" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Cash amount (₹)</label>
                    <input type="text" inputMode="numeric" required value={cashAmount === 0 ? "" : String(cashAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCashAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>UPI amount (₹)</label>
                    <input type="text" inputMode="numeric" required value={upiAmount === 0 ? "" : String(upiAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setUpiAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Remarks (optional)</label>
              <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Any notes about this membership…" rows={2} className={`${inputCls} resize-none`} />
            </div>

            {error && <p className="rounded-lg border border-terracotta/20 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}

            <motion.button type="submit" whileTap={{ scale: 0.98 }} className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink-text px-4 py-3 text-sm font-medium text-parchment transition hover:bg-ink">
              Next: locker option →
            </motion.button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 flex-1 space-y-4 overflow-y-auto px-6 pb-6 sm:px-8 sm:pb-8">
            <button type="button" onClick={() => { setStep(1); setError(null); }} className="inline-flex items-center gap-1 text-sm text-ink-text/50 hover:text-ink-text transition">
              <ChevronLeft size={15} /> Back to member details
            </button>

            {/* Nook add-on — only if main location is not already Nook */}
            {unassignedLocation !== "nook" && (
              <div className="space-y-2 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
                <label className={labelCls}>Add Nook access?</label>
                <p className="text-xs text-ink-text/50">Member can sit in both Reading Commons &amp; Nook for the same period.</p>
                <div className="grid grid-cols-2 gap-2">
                  {([{ value: true, label: "Yes, add Nook" }, { value: false, label: "No, skip" }] as const).map((opt) => (
                    <button key={String(opt.value)} type="button" onClick={() => setWantsNook(opt.value)}
                      className={`rounded-lg border px-3 py-2 text-sm transition ${wantsNook === opt.value ? opt.value ? "border-brass bg-brass/10 text-brass-soft" : "border-sage/40 bg-sage/10 text-sage" : "border-parchment-line bg-white/70 text-ink-text/70 hover:bg-ink-text/5"}`}>
                      {opt.label}
                    </button>
                  ))}
                </div>
                {wantsNook && (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>Nook price (₹)</label>
                        <input type="text" inputMode="numeric" value={nookPrice === 0 ? "" : String(nookPrice)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setNookPrice(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>Payment method</label>
                        <select value={nookPaymentMethod} onChange={(e) => setNookPaymentMethod(e.target.value as LockerPaymentMethod)} className={inputCls}>
                          <option value="cash">Cash</option>
                          <option value="upi">UPI</option>
                          <option value="cash_upi">Cash + UPI</option>
                        </select>
                      </div>
                    </div>
                    {nookPaymentMethod === "cash_upi" && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className={labelCls}>Cash (₹)</label>
                          <input type="text" inputMode="numeric" value={nookCashAmount === 0 ? "" : String(nookCashAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setNookCashAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                        </div>
                        <div>
                          <label className={labelCls}>UPI (₹)</label>
                          <input type="text" inputMode="numeric" value={nookUpiAmount === 0 ? "" : String(nookUpiAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setNookUpiAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                        </div>
                      </div>
                    )}
                    <div>
                      <label className={labelCls}>Notes (optional)</label>
                      <input type="text" value={nookNotes} onChange={(e) => setNookNotes(e.target.value)} placeholder="Any notes…" className={inputCls} />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
              <label className={labelCls}>Does this member want a locker?</label>
              <div className="grid grid-cols-2 gap-2">
                {([{ value: true, label: availableLockers.length === 0 ? "Yes (none available)" : "Yes, allocate locker" }, { value: false, label: "No, skip" }] as const).map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    disabled={opt.value && availableLockers.length === 0}
                    onClick={() => setWantsLocker(opt.value)}
                    className={`rounded-lg border px-3 py-2 text-sm transition ${
                      wantsLocker === opt.value
                        ? opt.value ? "border-brass bg-brass/10 text-brass-soft" : "border-sage/40 bg-sage/10 text-sage"
                        : "border-parchment-line bg-white/70 text-ink-text/70 hover:bg-ink-text/5 disabled:opacity-40 disabled:cursor-not-allowed"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {wantsLocker && (
              <>
                <div>
                  <label className={labelCls}><Lock size={12} className="inline mr-1" />Locker</label>
                  <select value={lockerId} onChange={(e) => setLockerId(e.target.value)} className={inputCls}>
                    {availableLockers.map((l) => (
                      <option key={l.locker_id} value={l.locker_id}>{l.locker_code}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Locker start date</label>
                    <DatePopover value={lockerStartDate} onChange={(d) => { setLockerStartDate(d); if (lockerDurationMode !== "custom") setLockerEndDate(addMonthsToDate(d, Number(lockerDurationMode))); }} />
                  </div>
                  <div>
                    <label className={labelCls}>Duration</label>
                    <select value={lockerDurationMode} onChange={(e) => { const v = e.target.value as "1" | "3" | "custom"; setLockerDurationMode(v); if (v !== "custom") setLockerEndDate(addMonthsToDate(lockerStartDate, Number(v))); }} className={inputCls}>
                      <option value="1">1 Month</option>
                      <option value="3">3 Months</option>
                      <option value="custom">Custom</option>
                    </select>
                  </div>
                </div>

                {lockerDurationMode === "custom" && (
                  <div>
                    <label className={labelCls}>Locker end date</label>
                    <DatePopover value={lockerEndDate} onChange={setLockerEndDate} min={lockerStartDate} />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Locker price (₹)</label>
                    <input type="text" inputMode="numeric" value={lockerPrice === 0 ? "" : String(lockerPrice)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setLockerPrice(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls}>Payment method</label>
                    <select value={lockerPaymentMethod} onChange={(e) => setLockerPaymentMethod(e.target.value as LockerPaymentMethod)} className={inputCls}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="cash_upi">Cash + UPI</option>
                    </select>
                  </div>
                </div>

                {lockerPaymentMethod === "cash_upi" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Cash amount (₹)</label>
                      <input type="text" inputMode="numeric" value={lockerCashAmount === 0 ? "" : String(lockerCashAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setLockerCashAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>UPI amount (₹)</label>
                      <input type="text" inputMode="numeric" value={lockerUpiAmount === 0 ? "" : String(lockerUpiAmount)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setLockerUpiAmount(v ? Number(v) : 0); }} placeholder="0" className={inputCls} />
                    </div>
                  </div>
                )}

                <div>
                  <label className={labelCls}>Locker notes (optional)</label>
                  <textarea value={lockerNotes} onChange={(e) => setLockerNotes(e.target.value)} placeholder="Any notes about the locker…" rows={2} className={`${inputCls} resize-none`} />
                </div>
              </>
            )}

            {error && <p className="rounded-lg border border-terracotta/20 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}

            <motion.button
              type="submit"
              disabled={loading || wantsLocker === null || (unassignedLocation !== "nook" && wantsNook === null)}
              whileTap={{ scale: 0.98 }}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink-text px-4 py-3 text-sm font-medium text-parchment transition hover:bg-ink disabled:opacity-50"
            >
              {loading && <Loader2 size={16} className="animate-spin" />}
              {loading ? "Saving…" : [wantsNook && "Nook", wantsLocker && "locker"].filter(Boolean).length > 0 ? `Add member + ${[wantsNook && "Nook", wantsLocker && "locker"].filter(Boolean).join(" + ")}` : "Add unassigned member"}
            </motion.button>
          </form>
        )}
      </motion.div>
    </>
  );
}
