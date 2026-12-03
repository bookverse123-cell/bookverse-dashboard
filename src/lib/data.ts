import { createClient } from "@/lib/supabase/server";
import type {
  SeatStatus,
  MembershipRow,
  LedgerRow,
  DailyPassRow,
  LockerStatus,
  MembershipPaymentRow,
  LockerAllocationFinanceRow,
  FinanceBreakoutRow,
} from "@/lib/types";

export function isSupabaseConfigured() {
  return (
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("YOUR_SUPABASE")
  );
}

export async function getSeatStatuses(): Promise<{ seats: SeatStatus[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("seat_status")
    .select("*")
    .eq("is_active", true)
    .order("seat_code");

  if (error || !data) return { seats: [] };
  return { seats: data as SeatStatus[] };
}

export async function getLockerStatuses(): Promise<{ lockers: LockerStatus[] }> {
  if (!isSupabaseConfigured()) {
    return {
      lockers: Array.from({ length: 27 }, (_, index) => ({
        locker_id: `demo-locker-${index + 1}`,
        locker_code: `LK-${String(index + 1).padStart(2, "0")}`,
        is_active: true,
        allocation_id: null,
        member_id: null,
        full_name: null,
        phone: null,
        assigned_at: null,
        duration_months: null,
        valid_till: null,
        allocation_status: null,
        price: null,
        payment_method: null,
        cash_amount: null,
        upi_amount: null,
        notes: null,
      })),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locker_status")
    .select("*")
    .eq("is_active", true)
    .order("locker_code");

  if (error || !data) return { lockers: [] };
  return { lockers: data as LockerStatus[] };
}

export async function getKPIs() {
  const { seats } = await getSeatStatuses();
  const supabase = await createClient();
  const todayStr = new Date().toISOString().slice(0, 10);

  const { data: activeMembershipRows } = await supabase
    .from("memberships")
    .select("member_id")
    .eq("status", "active")
    .gte("end_date", todayStr);

  const library = seats.filter((s) => s.zone === "library");
  const lounge = seats.filter((s) => s.zone === "lounge");
  const occupiedLibrary = library.filter((s) => s.occupancy_status !== "available").length;
  const occupiedLounge = lounge.filter((s) => s.occupancy_status !== "available").length;
  const expiringSoon = seats.filter(
    (s) => s.days_until_expiry !== null && s.days_until_expiry >= 0 && s.days_until_expiry <= 3
  ).length;

  return {
    libraryTotal: library.length,
    libraryOccupied: occupiedLibrary,
    loungeTotal: lounge.length,
    loungeOccupied: occupiedLounge,
    expiringSoon,
    activeMembers:
      activeMembershipRows?.length
        ? new Set(activeMembershipRows.map((row) => row.member_id)).size
        : seats.filter((s) => s.full_name).length,
  };
}

function billingPeriod(dateStr: string): { key: string; label: string } {
  const parts = dateStr.slice(0, 10).split("-");
  let year = Number(parts[0]);
  let month = Number(parts[1]);
  const day = Number(parts[2]);
  if (day < 15) {
    month -= 1;
    if (month < 1) { month = 12; year -= 1; }
  }
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const label = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  return { key, label };
}

function addBillingMonths(monthKey: string, monthsToAdd: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const next = new Date(year, month - 1 + monthsToAdd, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

function inferLockerMonths(startDate: string, endDate: string | null) {
  if (!endDate) return 1;

  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  const diffDays = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
  return Math.max(1, Math.round(diffDays / 30));
}

function splitLockerRevenue(row: {
  assigned_at: string;
  valid_till: string | null;
  duration_months: number | null;
  price: number | null;
  payment_method: string | null;
  cash_amount: number | null;
  upi_amount: number | null;
}) {
  const months = row.duration_months === 1 || row.duration_months === 3 ? row.duration_months : inferLockerMonths(row.assigned_at, row.valid_till);
  const total = resolveLockerAmount(row);
  const cashTotal = Number(row.cash_amount ?? 0);
  const upiTotal = Number(row.upi_amount ?? 0);

  const monthlyAmount = Number((total / months).toFixed(2));
  const monthlyCash = Number((cashTotal / months).toFixed(2));
  const monthlyUpi = Number((upiTotal / months).toFixed(2));

  let allocatedAmount = 0;
  let allocatedCash = 0;
  let allocatedUpi = 0;

  return Array.from({ length: months }, (_, index) => {
    const monthKey = addBillingMonths(billingPeriod(row.assigned_at).key, index);
    const isLast = index === months - 1;

    const amount = isLast ? Number((total - allocatedAmount).toFixed(2)) : monthlyAmount;
    const cashAmount = isLast ? Number((cashTotal - allocatedCash).toFixed(2)) : monthlyCash;
    const upiAmount = isLast ? Number((upiTotal - allocatedUpi).toFixed(2)) : monthlyUpi;

    allocatedAmount += amount;
    allocatedCash += cashAmount;
    allocatedUpi += upiAmount;

    return {
      monthKey,
      amount,
      paymentMethod: row.payment_method,
      cashAmount,
      upiAmount,
    };
  });
}

function resolveLockerAmount(row: {
  price: number | null;
  payment_method: string | null;
  cash_amount: number | null;
  upi_amount: number | null;
}) {
  const price = Number(row.price ?? 0);
  const cashAmount = Number(row.cash_amount ?? 0);
  const upiAmount = Number(row.upi_amount ?? 0);

  if (row.payment_method === "cash_upi") {
    return Number((cashAmount + upiAmount).toFixed(2));
  }

  if (Number.isFinite(price) && price > 0) {
    return Number(price.toFixed(2));
  }

  if (cashAmount > 0 || upiAmount > 0) {
    return Number((cashAmount + upiAmount).toFixed(2));
  }

  return Number(price.toFixed(2));
}

function resolveCafeteriaPaymentMethod(row: {
  payment_method: string | null;
  cash_amount: number | null;
  upi_amount: number | null;
}): Pick<LedgerRow, "payment_method" | "cash_amount" | "upi_amount"> {
  const paymentMethod: LedgerRow["payment_method"] =
    row.payment_method === "cash" || row.payment_method === "upi" || row.payment_method === "cash_upi"
      ? row.payment_method
      : "upi";

  return {
    payment_method: paymentMethod,
    cash_amount: row.cash_amount !== null ? Number(row.cash_amount) : null,
    upi_amount: row.upi_amount !== null ? Number(row.upi_amount) : null,
  };
}

function resolveMonthRow(map: Map<string, FinanceBreakoutRow[]>, dateStr: string) {
  const { key, label } = billingPeriod(dateStr);
  if (!map.has(key)) {
    map.set(key, [
      { monthKey: key, month: label, category: "Reading Commons", cash: 0, upi: 0, total: 0 },
      { monthKey: key, month: label, category: "Nook", cash: 0, upi: 0, total: 0 },
      { monthKey: key, month: label, category: "Locker", cash: 0, upi: 0, total: 0 },
      { monthKey: key, month: label, category: "Cafe", cash: 0, upi: 0, total: 0 },
    ]);
  }
  return map.get(key)!;
}

export async function getFinanceMonthly() {
  const supabase = await createClient();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [
    { data: membershipPayments },
    { data: cafeteriaSales },
    { data: cafeteriaExpenses },
    { data: expenditureRows },
    { data: dailyPassRows },
    { data: lockerRevenueRows },
  ] = await Promise.all([
    supabase.from("payments").select("payment_date, amount").lte("payment_date", todayStr),
    supabase.from("cafeteria_sales").select("sale_date, amount"),
    supabase.from("cafeteria_expenses").select("expense_date, amount"),
    supabase.from("investments").select("investment_date, amount"),
    supabase.from("daily_passes").select("date, amount"),
    supabase.from("locker_allocations").select("assigned_at, valid_till, duration_months, price, payment_method, cash_amount, upi_amount"),
  ]);

  if (!membershipPayments) return { data: [] };

  type Row = {
    monthKey: string;
    month: string;
    membershipRevenue: number;
    lockerRevenue: number;
    cafeteriaRevenue: number;
    cafeteriaExpense: number;
    expenditure: number;
  };

  const map = new Map<string, Row>();

  function getEntry(dateStr: string): Row {
    const { key, label } = billingPeriod(dateStr);
    if (!map.has(key)) {
      map.set(key, {
        monthKey: key,
        month: label,
        membershipRevenue: 0,
        lockerRevenue: 0,
        cafeteriaRevenue: 0,
        cafeteriaExpense: 0,
        expenditure: 0,
      });
    }
    return map.get(key)!;
  }

  for (const payment of membershipPayments) {
    getEntry(payment.payment_date).membershipRevenue += Number(payment.amount);
  }
  for (const s of cafeteriaSales ?? []) {
    getEntry(s.sale_date).cafeteriaRevenue += Number(s.amount);
  }
  for (const e of cafeteriaExpenses ?? []) {
    getEntry(e.expense_date).cafeteriaExpense += Number(e.amount);
  }
  for (const item of expenditureRows ?? []) {
    getEntry(item.investment_date).expenditure += Number(item.amount);
  }
  for (const p of dailyPassRows ?? []) {
    getEntry(p.date).membershipRevenue += Number(p.amount);
  }
  for (const l of lockerRevenueRows ?? []) {
    for (const spread of splitLockerRevenue(l)) {
      getEntry(spread.monthKey).lockerRevenue += spread.amount;
    }
  }

  const sortedKeys = Array.from(map.keys()).sort();
  return { data: sortedKeys.map((k) => map.get(k)!) };
}

export async function getDailyPasses(): Promise<{ data: DailyPassRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("daily_passes")
    .select("id, full_name, phone, date, amount, payment_method, cash_amount, upi_amount")
    .order("date", { ascending: false })
    .limit(200);

  if (error || !data) return { data: [] };

  return {
    data: data.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      phone: r.phone,
      date: r.date,
      amount: Number(r.amount),
      payment_method:
        r.payment_method === "cash" || r.payment_method === "upi" || r.payment_method === "cash_upi"
          ? r.payment_method
          : "upi",
      cash_amount: r.cash_amount !== null ? Number(r.cash_amount) : null,
      upi_amount: r.upi_amount !== null ? Number(r.upi_amount) : null,
    })),
  };
}

export async function getExpenseBreakdown() {
  const supabase = await createClient();
  const [{ data: cafeteriaRows, error: cafeteriaError }, { data: expenditureRows, error: expenditureError }] = await Promise.all([
    supabase.from("cafeteria_expenses").select("category, amount"),
    supabase.from("investments").select("category, amount"),
  ]);

  if (cafeteriaError || expenditureError) return { data: [] };
  if (!cafeteriaRows?.length && !expenditureRows?.length) return { data: [] };

  const map = new Map<string, number>();
  for (const row of cafeteriaRows ?? []) {
    const key = `Café · ${row.category}`;
    map.set(key, (map.get(key) ?? 0) + Number(row.amount));
  }
  for (const row of expenditureRows ?? []) {
    const key = `Expenditure · ${row.category}`;
    map.set(key, (map.get(key) ?? 0) + Number(row.amount));
  }

  return {
    data: Array.from(map.entries()).map(([category, amount]) => ({ category, amount })),
  };
}

export async function getCafeteriaExpenses(): Promise<{ data: LedgerRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cafeteria_expenses")
    .select("id, description, category, amount, expense_date, payment_method, cash_amount, upi_amount")
    .order("expense_date", { ascending: false })
    .limit(50);

  if (error || !data) return { data: [] };

  return {
    data: data.map((r) => ({
      id: r.id,
      description: r.description ?? "",
      category: r.category,
      amount: Number(r.amount),
      date: r.expense_date,
      ...resolveCafeteriaPaymentMethod(r),
    })),
  };
}

export async function getCafeteriaSales(): Promise<{ data: LedgerRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cafeteria_sales")
    .select("id, description, amount, sale_date, payment_method, cash_amount, upi_amount")
    .order("sale_date", { ascending: false })
    .limit(50);

  if (error || !data) return { data: [] };

  return {
    data: data.map((r) => ({
      id: r.id,
      description: r.description ?? "",
      category: "Sale",
      amount: Number(r.amount),
      date: r.sale_date,
      ...resolveCafeteriaPaymentMethod(r),
    })),
  };
}

export async function getExpenditures(): Promise<{ data: LedgerRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("investments")
    .select("id, title, category, amount, investment_date, payment_method, cash_amount, upi_amount")
    .order("investment_date", { ascending: false })
    .limit(50);

  if (error || !data) return { data: [] };

  return {
    data: data.map((r) => ({
      id: r.id,
      description: r.title,
      category: r.category,
      amount: Number(r.amount),
      date: r.investment_date,
      payment_method:
        r.payment_method === "cash" || r.payment_method === "upi" || r.payment_method === "cash_upi"
          ? r.payment_method
          : undefined,
      cash_amount: r.cash_amount !== null ? Number(r.cash_amount) : null,
      upi_amount: r.upi_amount !== null ? Number(r.upi_amount) : null,
    })),
  };
}

export async function getMembershipMonthly() {
  if (!isSupabaseConfigured()) return { data: [] };
  const supabase = await createClient();

  const [{ data: paymentRows }, { data: dailyPassRows }] = await Promise.all([
    supabase.from("payments").select("payment_date, amount, memberships(seat_id)"),
    supabase.from("daily_passes").select("date, amount"),
  ]);

  type MRow = {
    monthKey: string;
    month: string;
    assignedRevenue: number;
    unassignedRevenue: number;
    dailyPassRevenue: number;
  };

  const map = new Map<string, MRow>();

  function getEntry(dateStr: string): MRow {
    const { key, label } = billingPeriod(dateStr);
    if (!map.has(key)) {
      map.set(key, { monthKey: key, month: label, assignedRevenue: 0, unassignedRevenue: 0, dailyPassRevenue: 0 });
    }
    return map.get(key)!;
  }

  for (const p of paymentRows ?? []) {
    const entry = getEntry(p.payment_date);
    const ms = Array.isArray(p.memberships) ? p.memberships[0] : p.memberships;
    if ((ms as { seat_id: string | null } | null)?.seat_id) {
      entry.assignedRevenue += Number(p.amount);
    } else {
      entry.unassignedRevenue += Number(p.amount);
    }
  }

  for (const p of dailyPassRows ?? []) {
    getEntry(p.date).dailyPassRevenue += Number(p.amount);
  }

  const sortedKeys = Array.from(map.keys()).sort();
  return { data: sortedKeys.map((k) => map.get(k)!) };
}

export async function getMembershipPayments() {
  if (!isSupabaseConfigured()) return { data: [] as MembershipPaymentRow[] };
  const supabase = await createClient();

  const [{ data: payments }, { data: dailyPasses }] = await Promise.all([
    supabase
      .from("payments")
      .select("id, payment_date, amount, memberships(seat_id, members(full_name), seats(seat_code))")
      .order("payment_date", { ascending: false })
      .limit(300),
    supabase
      .from("daily_passes")
      .select("id, full_name, date, amount")
      .order("date", { ascending: false })
      .limit(300),
  ]);

  const rows: MembershipPaymentRow[] = [];

  for (const p of payments ?? []) {
    const ms = Array.isArray(p.memberships) ? p.memberships[0] : (p.memberships as { seat_id: string | null; members: { full_name: string } | { full_name: string }[] | null; seats: { seat_code: string } | { seat_code: string }[] | null } | null);
    const member = ms ? (Array.isArray(ms.members) ? ms.members[0] : ms.members) : null;
    const seat = ms ? (Array.isArray(ms.seats) ? ms.seats[0] : ms.seats) : null;
    rows.push({
      id: p.id,
      date: p.payment_date,
      amount: Number(p.amount),
      memberName: (member as { full_name: string } | null)?.full_name ?? "Unknown",
      seatCode: (seat as { seat_code: string } | null)?.seat_code ?? null,
      category: (seat as { seat_code: string } | null)?.seat_code ? "assigned" : "unassigned",
    });
  }

  for (const p of dailyPasses ?? []) {
    rows.push({
      id: p.id,
      date: p.date,
      amount: Number(p.amount),
      memberName: p.full_name,
      seatCode: null,
      category: "daily_pass",
    });
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));
  return { data: rows };
}

export async function getFinanceBreakoutMonthly(): Promise<{ data: FinanceBreakoutRow[] }> {
  if (!isSupabaseConfigured()) return { data: [] };

  const supabase = await createClient();
  const [
    { data: membershipRows, error: membershipError },
    { data: cafeRows, error: cafeError },
    { data: dailyPassRows, error: dailyPassError },
  ] = await Promise.all([
    supabase
      .from("payments")
      .select("payment_date, amount, method, cash_amount, upi_amount, memberships(seat_id, unassigned_location, seats(zone))"),
    supabase.from("cafeteria_sales").select("sale_date, amount, payment_method, cash_amount, upi_amount"),
    supabase.from("daily_passes").select("date, amount, payment_method, cash_amount, upi_amount"),
  ]);

  if (membershipError || cafeError || dailyPassError) return { data: [] };

  const map = new Map<string, FinanceBreakoutRow[]>();

  function addSplit(
    entry: FinanceBreakoutRow,
    paymentMethod: string | null,
    amount: number,
    cashAmount: number | null,
    upiAmount: number | null
  ) {
    const addCash = (value: number) => {
      entry.cash += value;
      entry.total += value;
    };
    const addUpi = (value: number) => {
      entry.upi += value;
      entry.total += value;
    };

    if (paymentMethod === "cash") {
      addCash(amount);
      return;
    }

    if (paymentMethod === "upi" || paymentMethod === "other" || paymentMethod === "card" || paymentMethod === "bank_transfer") {
      addUpi(amount);
      return;
    }

    if (paymentMethod === "upi_cash" || paymentMethod === "cash_upi") {
      addCash(Number(cashAmount ?? 0));
      addUpi(Number(upiAmount ?? 0));
      return;
    }

    if ((cashAmount ?? 0) > 0 || (upiAmount ?? 0) > 0) {
      addCash(Number(cashAmount ?? 0));
      addUpi(Number(upiAmount ?? 0));
      return;
    }

    addUpi(amount);
  }

  for (const row of membershipRows ?? []) {
    const entries = resolveMonthRow(map, row.payment_date);
    const membership = Array.isArray(row.memberships) ? row.memberships[0] : row.memberships;
    const seat = membership && !Array.isArray(membership.seats) ? membership.seats : Array.isArray(membership?.seats) ? membership?.seats[0] : null;
    const seatId = (membership as { seat_id: string | null } | null)?.seat_id ?? null;
    const unassignedLocation = (membership as { unassigned_location?: "reading_commons" | "nook" | null } | null)?.unassigned_location ?? "reading_commons";
    const zone = (seat as { zone: "library" | "lounge" } | null)?.zone;

    if (seatId === null) {
      if (unassignedLocation === "nook") {
        addSplit(entries[1], row.method, Number(row.amount), row.cash_amount, row.upi_amount);
      } else {
        addSplit(entries[0], row.method, Number(row.amount), row.cash_amount, row.upi_amount);
      }
    } else if (zone === "library") {
      addSplit(entries[0], row.method, Number(row.amount), row.cash_amount, row.upi_amount);
    }
    if (zone === "lounge") {
      addSplit(entries[1], row.method, Number(row.amount), row.cash_amount, row.upi_amount);
    }
  }

  for (const row of cafeRows ?? []) {
    addSplit(resolveMonthRow(map, row.sale_date)[3], row.payment_method, Number(row.amount), row.cash_amount, row.upi_amount);
  }

  for (const row of dailyPassRows ?? []) {
    addSplit(
      resolveMonthRow(map, row.date)[1],
      row.payment_method,
      Number(row.amount),
      row.cash_amount,
      row.upi_amount
    );
  }

  const lockerRows = await supabase
    .from("locker_allocations")
    .select("assigned_at, valid_till, duration_months, price, payment_method, cash_amount, upi_amount")
    .order("assigned_at", { ascending: false });

  for (const row of lockerRows.data ?? []) {
    for (const spread of splitLockerRevenue(row)) {
      addSplit(resolveMonthRow(map, spread.monthKey)[2], spread.paymentMethod, spread.amount, spread.cashAmount, spread.upiAmount);
    }
  }

  const nookRows = await supabase
    .from("nook_access")
    .select("start_date, price, payment_method, cash_amount, upi_amount");

  for (const row of nookRows.data ?? []) {
    addSplit(resolveMonthRow(map, row.start_date)[1], row.payment_method, Number(row.price), row.cash_amount, row.upi_amount);
  }

  return {
    data: Array.from(map.keys())
      .sort()
      .flatMap((key) => map.get(key)!)
      .filter(Boolean),
  };
}

export async function getLockerAllocationFinanceRows() {
  if (!isSupabaseConfigured()) return { data: [] as LockerAllocationFinanceRow[] };

  const supabase = await createClient();
  const { data } = await supabase
    .from("locker_allocations")
    .select("id, assigned_at, valid_till, price, payment_method, cash_amount, upi_amount, lockers(locker_code), members(full_name)")
    .order("assigned_at", { ascending: false })
    .limit(300);

  const rows: LockerAllocationFinanceRow[] = [];

  for (const row of data ?? []) {
    const locker = Array.isArray(row.lockers) ? row.lockers[0] : row.lockers;
    const member = Array.isArray(row.members) ? row.members[0] : row.members;

    rows.push({
      id: row.id,
      date: row.assigned_at,
      startDate: row.assigned_at,
      endDate: row.valid_till ?? null,
      amount: resolveLockerAmount(row),
      payment_method:
        row.payment_method === "cash" || row.payment_method === "upi" || row.payment_method === "cash_upi"
          ? row.payment_method
          : undefined,
      cash_amount: row.cash_amount !== null ? Number(row.cash_amount) : null,
      upi_amount: row.upi_amount !== null ? Number(row.upi_amount) : null,
      lockerCode: (locker as { locker_code: string } | null)?.locker_code ?? null,
      memberName: (member as { full_name: string } | null)?.full_name ?? null,
    });
  }

  return { data: rows };
}

type MembershipJoinRow = {
  id: string;
  start_date: string;
  end_date: string;
  status: "active" | "expired" | "cancelled" | "paused";
  paused_at: string | null;
  amount_paid: number;
  batch: import("./batches").BatchOption | null;
  remarks: string | null;
  unassigned_location: "reading_commons" | "nook" | null;
  members: { id: string; full_name: string; phone: string; email: string | null } | null;
  seats: { seat_code: string; zone: "library" | "lounge" } | null;
};

export async function getMemberships(): Promise<{ data: MembershipRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "id, start_date, end_date, status, paused_at, amount_paid, batch, remarks, unassigned_location, members(id, full_name, phone, email), seats(seat_code, zone)"
    )
    .order("created_at", { ascending: false });

  if (error || !data) return { data: [] };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rows: MembershipRow[] = (data as unknown as MembershipJoinRow[])
    .filter((row) => row.members)
    .map((row) => {
      const start = new Date(row.start_date);
      const end = new Date(row.end_date);
      const days = Math.round((end.getTime() - today.getTime()) / 86400000);
      const durationDays = Math.round((end.getTime() - start.getTime()) / 86400000);
      const duration_months = Math.max(1, Math.round(durationDays / 30));
      return {
        membership_id: row.id,
        member_id: row.members!.id,
        full_name: row.members!.full_name,
        phone: row.members!.phone,
        email: row.members!.email,
        seat_code: row.seats?.seat_code ?? "Unassigned",
        zone: row.seats?.zone ?? null,
        is_unassigned: !row.seats,
        duration_months,
        amount_paid: Number(row.amount_paid),
        start_date: row.start_date,
        end_date: row.end_date,
        status: row.status === "active" && end < today ? "expired" : row.status,
        days_until_expiry: days,
        paused_at: row.paused_at ?? null,
        batch: row.batch,
        remarks: row.remarks,
        unassigned_location: row.unassigned_location === "nook" ? "nook" : "reading_commons",
      };
    });

  return { data: rows };
}

