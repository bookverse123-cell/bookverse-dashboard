import type { BatchOption } from "@/lib/batches";

export type Zone = "library" | "lounge";
export type OccupancyStatus = "available" | "occupied" | "expired";

export type SeatStatus = {
  seat_id: string;
  seat_code: string;
  zone: Zone;
  pos_x: number;
  pos_y: number;
  is_active: boolean;
  membership_id: string | null;
  start_date: string | null;
  end_date: string | null;
  membership_status: string | null;
  member_id: string | null;
  full_name: string | null;
  phone: string | null;
  photo_url: string | null;
  occupancy_status: OccupancyStatus;
  days_until_expiry: number | null;
};

export type MembershipRow = {
  membership_id: string;
  member_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  seat_code: string;
  zone: Zone | null;
  is_unassigned: boolean;
  duration_months: number;
  amount_paid: number;
  start_date: string;
  end_date: string;
  status: "active" | "expired" | "cancelled" | "paused";
  days_until_expiry: number;
  paused_at: string | null;
  batch: BatchOption | null;
  remarks: string | null;
  unassigned_location: "reading_commons" | "nook" | null;
};

export type PaymentEntry = {
  id: string;
  amount: number;
  payment_date: string;
  method: string;
  cash_amount: number | null;
  upi_amount: number | null;
};

export type MembershipEventEntry = {
  id: string;
  event_type: "paused" | "resumed" | "batch_changed";
  event_date: string;
  note: string | null;
};

export type NookAccessEntry = {
  id: string;
  start_date: string;
  end_date: string;
  price: number;
  payment_method: "cash" | "upi" | "cash_upi";
  cash_amount: number | null;
  upi_amount: number | null;
  notes: string | null;
};

export type MemberHistoryEntry = {
  membership_id: string;
  start_date: string;
  end_date: string;
  duration_months: number;
  amount_paid: number;
  batch: BatchOption | null;
  seat_code: string | null;
  status: "active" | "expired" | "cancelled" | "paused";
  paused_at: string | null;
  remarks: string | null;
  unassigned_location: "reading_commons" | "nook" | null;
  payments: PaymentEntry[];
  events: MembershipEventEntry[];
  nook_access: NookAccessEntry | null;
};

export type MemberDetail = {
  member_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  memberships: MemberHistoryEntry[];
};

export type LedgerRow = {
  id: string;
  description: string;
  category: string;
  amount: number;
  date: string;
  payment_method?: "cash" | "upi" | "cash_upi";
  cash_amount?: number | null;
  upi_amount?: number | null;
};

export type DailyPassRow = {
  id: string;
  full_name: string;
  phone: string;
  date: string;
  amount: number;
  payment_method?: "cash" | "upi" | "cash_upi" | null;
  cash_amount?: number | null;
  upi_amount?: number | null;
};

export type MembershipMonthRow = {
  monthKey: string;
  month: string;
  assignedRevenue: number;
  unassignedRevenue: number;
  dailyPassRevenue: number;
};

export type FinanceBreakoutRow = {
  monthKey: string;
  month: string;
  category: "Reading Commons" | "Nook" | "Locker" | "Cafe";
  cash: number;
  upi: number;
  total: number;
};

export type MembershipPaymentRow = {
  id: string;
  date: string;
  amount: number;
  memberName: string;
  seatCode: string | null;
  category: "assigned" | "unassigned" | "daily_pass";
};

export type LockerAllocationFinanceRow = {
  id: string;
  date: string;
  startDate: string;
  endDate: string | null;
  amount: number;
  payment_method?: "cash" | "upi" | "cash_upi";
  cash_amount?: number | null;
  upi_amount?: number | null;
  lockerCode: string | null;
  memberName: string | null;
};

export type LockerStatus = {
  locker_id: string;
  locker_code: string;
  is_active: boolean;
  allocation_id: string | null;
  member_id: string | null;
  full_name: string | null;
  phone: string | null;
  assigned_at: string | null;
  duration_months: 1 | 3 | null;
  valid_till: string | null;
  allocation_status: "active" | "released" | null;
  price: number | null;
  payment_method: "cash" | "upi" | "cash_upi" | null;
  cash_amount: number | null;
  upi_amount: number | null;
  notes: string | null;
};
