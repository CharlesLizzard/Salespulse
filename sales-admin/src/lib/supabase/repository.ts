import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AppState,
  AuditLog,
  CommissionTier,
  Employee,
  SalesOrder,
  ShiftRecord,
  ShiftType,
  UserRole,
} from "@/types/domain";
import type { CommissionCalculation } from "@/lib/commission";

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  team: string;
  active: boolean;
  created_at: string;
}

interface TierRow {
  id: string;
  name: string;
  min_amount: number | string;
  max_amount: number | string | null;
  rate: number | string;
  sort_order: number;
  updated_at: string;
}

interface ShiftRow {
  id: string;
  employee_id: string;
  shift_date: string;
  shift_type: ShiftType;
  updated_by: string | null;
  updated_at: string;
}

interface OrderRow {
  id: string;
  order_no: string;
  employee_id: string;
  customer_name: string;
  amount: number | string;
  order_date: string;
  tier_id: string | null;
  tier_name: string;
  commission_rate: number | string;
  commission_amount: number | string;
  note: string;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  target: string;
  detail: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function mapProfile(row: ProfileRow): Employee {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    password: "",
    role: row.role,
    team: row.team,
    active: row.active,
    createdAt: row.created_at.slice(0, 10),
  };
}

function mapTier(row: TierRow): CommissionTier {
  return {
    id: row.id,
    name: row.name,
    minAmount: Number(row.min_amount),
    maxAmount: row.max_amount === null ? null : Number(row.max_amount),
    rate: Number(row.rate),
  };
}

function mapShift(row: ShiftRow): ShiftRecord {
  return {
    employeeId: row.employee_id,
    date: row.shift_date,
    shift: row.shift_type,
  };
}

function mapOrder(row: OrderRow): SalesOrder {
  return {
    id: row.id,
    orderNo: row.order_no,
    employeeId: row.employee_id,
    customerName: row.customer_name,
    amount: Number(row.amount),
    orderDate: row.order_date,
    tierId: row.tier_id ?? "",
    tierName: row.tier_name,
    commissionRate: Number(row.commission_rate),
    commissionAmount: Number(row.commission_amount),
    note: row.note ?? "",
    createdAt: formatTimestamp(row.created_at),
  };
}

function mapAuditLog(row: AuditLogRow): AuditLog {
  return {
    id: row.id,
    timestamp: formatTimestamp(row.created_at),
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    target: row.target,
    detail: row.detail,
  };
}

/**
 * 从 Supabase 加载当前用户权限范围内的全量状态（由数据库 RLS 自动隔离销售与管理员可见范围）
 */
export async function fetchCloudState(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ state: AppState; currentProfile: Employee | null }> {
  const [profilesRes, tiersRes, shiftsRes, ordersRes, logsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, name, email, role, team, active, created_at")
      .order("created_at", { ascending: true }),
    supabase
      .from("commission_tiers")
      .select("id, name, min_amount, max_amount, rate, sort_order, updated_at")
      .order("sort_order", { ascending: true }),
    supabase
      .from("shift_schedules")
      .select("id, employee_id, shift_date, shift_type, updated_by, updated_at"),
    supabase
      .from("sales_orders")
      .select(
        "id, order_no, employee_id, customer_name, amount, order_date, tier_id, tier_name, commission_rate, commission_amount, note, created_at",
      )
      .order("order_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_logs")
      .select("id, created_at, actor_id, actor_name, actor_role, action, target, detail")
      .order("created_at", { ascending: false })
      .limit(120),
  ]);

  if (profilesRes.error) throw new Error(profilesRes.error.message);
  if (tiersRes.error) throw new Error(tiersRes.error.message);
  if (shiftsRes.error) throw new Error(shiftsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);

  const employees = ((profilesRes.data ?? []) as ProfileRow[]).map(mapProfile);
  const currentProfile = employees.find((e) => e.id === userId) ?? null;

  const tiers = ((tiersRes.data ?? []) as TierRow[]).map(mapTier);
  const shifts = ((shiftsRes.data ?? []) as ShiftRow[]).map(mapShift);
  const orders = ((ordersRes.data ?? []) as OrderRow[]).map(mapOrder);
  const auditLogs = logsRes.error
    ? []
    : ((logsRes.data ?? []) as AuditLogRow[]).map(mapAuditLog);

  return {
    state: { employees, tiers, shifts, orders, auditLogs },
    currentProfile,
  };
}

export async function upsertShiftCloud(
  supabase: SupabaseClient,
  employeeId: string,
  date: string,
  shift: ShiftType,
  updatedBy: string,
): Promise<void> {
  const { error } = await supabase.from("shift_schedules").upsert(
    {
      employee_id: employeeId,
      shift_date: date,
      shift_type: shift,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "employee_id,shift_date" },
  );
  if (error) throw new Error(error.message);
}

