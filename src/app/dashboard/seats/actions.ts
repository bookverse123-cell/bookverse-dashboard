"use server";

import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/data";
import { isBatchOption, type BatchOption } from "@/lib/batches";
import { revalidatePath } from "next/cache";

export type AssignSeatInput = {
  seatId: string;
  fullName: string;
  phone: string;
  email?: string;
  duration?: 1 | 2 | 3 | 4 | 6;
  startDate: string;
  endDate?: string;
  amountPaid: number;
  batch: BatchOption;
  paymentMethod: "cash" | "upi" | "card" | "bank_transfer" | "other" | "upi_cash";
  cashAmount?: number;
  upiAmount?: number;
  remarks?: string;
};

const PAYMENT_METHODS = new Set(["cash", "upi", "card", "bank_transfer", "other", "upi_cash"]);

function addDaysToIsoDate(startDate: string, days: number) {
  const [year, month, day] = startDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizePaymentDetails(input: {
  amount: number;
  paymentMethod: string;
  cashAmount?: number;
  upiAmount?: number;
}) {
  if (!PAYMENT_METHODS.has(input.paymentMethod)) {
    return { error: "Invalid payment method" };
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { error: "Amount paid must be greater than zero" };
  }

  if (input.paymentMethod !== "upi_cash") {
    return {
      payment: {
        amount: input.amount,
        method: input.paymentMethod,
        cash_amount: null as number | null,
        upi_amount: null as number | null,
      },
    };
  }

  const cashAmount = Number(input.cashAmount ?? 0);
  const upiAmount = Number(input.upiAmount ?? 0);

  if (!Number.isFinite(cashAmount) || !Number.isFinite(upiAmount)) {
    return { error: "Enter valid split amounts for UPI and cash" };
  }

  if (cashAmount <= 0 || upiAmount <= 0) {
    return { error: "UPI + Cash requires both cash and UPI amounts" };
  }

  const total = Number((cashAmount + upiAmount).toFixed(2));
  const expected = Number(input.amount.toFixed(2));
  if (total !== expected) {
    return { error: "Cash + UPI must exactly match amount paid" };
  }

  return {
    payment: {
      amount: expected,
      method: input.paymentMethod,
      cash_amount: cashAmount,
      upi_amount: upiAmount,
    },
  };
}

function revalidateAll() {
  revalidatePath("/dashboard/seats");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/members");
  revalidatePath("/dashboard/finance");
}

function revalidateMemberPage(memberId: string) {
  revalidatePath(`/dashboard/members/${memberId}`);
}

export async function assignSeat(input: AssignSeatInput) {
  if (!isSupabaseConfigured()) {
    return {
      error: "Connect Supabase first (see README) — demo data is read-only.",
    };
  }

  if (!isBatchOption(input.batch)) {
    return { error: "Invalid batch selected" };
  }

  const paymentDetails = normalizePaymentDetails({
    amount: input.amountPaid,
    paymentMethod: input.paymentMethod,
    cashAmount: input.cashAmount,
    upiAmount: input.upiAmount,
  });
  if (paymentDetails.error) return { error: paymentDetails.error };
  const payment = paymentDetails.payment;
  if (!payment) return { error: "Failed to normalize payment details" };

  const supabase = await createClient();

  // find or create member by phone
  let memberId: string;
  const { data: existingMember } = await supabase
    .from("members")
    .select("id")
    .eq("phone", input.phone)
    .maybeSingle();

  if (existingMember) {
    memberId = existingMember.id;
  } else {
    const { data: newMember, error: memberError } = await supabase
      .from("members")
      .insert({
        full_name: input.fullName,
        phone: input.phone,
        email: input.email || null,
      })
      .select("id")
      .single();

    if (memberError || !newMember) {
      return { error: memberError?.message ?? "Failed to create member" };
    }
    memberId = newMember.id;
  }

  let endDate = input.endDate;
  if (endDate) {
    if (endDate <= input.startDate) {
      return { error: "End date must be after start date" };
    }
  } else {
    if (!input.duration) {
      return { error: "Duration is required" };
    }
    endDate = addDaysToIsoDate(input.startDate, input.duration * 30);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("memberships")
    .insert({
      member_id: memberId,
      seat_id: input.seatId,
      start_date: input.startDate,
      end_date: endDate,
      amount_paid: input.amountPaid,
      batch: input.batch,
      status: "active",
      remarks: input.remarks ?? null,
    })
    .select("id")
    .single();

  if (membershipError || !membership) {
    return {
      error:
        membershipError?.message ??
        "Failed to create membership (the seat may already be occupied)",
    };
  }

  const { error: paymentError } = await supabase.from("payments").insert({
    membership_id: membership.id,
    amount: payment.amount,
    payment_date: input.startDate,
    method: payment.method,
    cash_amount: payment.cash_amount,
    upi_amount: payment.upi_amount,
  });
  if (paymentError) return { error: paymentError.message };

  revalidateAll();
  return { success: true, memberId, membershipId: membership.id, membershipEndDate: endDate };
}

export async function endMembership(membershipId: string) {
  if (!isSupabaseConfigured()) {
    return {
      error:
        "Connect Supabase first (see README) — demo data is read-only.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("memberships")
    .update({ status: "cancelled" })
    .eq("id", membershipId);

  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export type RenewInput = {
  membershipId: string;
  amount: number;
  duration?: 1 | 2 | 3 | 4 | 6;
  startFrom?: "today" | "end_date";
  customStartDate?: string;
  customEndDate?: string;
  batch: BatchOption;
  paymentMethod: "cash" | "upi" | "card" | "bank_transfer" | "other" | "upi_cash";
  cashAmount?: number;
  upiAmount?: number;
  remarks?: string;
  newSeatId?: string;
};

export async function renewMembership(input: RenewInput) {
  if (!isSupabaseConfigured()) {
    return { error: "Connect Supabase first — demo data is read-only." };
  }

  if (!isBatchOption(input.batch)) {
    return { error: "Invalid batch selected" };
  }

  const paymentDetails = normalizePaymentDetails({
    amount: input.amount,
    paymentMethod: input.paymentMethod,
    cashAmount: input.cashAmount,
    upiAmount: input.upiAmount,
  });
  if (paymentDetails.error) return { error: paymentDetails.error };
  const payment = paymentDetails.payment;
  if (!payment) return { error: "Failed to normalize payment details" };

  const supabase = await createClient();

  const { data: current, error: fetchError } = await supabase
    .from("memberships")
    .select("id, member_id, seat_id, end_date, status")
    .eq("id", input.membershipId)
    .single();

  if (fetchError || !current) {
    return { error: "Membership not found" };
  }

  // Resolve which seat_id the new membership should get
  let resolvedSeatId = current.seat_id;

  if (input.newSeatId) {
    const { data: chosenSeat } = await supabase
      .from("seat_status")
      .select("seat_id, is_active, occupancy_status")
      .eq("seat_id", input.newSeatId)
      .maybeSingle();
    if (!chosenSeat || !chosenSeat.is_active) return { error: "Selected seat not found" };
    if (chosenSeat.occupancy_status !== "available") return { error: "Selected seat is already occupied" };
    resolvedSeatId = input.newSeatId;
  } else if (current.seat_id) {
    const { data: oldSeat } = await supabase
      .from("seat_status")
      .select("occupancy_status, seat_code")
      .eq("seat_id", current.seat_id)
      .maybeSingle();
    if (oldSeat && oldSeat.occupancy_status !== "available") {
      return { seatConflict: true as const, oldSeatCode: oldSeat.seat_code as string };
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  let newStart: string;
  let newEnd: string;

  if (input.customStartDate && input.customEndDate) {
    newStart = input.customStartDate;
    newEnd = input.customEndDate;
    if (newEnd <= newStart) {
      return { error: "End date must be after start date" };
    }
  } else {
    if (!input.startFrom || !input.duration) {
      return { error: "Duration and start option are required" };
    }
    newStart = input.startFrom === "today" ? today : current.end_date;
    newEnd = addDaysToIsoDate(newStart, input.duration * 30);
  }

  // Close previous membership period so history stays intact.
  const previousStatus: "expired" | "cancelled" = newStart >= current.end_date ? "expired" : "cancelled";
  const { error: closeError } = await supabase
    .from("memberships")
    .update({
      status: previousStatus,
    })
    .eq("id", input.membershipId);

  if (closeError) return { error: closeError.message };

  const { data: newMembership, error: insertError } = await supabase
    .from("memberships")
    .insert({
      member_id: current.member_id,
      seat_id: resolvedSeatId,
      start_date: newStart,
      end_date: newEnd,
      amount_paid: input.amount,
      batch: input.batch,
      status: "active",
      remarks: input.remarks ?? null,
    })
    .select("id")
    .single();

  if (insertError || !newMembership) {
    await supabase
      .from("memberships")
      .update({ status: current.status })
      .eq("id", input.membershipId);
    return { error: insertError?.message ?? "Failed to create renewed membership" };
  }

  const { error: paymentError } = await supabase.from("payments").insert({
    membership_id: newMembership.id,
    amount: payment.amount,
    payment_date: today,
    method: payment.method,
    cash_amount: payment.cash_amount,
    upi_amount: payment.upi_amount,
  });
  if (paymentError) {
    await supabase.from("memberships").delete().eq("id", newMembership.id);
    await supabase
      .from("memberships")
      .update({ status: current.status })
      .eq("id", input.membershipId);
    return { error: paymentError.message };
  }

  revalidateAll();
  revalidateMemberPage(current.member_id);
  return { success: true };
}

export type ChangeSeatInput = {
  membershipId: string;
  targetSeatId: string;
};

export async function changeSeat(input: ChangeSeatInput) {
  if (!isSupabaseConfigured()) {
    return { error: "Connect Supabase first — demo data is read-only." };
  }

  const supabase = await createClient();

  const { data: current, error: membershipError } = await supabase
    .from("memberships")
    .select("id, member_id, seat_id, status, unassigned_location")
    .eq("id", input.membershipId)
    .single();

  if (membershipError || !current) {
    return { error: "Membership not found" };
  }

  if (current.status !== "active") {
    return { error: "Only active memberships can change seats" };
  }

  if (current.seat_id === input.targetSeatId) {
    return { success: true };
  }

  const { data: targetSeat, error: seatError } = await supabase
    .from("seat_status")
    .select("seat_id, is_active, occupancy_status")
    .eq("seat_id", input.targetSeatId)
    .maybeSingle();

  if (seatError || !targetSeat) {
    return { error: "Target seat not found" };
  }

  if (!targetSeat.is_active) {
    return { error: "Target seat is not active" };
  }

  if (targetSeat.occupancy_status !== "available") {
    return { error: "Target seat is already assigned" };
  }

  const { error: updateError } = await supabase
    .from("memberships")
    .update({ seat_id: input.targetSeatId })
    .eq("id", input.membershipId)
    .eq("status", "active");

  if (updateError) {
    return {
      error:
        updateError.code === "23505"
          ? "Target seat was assigned just now. Pick another seat."
          : updateError.message,
    };
  }

  revalidateAll();
  revalidateMemberPage(current.member_id);
  return { success: true };
}

export async function unassignSeatFromMembership(input: { membershipId: string }) {
  if (!isSupabaseConfigured()) {
    return { error: "Connect Supabase first — demo data is read-only." };
  }

  const supabase = await createClient();

  const { data: current, error: membershipError } = await supabase
    .from("memberships")
    .select("id, member_id, seat_id, status")
    .eq("id", input.membershipId)
    .single();

  if (membershipError || !current) {
    return { error: "Membership not found" };
  }

  if (current.status !== "active") {
    return { error: "Only active memberships can be unassigned" };
  }

  if (!current.seat_id) {
    return { success: true };
  }

  const { error: updateError } = await supabase
    .from("memberships")
    .update({ seat_id: null, unassigned_location: "reading_commons" })
    .eq("id", input.membershipId)
    .eq("status", "active");

  if (updateError) return { error: updateError.message };

  revalidateAll();
  revalidateMemberPage(current.member_id);
  return { success: true };
}

export async function sendManualReminder(membershipId: string) {
  if (!isSupabaseConfigured()) {
    return { error: "Connect Supabase first — demo data is read-only." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke(
    "send-membership-reminders",
    { body: { membershipId } }
  );
  if (error) return { error: error.message };
  revalidatePath("/dashboard/seats");
  return { success: true, data };
}
