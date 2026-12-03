"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Search, MessageCircle, Phone, Ticket, Trash2, RefreshCw, Eye, ArrowLeftRight, UserPlus, LogOut, MoreVertical } from "lucide-react";
import type { MembershipRow, DailyPassRow, SeatStatus, LockerStatus } from "@/lib/types";
import { sendManualReminder, unassignSeatFromMembership } from "@/app/dashboard/seats/actions";
import { deleteDailyPass } from "@/app/dashboard/members/actions";
import Link from "next/link";
import { AddDailyPassModal } from "@/components/members/AddDailyPassModal";
import { RenewMembershipModal } from "@/components/members/RenewMembershipModal";
import { ChangeSeatModal } from "@/components/seats/ChangeSeatModal";
import { AddUnassignedMemberModal } from "@/components/members/AddUnassignedMemberModal";

const FILTERS = ["All", "Active", "Paused", "Renewal due", "Expired", "Unassigned", "Daily Pass"] as const;
type Filter = (typeof FILTERS)[number];

function unassignedLocationLabel(location: MembershipRow["unassigned_location"]) {
  return location === "nook" ? "Nook" : "Reading Commons";
}

type DisplayRow =
  | { kind: "membership"; data: MembershipRow }
  | { kind: "daily_pass"; data: DailyPassRow };

function membershipStatusPill(row: MembershipRow) {
  if (row.status === "paused") {
    return { label: "Paused", className: "bg-brass/15 text-brass-soft" };
  }
  if (row.status === "cancelled") {
    return { label: "Cancelled", className: "bg-ink-text/10 text-ink-text/50" };
  }
  if (row.days_until_expiry < 0) {
    return { label: "Overdue", className: "bg-terracotta/15 text-terracotta" };
  }
  if (row.days_until_expiry <= 3) {
    return { label: "Renewal due", className: "bg-brass/15 text-brass-soft" };
  }
  return { label: "Active", className: "bg-sage/15 text-sage" };
}

function daysChip(row: MembershipRow): { label: string; className: string } | null {
  if (row.status === "paused") {
    const elapsed = row.paused_at
      ? Math.round((Date.now() - new Date(row.paused_at).getTime()) / 86400000)
      : 0;
    return { label: `${elapsed}d paused`, className: "bg-ink-text/5 text-ink-text/40" };
  }
  if (row.status !== "active") return null;
  const d = row.days_until_expiry;
  if (d < 0) return { label: `${Math.abs(d)}d overdue`, className: "bg-terracotta/10 text-terracotta" };
  if (d <= 3) return { label: `${d}d left`, className: "bg-terracotta/15 text-terracotta" };
  if (d <= 7) return { label: `${d}d left`, className: "bg-amber-50 text-amber-600" };
  if (d <= 15) return { label: `${d}d left`, className: "bg-brass/10 text-brass-soft" };
  return { label: `${d}d left`, className: "bg-sage/10 text-sage" };
}

