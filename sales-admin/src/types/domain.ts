/**
 * 销绩通 SalesPulse 核心领域模型定义
 * 数据结构与阶段 3 的 Supabase PostgreSQL 5 张表一一对应
 */

export type UserRole = "admin" | "sales";

export type ShiftType = "morning" | "evening" | "full" | "off";

export interface ShiftMeta {
  label: string;
  hours: string;
  isWorking: boolean;
  badgeClass: string;
  dotClass: string;
}

export const SHIFT_META: Record<ShiftType, ShiftMeta> = {
  morning: {
    label: "早班",
    hours: "09:00 - 18:00",
    isWorking: true,
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",
    dotClass: "bg-amber-500",
  },
  evening: {
    label: "晚班",
    hours: "13:00 - 22:00",
    isWorking: true,
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100",
    dotClass: "bg-indigo-500",
  },
  full: {
    label: "全天值班",
    hours: "09:00 - 21:00",
    isWorking: true,
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100",
    dotClass: "bg-emerald-500",
  },
  off: {
    label: "休息",
    hours: "全天休息",
    isWorking: false,
    badgeClass: "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200/70",
    dotClass: "bg-slate-400",
  },
};

export interface Employee {
  id: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  team: string;
  active: boolean;
  createdAt: string;
}

export interface CommissionTier {
  id: string;
  name: string;
  /** 金额下限（含，单位：元） */
  minAmount: number;
  /** 金额上限（不含，单位：元；null 表示不封顶） */
  maxAmount: number | null;
  /** 提成比例小数（例如 0.05 表示 5%） */
  rate: number;
}

export interface ShiftRecord {
  employeeId: string;
  /** 本地日期 YYYY-MM-DD */
  date: string;
  shift: ShiftType;
}

export interface SalesOrder {
  id: string;
  orderNo: string;
  employeeId: string;
  customerName: string;
  /** 成交金额（元） */
  amount: number;
  /** 开单日期 YYYY-MM-DD */
  orderDate: string;
  /** 下单当时命中的提成档位快照，防止后续改规则篡改历史账目 */
  tierId: string;
  tierName: string;
  commissionRate: number;
  commissionAmount: number;
  note: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  detail: string;
}

export interface AppState {
  employees: Employee[];
  tiers: CommissionTier[];
  shifts: ShiftRecord[];
  orders: SalesOrder[];
  auditLogs: AuditLog[];
}