export async function getExpiringMemberships() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expiring_memberships")
    .select("*")
    .order("days_left");

  if (error || !data) return { data: [] };

  return {
    data: data.map((row) => ({
      member_id: row.member_id,
      full_name: row.full_name,
      phone: row.phone,
      seat_code: row.seat_code,
      zone: row.zone,
      start_date: "",
      end_date: row.end_date,
      days_until_expiry: row.days_left,
    })),
  };
}

export async function getMemberDetail(memberId: string): Promise<import("./types").MemberDetail | null> {
  if (!isSupabaseConfigured()) {
    return {
      member_id: memberId,
      full_name: "Ankit Sharma",
      phone: "+919417249290",
      email: "ankit@example.com",
      memberships: [
        {
          membership_id: "demo-1",
          start_date: "2026-04-15",
          end_date: "2026-05-15",
          duration_months: 1,
          amount_paid: 2200,
          batch: "Morning Batch",
          seat_code: null,
          status: "expired",
          paused_at: null,
          remarks: null,
          unassigned_location: "reading_commons",
          payments: [{ id: "demo-p1", amount: 2200, payment_date: "2026-04-15", method: "cash", cash_amount: null, upi_amount: null }],
          events: [],
          nook_access: null,
        },
        {
          membership_id: "demo-2",
          start_date: "2026-05-15",
          end_date: "2026-07-15",
          duration_months: 2,
          amount_paid: 4200,
          batch: "Evening Batch",
          seat_code: null,
          status: "expired",
          paused_at: null,
          remarks: "Paid in advance",
          unassigned_location: "reading_commons",
          payments: [{ id: "demo-p2", amount: 4200, payment_date: "2026-05-15", method: "upi", cash_amount: null, upi_amount: null }],
          events: [],
          nook_access: null,
        },
        {
          membership_id: "demo-3",
          start_date: "2026-07-15",
          end_date: "2026-08-15",
          duration_months: 1,
          amount_paid: 2300,
          batch: "24x7 Batch",
          seat_code: "S-24",
          status: "active",
          paused_at: null,
          remarks: null,
          unassigned_location: "reading_commons",
          payments: [{ id: "demo-p3", amount: 2300, payment_date: "2026-07-15", method: "cash", cash_amount: null, upi_amount: null }],
          events: [],
          nook_access: null,
        },
      ],
    };
  }

  const supabase = await createClient();

  const [{ data: member, error: memberError }, { data: memberships, error: membershipsError }] = await Promise.all([
    supabase
      .from("members")
      .select("id, full_name, phone, email")
      .eq("id", memberId)
      .single(),
    supabase
      .from("memberships")
      .select("id, start_date, end_date, status, paused_at, amount_paid, batch, remarks, unassigned_location, seats(seat_code), payments(id, amount, payment_date, method, cash_amount, upi_amount), membership_events(id, event_type, event_date, note), nook_access(id, start_date, end_date, price, payment_method, cash_amount, upi_amount, notes)")
      .eq("member_id", memberId)
      .order("start_date", { ascending: true }),
  ]);

  if (memberError || !member || membershipsError || !memberships) return null;

  const historyEntries: import("./types").MemberHistoryEntry[] = memberships.map((m: {
    id: string;
    start_date: string;
    end_date: string;
    status: "active" | "expired" | "cancelled" | "paused";
    paused_at: string | null;
    amount_paid: number;
    batch: import("./batches").BatchOption | null;
    seats: { seat_code: string } | { seat_code: string }[] | null;
    remarks: string | null;
    unassigned_location: "reading_commons" | "nook" | null;
    payments: { id: string; amount: number; payment_date: string; method: string; cash_amount: number | null; upi_amount: number | null }[];
    membership_events: { id: string; event_type: "paused" | "resumed"; event_date: string; note: string | null }[];
    nook_access: { id: string; start_date: string; end_date: string; price: number; payment_method: "cash" | "upi" | "cash_upi"; cash_amount: number | null; upi_amount: number | null; notes: string | null }[] | null;
  }) => {
    const seat = Array.isArray(m.seats) ? m.seats[0] : m.seats;
    const start = new Date(m.start_date);
    const end = new Date(m.end_date);
    const durationDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    const duration_months = Math.max(1, Math.round(durationDays / 30));
    return {
      membership_id: m.id,
      start_date: m.start_date,
      end_date: m.end_date,
      duration_months,
      amount_paid: Number(m.amount_paid),
      batch: m.batch,
      seat_code: seat?.seat_code ?? null,
      status: m.status === "active" && end < new Date(new Date().toDateString()) ? "expired" : m.status,
      paused_at: m.paused_at ?? null,
      remarks: m.remarks,
      unassigned_location: m.unassigned_location ?? "reading_commons",
      payments: (m.payments ?? []).map((p) => ({
        id: p.id,
        amount: Number(p.amount),
        payment_date: p.payment_date,
        method: p.method,
        cash_amount: p.cash_amount === null ? null : Number(p.cash_amount),
        upi_amount: p.upi_amount === null ? null : Number(p.upi_amount),
      })),
      events: (m.membership_events ?? [])
        .sort((a, b) => a.event_date.localeCompare(b.event_date))
        .map((e) => ({ id: e.id, event_type: e.event_type, event_date: e.event_date, note: e.note })),
      nook_access: (() => {
        const na = Array.isArray(m.nook_access) ? m.nook_access[0] : m.nook_access;
        if (!na) return null;
        return { id: na.id, start_date: na.start_date, end_date: na.end_date, price: Number(na.price), payment_method: na.payment_method, cash_amount: na.cash_amount === null ? null : Number(na.cash_amount), upi_amount: na.upi_amount === null ? null : Number(na.upi_amount), notes: na.notes };
      })(),
    };
  });

  return {
    member_id: member.id,
    full_name: member.full_name,
    phone: member.phone,
    email: member.email,
    memberships: historyEntries,
  };
}