export function MembersTable({
  rows,
  dailyPasses,
  allSeats,
  availableLockers = [],
  initialFilter,
}: {
  rows: MembershipRow[];
  dailyPasses: DailyPassRow[];
  allSeats: SeatStatus[];
  availableLockers?: LockerStatus[];
  initialFilter?: string;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(
    () => (FILTERS.includes(initialFilter as Filter) ? (initialFilter as Filter) : "All"),
  );

  function setFilterAndSync(f: Filter) {
    setFilter(f);
    const params = f === "All" ? "" : `?filter=${encodeURIComponent(f)}`;
    window.history.replaceState(null, "", `/dashboard/members${params}`);
  }
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [unassigningId, setUnassigningId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [showUnassignedModal, setShowUnassignedModal] = useState(false);
  const [renewTarget, setRenewTarget] = useState<MembershipRow | null>(null);
  const [changeSeatTarget, setChangeSeatTarget] = useState<MembershipRow | null>(null);
  const [openMenuMembershipId, setOpenMenuMembershipId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; right: number } | null>(null);
  const [menuTargetRow, setMenuTargetRow] = useState<MembershipRow | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenuMembershipId) return;
    function onMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuMembershipId(null);
        setMenuPosition(null);
        setMenuTargetRow(null);
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [openMenuMembershipId]);

  function openMenu(row: MembershipRow, e: React.MouseEvent<HTMLButtonElement>) {
    if (openMenuMembershipId === row.membership_id) {
      setOpenMenuMembershipId(null);
      setMenuPosition(null);
      setMenuTargetRow(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 210;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= menuHeight
      ? rect.bottom + 4
      : rect.top - menuHeight - 4;
    setMenuPosition({ top, right: window.innerWidth - rect.right });
    setOpenMenuMembershipId(row.membership_id);
    setMenuTargetRow(row);
  }

  const availableSeats = useMemo(
    () =>
      allSeats
        .filter((seat) => seat.is_active && seat.occupancy_status === "available")
        .sort((a, b) => a.seat_code.localeCompare(b.seat_code)),
    [allSeats],
  );

  async function handleDeletePass(id: string) {
    setDeletingId(id);
    await deleteDailyPass(id);
    setDeletingId(null);
  }

  async function handleRemind(membershipId: string) {
    setSendingId(membershipId);
    await sendManualReminder(membershipId);
    setSendingId(null);
  }

  async function handleUnassign(membershipId: string) {
    setUnassigningId(membershipId);
    await unassignSeatFromMembership({ membershipId });
    setUnassigningId(null);
  }

  const filtered = useMemo<DisplayRow[]>(() => {
    const allRows: DisplayRow[] = [
      ...rows.map((r) => ({ kind: "membership" as const, data: r })),
      ...dailyPasses.map((r) => ({ kind: "daily_pass" as const, data: r })),
    ];

    const result = allRows.filter((row) => {
      const name = row.data.full_name;
      const phone = row.data.phone;
      const seatCode = row.kind === "membership" ? row.data.seat_code : "";

      const matchesQuery =
        query.trim() === "" ||
        name.toLowerCase().includes(query.toLowerCase()) ||
        phone.includes(query) ||
        seatCode.toLowerCase().includes(query.toLowerCase());

      if (!matchesQuery) return false;

      if (filter === "All") return true;
      if (filter === "Daily Pass") return row.kind === "daily_pass";
      if (row.kind === "daily_pass") return false;

      const r = row.data;
      if (filter === "Unassigned") return r.is_unassigned;
      if (filter === "Paused") return r.status === "paused";
      if (filter === "Active") return r.status === "active" && r.days_until_expiry > 3;
      if (filter === "Renewal due")
        return r.status === "active" && r.days_until_expiry >= 0 && r.days_until_expiry <= 3;
      if (filter === "Expired") return (r.status !== "active" && r.status !== "paused") || r.days_until_expiry < 0;
      return true;
    });

    if (filter === "Expired") {
      result.sort((a, b) => {
        const dA = a.kind === "membership" ? a.data.days_until_expiry : 0;
        const dB = b.kind === "membership" ? b.data.days_until_expiry : 0;
        return dB - dA;
      });
    }

    return result;
  }, [rows, dailyPasses, query, filter]);

  return (
    <>
      <div className="rounded-2xl border border-ink-line/10 bg-white/60 p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-text/30" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, phone, or seat…"
              className="w-full rounded-lg border border-parchment-line bg-white/70 py-2.5 pl-9 pr-3 text-sm text-ink-text outline-none focus:border-brass focus:ring-2 focus:ring-brass/30"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex gap-1 overflow-x-auto rounded-lg bg-ink-text/5 p-1">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFilterAndSync(f)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    filter === f
                      ? "bg-white text-ink-text shadow-sm"
                      : "text-ink-text/50 hover:text-ink-text"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <button
              onClick={() => setShowUnassignedModal(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-ink-line/20 bg-white/70 px-3 py-2 text-xs font-medium text-ink-text transition hover:border-brass hover:text-brass-soft"
            >
              <UserPlus size={13} />
              Add Unassigned Member
            </button>

            <button
              onClick={() => setShowModal(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-ink-text px-3 py-2 text-xs font-medium text-parchment transition hover:bg-ink"
            >
              <Ticket size={13} />
             Add Daily Pass Member
            </button>
          </div>
        </div>

        <div className="relative overflow-x-auto overflow-y-visible">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-parchment-line text-xs uppercase tracking-wider text-ink-text/40">
                <th className="py-3 font-mono">Member</th>
                <th className="py-3 font-mono">Seat</th>
                <th className="py-3 font-mono">Duration</th>
                <th className="py-3 font-mono">Start</th>
                <th className="py-3 font-mono">End</th>
                <th className="py-3 font-mono">Status</th>
                <th className="py-3 font-mono text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => {
                if (row.kind === "daily_pass") {
                  const dp = row.data;
                  const paymentLabel =
                    dp.payment_method === "cash_upi"
                      ? `Cash + UPI`
                      : dp.payment_method === "cash"
                      ? "Cash"
                      : "UPI";
                  return (
                    <motion.tr
                      key={`dp-${dp.id}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.25, delay: Math.min(i * 0.02, 0.4) }}
                      className="border-b border-parchment-line/60 last:border-0"
                    >
                      <td className="py-3">
                        <p className="font-medium text-ink-text">{dp.full_name}</p>
                        <p className="flex items-center gap-1.5 text-xs text-ink-text/45">
                          <Phone size={11} />
                          {dp.phone}
                        </p>
                      </td>
                      <td className="py-3">
                        <span className="rounded-md bg-ink-text/5 px-2 py-1 font-mono text-xs text-ink-text/40">
                          —
                        </span>
                      </td>
                      <td className="py-3 text-ink-text/70">
                        Daily Pass — {paymentLabel} — ₹{dp.amount.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 text-ink-text/70">
                        {new Date(dp.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                      </td>
                      <td className="py-3 text-ink-text/70">
                        {new Date(dp.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3">
                        <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-600">
                          Daily Pass
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => handleDeletePass(dp.id)}
                          disabled={deletingId === dp.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-terracotta/30 px-2.5 py-1.5 text-xs font-medium text-terracotta transition hover:bg-terracotta/10 disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                          {deletingId === dp.id ? "Removing…" : "Remove"}
                        </button>
                      </td>
                    </motion.tr>
                  );
                }

                const row_ = row.data;
                const pill = membershipStatusPill(row_);
                const chip = daysChip(row_);
                const canChangeSeat = row_.status === "active" && availableSeats.length > 0;
                const canUnassignSeat = row_.status === "active" && !row_.is_unassigned;
                const changeSeatDisabledReason =
                  row_.status === "paused"
                    ? "Resume membership before changing seat"
                    : row_.status !== "active"
                    ? "Only active memberships can change seats"
                    : "No unassigned seats available";
                const seatLabel = row_.is_unassigned
                  ? `No seat assigned · ${unassignedLocationLabel(row_.unassigned_location)}`
                  : `Seat No. ${row_.seat_code}`;
                return (
                  <motion.tr
                    key={row_.membership_id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25, delay: Math.min(i * 0.02, 0.4) }}
                    className="border-b border-parchment-line/60 last:border-0"
                  >
                    <td className="py-3">
                      <Link
                        href={`/dashboard/members/${row_.member_id}${filter !== "All" ? `?from=${encodeURIComponent(filter)}` : ""}`}
                        className="font-medium text-ink-text hover:underline"
                      >
                        {row_.full_name}
                      </Link>
                      <p className="flex items-center gap-1.5 text-xs text-ink-text/45">
                        <Phone size={11} />
                        {row_.phone}
                      </p>
                    </td>
                    <td className="py-3">
                      <span className={`rounded-md px-2 py-1 font-mono text-xs ${row_.is_unassigned ? "bg-brass/10 text-brass-soft" : "bg-ink-text/5 text-ink-text/70"}`}>
                        {seatLabel}
                      </span>
                    </td>
                    <td className="py-3 text-ink-text/70">
                      {row_.duration_months === 1 ? "1 Month" : `${row_.duration_months} Months`}
                    </td>
                    <td className="py-3 text-ink-text/70">
                      {new Date(row_.start_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                    </td>
                    <td className="py-3 text-ink-text/70">
                      {new Date(row_.end_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${pill.className}`}>
                          {pill.label}
                        </span>
                        {chip && (
                          <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${chip.className}`}>
                            {chip.label}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={(e) => openMenu(row_, e)}
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-md border transition ${
                          openMenuMembershipId === row_.membership_id
                            ? "border-brass/40 bg-brass/10 text-brass-soft"
                            : "border-ink-line/25 text-ink-text/70 hover:bg-ink-text/5"
                        }`}
                        aria-label="Open member actions"
                        title="More actions"
                      >
                        <MoreVertical size={16} />
                      </button>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <p className="py-10 text-center text-sm text-ink-text/40">No members match your search.</p>
          )}
        </div>
      </div>

      {openMenuMembershipId && menuPosition && menuTargetRow &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[300] w-44 overflow-hidden rounded-lg border border-parchment-line bg-white shadow-xl"
            style={{ top: menuPosition.top, right: menuPosition.right }}
          >
            {(() => {
              const r = menuTargetRow;
              const canCS = r.status === "active" && availableSeats.length > 0;
              const canUA = r.status === "active" && !r.is_unassigned;
              const changeSeatDisabled = r.status !== "active"
                ? "Only active memberships can change seats"
                : "No available seats";
              return (
                <>
                  <Link
                    href={`/dashboard/members/${r.member_id}${filter !== "All" ? `?from=${encodeURIComponent(filter)}` : ""}`}
                    onClick={() => { setOpenMenuMembershipId(null); setMenuPosition(null); setMenuTargetRow(null); }}
                    className="flex w-full items-center gap-2 border-b border-parchment-line/60 px-3 py-2 text-left text-xs text-ink-text/75 transition hover:bg-ink-text/5"
                  >
                    <Eye size={13} /> View
                  </Link>
                  <button
                    onClick={() => { setRenewTarget(r); setOpenMenuMembershipId(null); setMenuPosition(null); setMenuTargetRow(null); }}
                    className="flex w-full items-center gap-2 border-b border-parchment-line/60 px-3 py-2 text-left text-xs font-semibold text-brass transition hover:bg-brass/15"
                  >
                    <RefreshCw size={13} /> Renew
                  </button>
                  <button
                    onClick={() => { if (!canCS) return; setChangeSeatTarget(r); setOpenMenuMembershipId(null); setMenuPosition(null); setMenuTargetRow(null); }}
                    disabled={!canCS}
                    title={canCS ? "Change this member's seat" : changeSeatDisabled}
                    className="flex w-full items-center gap-2 border-b border-parchment-line/60 px-3 py-2 text-left text-xs text-ink-text/75 transition hover:bg-ink-text/5 disabled:opacity-50"
                  >
                    <ArrowLeftRight size={13} /> {r.is_unassigned ? "Assign Seat" : "Change Seat"}
                  </button>
                  {!r.is_unassigned && (
                    <button
                      onClick={() => { handleUnassign(r.membership_id); setOpenMenuMembershipId(null); setMenuPosition(null); setMenuTargetRow(null); }}
                      disabled={!canUA || unassigningId === r.membership_id}
                      title={canUA ? "Remove seat and keep membership active" : "Only active memberships can be unassigned"}
                      className="flex w-full items-center gap-2 border-b border-parchment-line/60 px-3 py-2 text-left text-xs text-terracotta transition hover:bg-terracotta/10 disabled:opacity-50"
                    >
                      <LogOut size={13} /> {unassigningId === r.membership_id ? "Unassigning…" : "Unassign Seat"}
                    </button>
                  )}
                  <button
                    onClick={() => { handleRemind(r.membership_id); setOpenMenuMembershipId(null); setMenuPosition(null); setMenuTargetRow(null); }}
                    disabled={sendingId === r.membership_id}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-sage transition hover:bg-sage/10 disabled:opacity-50"
                  >
                    <MessageCircle size={13} /> {sendingId === r.membership_id ? "Sending…" : "Remind"}
                  </button>
                </>
              );
            })()}
          </div>,
          document.body
        )
      }

      <AnimatePresence>
        {showModal && (
          <AddDailyPassModal
            onClose={() => setShowModal(false)}
            onAdded={() => setShowModal(false)}
          />
        )}
        {showUnassignedModal && (
          <AddUnassignedMemberModal
            availableLockers={availableLockers}
            onClose={() => setShowUnassignedModal(false)}
            onAdded={() => setShowUnassignedModal(false)}
          />
        )}
        {renewTarget && (
          <RenewMembershipModal
            membership={renewTarget}
            availableSeats={availableSeats}
            onClose={() => setRenewTarget(null)}
            onRenewed={() => setRenewTarget(null)}
          />
        )}
        {changeSeatTarget && (
          <ChangeSeatModal
            membershipId={changeSeatTarget.membership_id}
            currentSeatCode={changeSeatTarget.seat_code}
            availableSeats={availableSeats}
            onClose={() => setChangeSeatTarget(null)}
            onChanged={() => setChangeSeatTarget(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