export async function upsertShiftsBatchCloud(
  supabase: SupabaseClient,
  records: Array<{
    employee_id: string;
    shift_date: string;
    shift_type: ShiftType;
    updated_by: string;
  }>,
): Promise<void> {
  if (records.length === 0) return;
  const nowIso = new Date().toISOString();
  const payload = records.map((r) => ({ ...r, updated_at: nowIso }));
  const { error } = await supabase
    .from("shift_schedules")
    .upsert(payload, { onConflict: "employee_id,shift_date" });
  if (error) throw new Error(error.message);
}

export async function insertOrderCloud(
  supabase: SupabaseClient,
  payload: {
    orderNo: string;
    employeeId: string;
    customerName: string;
    amount: number;
    orderDate: string;
    note: string;
  },
  calc: CommissionCalculation,
): Promise<SalesOrder> {
  const tierId = UUID_RE.test(calc.tierId) ? calc.tierId : null;
  const { data, error } = await supabase
    .from("sales_orders")
    .insert({
      order_no: payload.orderNo,
      employee_id: payload.employeeId,
      customer_name: payload.customerName,
      amount: payload.amount,
      order_date: payload.orderDate,
      tier_id: tierId,
      tier_name: calc.tierName,
      commission_rate: calc.commissionRate,
      commission_amount: calc.commissionAmount,
      note: payload.note,
    })
    .select(
      "id, order_no, employee_id, customer_name, amount, order_date, tier_id, tier_name, commission_rate, commission_amount, note, created_at",
    )
    .single();

  if (error) throw new Error(error.message);
  return mapOrder(data as OrderRow);
}

export async function updateOrderCloud(
  supabase: SupabaseClient,
  orderId: string,
  payload: {
    employeeId: string;
    customerName: string;
    amount: number;
    orderDate: string;
    note: string;
  },
  calc: CommissionCalculation,
): Promise<SalesOrder> {
  const tierId = UUID_RE.test(calc.tierId) ? calc.tierId : null;
  const { data, error } = await supabase
    .from("sales_orders")
    .update({
      employee_id: payload.employeeId,
      customer_name: payload.customerName,
      amount: payload.amount,
      order_date: payload.orderDate,
      tier_id: tierId,
      tier_name: calc.tierName,
      commission_rate: calc.commissionRate,
      commission_amount: calc.commissionAmount,
      note: payload.note,
    })
    .eq("id", orderId)
    .select(
      "id, order_no, employee_id, customer_name, amount, order_date, tier_id, tier_name, commission_rate, commission_amount, note, created_at",
    )
    .single();

  if (error) throw new Error(error.message);
  return mapOrder(data as OrderRow);
}

export async function deleteOrderCloud(
  supabase: SupabaseClient,
  orderId: string,
): Promise<void> {
  const { error } = await supabase.from("sales_orders").delete().eq("id", orderId);
  if (error) throw new Error(error.message);
}

export async function saveCommissionTiersCloud(
  supabase: SupabaseClient,
  orderedTiers: CommissionTier[],
  existingTierIds: string[],
): Promise<CommissionTier[]> {
  const nowIso = new Date().toISOString();
  const keptUuidSet = new Set(
    orderedTiers.map((t) => t.id).filter((id) => UUID_RE.test(id)),
  );
  const removedIds = existingTierIds.filter(
    (id) => UUID_RE.test(id) && !keptUuidSet.has(id),
  );

  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("commission_tiers")
      .delete()
      .in("id", removedIds);
    if (error) throw new Error(error.message);
  }

  for (let i = 0; i < orderedTiers.length; i += 1) {
    const tier = orderedTiers[i];
    const rowPayload = {
      name: tier.name.trim(),
      min_amount: tier.minAmount,
      max_amount: tier.maxAmount,
      rate: tier.rate,
      sort_order: i + 1,
      updated_at: nowIso,
    };

    if (UUID_RE.test(tier.id)) {
      const { error } = await supabase
        .from("commission_tiers")
        .update(rowPayload)
        .eq("id", tier.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from("commission_tiers").insert(rowPayload);
      if (error) throw new Error(error.message);
    }
  }

  const { data, error } = await supabase
    .from("commission_tiers")
    .select("id, name, min_amount, max_amount, rate, sort_order, updated_at")
    .order("sort_order", { ascending: true });

  if (error) throw new Error(error.message);
  return ((data ?? []) as TierRow[]).map(mapTier);
}

export async function updateEmployeeCloud(
  supabase: SupabaseClient,
  employeeId: string,
  patch: { active?: boolean; role?: UserRole; team?: string },
): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", employeeId);
  if (error) throw new Error(error.message);
}

export async function insertAuditLogCloud(
  supabase: SupabaseClient,
  actor: Employee,
  action: string,
  target: string,
  detail: string,
): Promise<AuditLog | null> {
  const { data, error } = await supabase
    .from("audit_logs")
    .insert({
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: actor.role,
      action,
      target,
      detail,
    })
    .select("id, created_at, actor_id, actor_name, actor_role, action, target, detail")
    .single();

  if (error) return null;
  return mapAuditLog(data as AuditLogRow);
}
