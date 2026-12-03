"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { X, Loader2, AlertTriangle } from "lucide-react";
import { renewMembership } from "@/app/dashboard/seats/actions";
import { BATCH_OPTIONS, type BatchOption } from "@/lib/batches";
import { DatePopover } from "@/components/ui/DatePopover";
import type { SeatStatus } from "@/lib/types";

const DURATION_OPTIONS = [
  { value: 1, label: "1 Month" },
  { value: 2, label: "2 Months" },
  { value: 3, label: "3 Months" },
  { value: 4, label: "4 Months" },
  { value: 6, label: "6 Months" },
] as const;

const todayStr = () => new Date().toISOString().slice(0, 10);

type RenewalMode = "duration" | "custom";

function addDaysToIsoDate(start: string, days: number) {
  const [year, month, day] = start.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "other" | "upi_cash";

export function RenewMembershipModal({
  membership,
  availableSeats,
  onClose,
  onRenewed,
}: {
  membership: { membership_id: string; full_name: string; end_date: string; batch: BatchOption | null };
  availableSeats: SeatStatus[];
  onClose: () => void;
  onRenewed: () => void;
}) {
  const today = todayStr();
  const [duration, setDuration] = useState<1 | 2 | 3 | 4 | 6>(1);
  const [amount, setAmount] = useState(0);
  const [batch, setBatch] = useState<BatchOption>(membership.batch ?? "24x7 Batch");
  const [renewalMode, setRenewalMode] = useState<RenewalMode>("duration");
  const [startFrom, setStartFrom] = useState<"today" | "end_date">("today");
  const [customStartDate, setCustomStartDate] = useState(today);
  const [customEndDate, setCustomEndDate] = useState(addDaysToIsoDate(today, 30));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [cashAmount, setCashAmount] = useState(0);
  const [upiAmount, setUpiAmount] = useState(0);
  const [remarks, setRemarks] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seatConflict, setSeatConflict] = useState(false);
  const [conflictOldSeatCode, setConflictOldSeatCode] = useState("");
  const [selectedNewSeatId, setSelectedNewSeatId] = useState(availableSeats[0]?.seat_id ?? "");

  const endDateFormatted = new Date(membership.end_date).toLocaleDateString(
    "en-IN",
    { day: "2-digit", month: "short", year: "numeric" }
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (paymentMethod === "upi_cash") {
      if (cashAmount <= 0 || upiAmount <= 0) {
        setError("Enter both cash and UPI amounts");
        return;
      }
      if (cashAmount + upiAmount !== amount) {
        setError("Cash + UPI must match amount paid");
        return;
      }
    }

    if (renewalMode === "custom" && customEndDate <= customStartDate) {
      setError("End date must be after start date");
      return;
    }

    setLoading(true);
    setError(null);

    let res;
    try {
      res = await renewMembership({
        membershipId: membership.membership_id,
        amount,
        duration: renewalMode === "duration" ? duration : undefined,
        startFrom: renewalMode === "duration" ? startFrom : undefined,
        customStartDate: renewalMode === "custom" ? customStartDate : undefined,
        customEndDate: renewalMode === "custom" ? customEndDate : undefined,
        batch,
        paymentMethod,
        cashAmount: paymentMethod === "upi_cash" ? cashAmount : undefined,
        upiAmount: paymentMethod === "upi_cash" ? upiAmount : undefined,
        remarks: remarks || undefined,
        newSeatId: seatConflict ? selectedNewSeatId : undefined,
      });
    } finally {
      setLoading(false);
    }

    if (res && "seatConflict" in res && res.seatConflict) {
      setSeatConflict(true);
      setConflictOldSeatCode(res.oldSeatCode ?? "");
      return;
    }

    if (res?.error) {
      setError(res.error);
      return;
    }

    onRenewed();
  }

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
        className="fixed left-1/2 top-1/2 z-[70] w-[92%] max-w-lg -translate-x-1/2 -translate-y-1/2 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-parchment p-6 shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-text/40">
              Renew membership
            </span>
            <h2 className="font-display text-2xl text-ink-text mt-1">
              {membership.full_name}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-ink-text/40 transition hover:bg-ink-text/5 hover:text-ink-text"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-2 rounded-lg border border-parchment-line/80 bg-white/50 p-3">
            <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50">
              Membership range
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="renewalMode"
                  value="duration"
                  checked={renewalMode === "duration"}
                  onChange={() => setRenewalMode("duration")}
                  className="accent-brass"
                />
                <span className="text-sm text-ink-text">By duration</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="renewalMode"
                  value="custom"
                  checked={renewalMode === "custom"}
                  onChange={() => setRenewalMode("custom")}
                  className="accent-brass"
                />
                <span className="text-sm text-ink-text">Custom dates</span>
              </label>
            </div>
          </div>

          {renewalMode === "duration" ? (
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-2">
              Start from
            </label>
            <div className="flex gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="startFrom"
                  value="today"
                  checked={startFrom === "today"}
                  onChange={() => setStartFrom("today")}
                  className="accent-brass"
                />
                <span className="text-sm text-ink-text">Today</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="startFrom"
                  value="end_date"
                  checked={startFrom === "end_date"}
                  onChange={() => setStartFrom("end_date")}
                  className="accent-brass"
                />
                <span className="text-sm text-ink-text">
                  Current end date ({endDateFormatted})
                </span>
              </label>
            </div>
          </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                  Start date
                </label>
                <DatePopover value={customStartDate} onChange={setCustomStartDate} />
              </div>
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                  End date
                </label>
                <DatePopover value={customEndDate} onChange={setCustomEndDate} min={customStartDate} />
              </div>
            </div>
          )}

          <div className={`grid gap-3 ${renewalMode === "duration" ? "grid-cols-2" : "grid-cols-1"}`}>
            {renewalMode === "duration" && (
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                  Duration
                </label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value) as 1 | 2 | 3 | 4 | 6)}
                  className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                Batch
              </label>
              <select
                value={batch}
                onChange={(e) => setBatch(e.target.value as BatchOption)}
                className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
              >
                {BATCH_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
              Amount paid (₹)
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              value={amount === 0 ? "" : String(amount)}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "");
                setAmount(v ? Number(v) : 0);
              }}
              placeholder="0"
              className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
            />
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
              Payment method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="upi_cash">UPI + Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="other">Other</option>
            </select>
          </div>

          {paymentMethod === "upi_cash" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                  Cash amount (₹)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={cashAmount === 0 ? "" : String(cashAmount)}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "");
                    setCashAmount(v ? Number(v) : 0);
                  }}
                  placeholder="0"
                  className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                />
              </div>
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
                  UPI amount (₹)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={upiAmount === 0 ? "" : String(upiAmount)}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "");
                    setUpiAmount(v ? Number(v) : 0);
                  }}
                  placeholder="0"
                  className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-ink-text/50 mb-1.5">
              Remarks (optional)
            </label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Any notes about this membership…"
              rows={2}
              className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2.5 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30 resize-none"
            />
          </div>

          {seatConflict && (
            <div className="rounded-lg border border-terracotta/30 bg-terracotta/10 p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium text-terracotta">
                <AlertTriangle size={15} />
                Seat {conflictOldSeatCode} is already occupied
              </div>
              <p className="text-xs text-ink-text/60">Pick an available seat to continue renewal:</p>
              {availableSeats.length === 0 ? (
                <p className="text-xs text-terracotta">No seats available right now.</p>
              ) : (
                <select
                  value={selectedNewSeatId}
                  onChange={(e) => setSelectedNewSeatId(e.target.value)}
                  className="w-full rounded-lg border border-parchment-line bg-white/70 px-3 py-2 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
                >
                  {availableSeats.map((seat) => (
                    <option key={seat.seat_id} value={seat.seat_id}>
                      {seat.seat_code} · {seat.zone}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-terracotta/20 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
              {error}
            </p>
          )}

          <motion.button
            type="submit"
            disabled={loading || (seatConflict && availableSeats.length === 0)}
            whileTap={{ scale: 0.98 }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink-text px-4 py-3 text-sm font-medium text-parchment transition hover:bg-ink disabled:opacity-50"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {loading ? "Renewing…" : seatConflict ? "Confirm with new seat" : "Confirm renewal"}
          </motion.button>
        </form>
      </motion.div>
    </>
  );
}
