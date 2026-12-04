"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  AppState,
  AuditLog,
  CommissionTier,
  Employee,
  SalesOrder,
  ShiftType,
  UserRole,
} from "@/types/domain";
import { calculateOrderCommission, validateCommissionTiers } from "@/lib/commission";
import { normalizeLoginAccount } from "@/lib/auth-input";
import { createSeedState } from "@/lib/seed-data";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  deleteOrderCloud,
  fetchCloudState,
  insertAuditLogCloud,
  insertOrderCloud,
  saveCommissionTiersCloud,
  updateEmployeeCloud,
  updateOrderCloud,
  upsertShiftCloud,
  upsertShiftsBatchCloud,
} from "@/lib/supabase/repository";
import { addDays, formatLocalDate, getTodayDateStr, getWeekStart, shiftWeek } from "@/lib/week";

const STORAGE_KEY = "salespulse_v1_state";
const SESSION_KEY = "salespulse_v1_user_id";
const CLOUD_MODE = isSupabaseConfigured();

export type StorageMode = "supabase" | "local";

export interface OrderInput {
  employeeId: string;
  customerName: string;
  amount: number;
  orderDate: string;
  note: string;
}

export interface NewEmployeeInput {
  name: string;
  email: string;
  team: string;
  role: UserRole;
  password?: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  team?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

interface StoreSnapshot {
  isHydrated: boolean;
  todayDate: string;
  currentWeekStart: string;
  state: AppState;
  currentUserId: string | null;
}

interface AppStoreContextValue {
  storageMode: StorageMode;
  isHydrated: boolean;
  todayDate: string;
  currentWeekStart: string;
  state: AppState;
  currentUser: Employee | null;
  login: (email: string, password: string) => Promise<ActionResult>;
  register: (input: RegisterInput) => Promise<ActionResult>;
  quickLogin: (employeeId: string) => void;
  logout: () => Promise<void>;
  setShift: (employeeId: string, date: string, shift: ShiftType) => Promise<ActionResult>;
  copyLastWeekSchedule: (targetWeekStart: string) => Promise<ActionResult>;
  addOrder: (input: OrderInput) => Promise<ActionResult>;
  updateOrder: (orderId: string, input: OrderInput) => Promise<ActionResult>;
  deleteOrder: (orderId: string) => Promise<ActionResult>;
  saveCommissionTiers: (tiers: CommissionTier[]) => Promise<ActionResult>;
  addEmployee: (input: NewEmployeeInput) => Promise<ActionResult>;
  toggleEmployeeActive: (employeeId: string) => Promise<ActionResult>;
  updateEmployeeRole: (employeeId: string, role: UserRole) => Promise<ActionResult>;
  resetDemoData: () => void;
}

const SERVER_ANCHOR_DATE = "2026-11-30";

const EMPTY_APP_STATE: AppState = {
  employees: [],
  tiers: [],
  shifts: [],
  orders: [],
  auditLogs: [],
};

const SERVER_SNAPSHOT: StoreSnapshot = {
  isHydrated: false,
  todayDate: SERVER_ANCHOR_DATE,
  currentWeekStart: SERVER_ANCHOR_DATE,
  state: createSeedState(SERVER_ANCHOR_DATE),
  currentUserId: null,
};

let clientSnapshot: StoreSnapshot | null = null;
const listeners = new Set<() => void>();
const emptySubscribe = () => () => {};

function loadClientSnapshot(): StoreSnapshot {
  if (clientSnapshot) return clientSnapshot;

  const todayDate = getTodayDateStr();
  const currentWeekStart = getWeekStart(todayDate);
  let nextState = createSeedState(todayDate);
  let nextUserId: string | null = null;

  try {
    const savedState = window.localStorage.getItem(STORAGE_KEY);
    if (savedState) {
      const parsed = JSON.parse(savedState) as AppState;
      if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.tiers)) {
        nextState = parsed;
      }
    }
    nextUserId = window.localStorage.getItem(SESSION_KEY);
  } catch {
    // 忽略损坏的本地缓存，回退至种子数据
  }

  clientSnapshot = {
    isHydrated: true,
    todayDate,
    currentWeekStart,
    state: nextState,
    currentUserId: nextUserId,
  };
  return clientSnapshot;
}

function commitSnapshot(updater: (prev: StoreSnapshot) => StoreSnapshot) {
  const base = loadClientSnapshot();
  const next = updater(base);
  clientSnapshot = next;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next.state));
    if (next.currentUserId) {
      window.localStorage.setItem(SESSION_KEY, next.currentUserId);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // 忽略存储配额或隐私模式异常
  }

  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getServerSnapshot(): StoreSnapshot {
  return SERVER_SNAPSHOT;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function formatNow(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${formatLocalDate(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeOrderNo(existingOrders: SalesOrder[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 100;
  for (const order of existingOrders) {
    const m = order.orderNo.match(/-(\d+)$/);
    if (m) {
      const num = Number(m[1]);
      if (Number.isFinite(num) && num > maxSeq && num < 999999) {
        maxSeq = num;
      }
    }
  }
  return `SP-${year}-${String(maxSeq + 1).padStart(3, "0")}`;
}

function appendLog(
  prev: AppState,
  actor: Employee,
  action: string,
  target: string,
  detail: string,
): AuditLog[] {
  const entry: AuditLog = {
    id: makeId("log"),
    timestamp: formatNow(),
    actorName: actor.name,
    actorRole: actor.role,
    action,
    target,
    detail,
  };
  return [entry, ...prev.auditLogs].slice(0, 120);
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("rate limit")) {
    return "验证邮件发送过于频繁（触发 Supabase 免费版发信限流），请稍后再试，或在 Supabase 后台关闭 Confirm email / 配置自定义 SMTP";
  }
  if (
    lower.includes("unable to validate email") ||
    lower.includes("invalid format")
  ) {
    return "账号格式不受支持，请使用英文字母/数字简写（如 sales1）或完整邮箱（如 name@qq.com）";
  }
  if (lower.includes("invalid login credentials")) {
    return "账号/邮箱或密码不正确，请核对后重试";
  }
  if (lower.includes("email not confirmed")) {
    return "该账号尚未完成邮箱验证，请先到注册邮箱点击确认链接";
  }
  if (lower.includes("user already registered")) {
    return "该账号或邮箱已注册，请直接切换到「已有账号登录」";
  }
  if (lower.includes("password should be at least")) {
    return "密码长度至少需要 6 位";
  }
  return message;
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const localSnapshot = useSyncExternalStore(
    subscribe,
    loadClientSnapshot,
    getServerSnapshot,
  );
  const isClientMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  // Supabase 云端模式状态
  const [cloudState, setCloudState] = useState<AppState>(EMPTY_APP_STATE);
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const [cloudLoaded, setCloudLoaded] = useState(false);

  const supabase = useMemo(
    () => (CLOUD_MODE && isClientMounted ? createSupabaseBrowserClient() : null),
    [isClientMounted],
  );

  const refreshCloud = useCallback(
    async (userId: string) => {
      if (!supabase) return null;
      const { state: fetched, currentProfile } = await fetchCloudState(
        supabase,
        userId,
      );
      if (currentProfile && !currentProfile.active) {
        await supabase.auth.signOut();
        setCloudUserId(null);
        setCloudState(EMPTY_APP_STATE);
        return null;
      }
      setCloudUserId(userId);
      setCloudState(fetched);
      return currentProfile;
    },
    [supabase],
  );

  useEffect(() => {
    if (!CLOUD_MODE || !supabase) return;
    let active = true;

    const init = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        if (user) {
          await refreshCloud(user.id);
        } else {
          setCloudUserId(null);
          setCloudState(EMPTY_APP_STATE);
        }
      } catch {
        if (active) {
          setCloudUserId(null);
          setCloudState(EMPTY_APP_STATE);
        }
      } finally {
        if (active) setCloudLoaded(true);
      }
    };

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        void refreshCloud(session.user.id).finally(() => {
          if (active) setCloudLoaded(true);
        });
      } else {
        setCloudUserId(null);
        setCloudState(EMPTY_APP_STATE);
        setCloudLoaded(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, refreshCloud]);

  const storageMode: StorageMode = CLOUD_MODE ? "supabase" : "local";
  const isHydrated = CLOUD_MODE ? isClientMounted && cloudLoaded : localSnapshot.isHydrated;
  const todayDate = localSnapshot.todayDate;
  const currentWeekStart = localSnapshot.currentWeekStart;
  const state = CLOUD_MODE ? cloudState : localSnapshot.state;
  const currentUserId = CLOUD_MODE ? cloudUserId : localSnapshot.currentUserId;

  const currentUser = useMemo(() => {
    if (!currentUserId) return null;
    const found = state.employees.find((e) => e.id === currentUserId && e.active);
    return found ?? null;
  }, [state.employees, currentUserId]);

  const requireAdmin = (): Employee | null => {
    if (!currentUser || currentUser.role !== "admin") return null;
    return currentUser;
  };

  const login = async (email: string, password: string): Promise<ActionResult> => {
    const accountCheck = normalizeLoginAccount(email);
    if (!accountCheck.ok) {
      return { ok: false, error: accountCheck.error };
    }
    const normalized = accountCheck.email;

    if (CLOUD_MODE && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalized,
        password,
      });
      if (error) {
        return { ok: false, error: translateAuthError(error.message) };
      }
      if (!data.user) {
        return { ok: false, error: "登录未返回用户信息" };
      }
      const profile = await refreshCloud(data.user.id);
      if (!profile) {
        return { ok: false, error: "该员工账号已被停用或未初始化档案，请联系管理员" };
      }
      return { ok: true };
    }

    const user = state.employees.find(
      (e) => e.email.toLowerCase() === normalized && e.password === password,
    );
    if (!user) {
      return { ok: false, error: "账号/邮箱或密码不正确，请重试或点击下方演示账号快捷登录" };
    }
    if (!user.active) {
      return { ok: false, error: "该员工账号已被停用，请联系管理员恢复" };
    }
    commitSnapshot((prev) => ({ ...prev, currentUserId: user.id }));
    return { ok: true };
  };

  const register = async (input: RegisterInput): Promise<ActionResult> => {
    if (!CLOUD_MODE || !supabase) {
      return { ok: false, error: "仅云端模式支持自助注册" };
    }
    const name = input.name.trim();
    const team = input.team?.trim() || "华东直销一组";
    if (!name) return { ok: false, error: "请输入姓名" };

    const accountCheck = normalizeLoginAccount(input.email);
    if (!accountCheck.ok) {
      return { ok: false, error: accountCheck.error };
    }
    const email = accountCheck.email;

    if (input.password.length < 6) {
      return { ok: false, error: "密码长度至少需要 6 位" };
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: { name, team },
      },
    });
    if (error) {
      return { ok: false, error: translateAuthError(error.message) };
    }
    if (data.session && data.user) {
      await refreshCloud(data.user.id);
      return { ok: true, message: "注册成功，已自动登录" };
    }
    return {
      ok: true,
      message: "注册成功！请先到注册邮箱点击确认链接完成激活，然后再登录进入后台。",
    };
  };

  const quickLogin = (employeeId: string) => {
    if (CLOUD_MODE) return;
    const user = state.employees.find((e) => e.id === employeeId && e.active);
    if (user) {
      commitSnapshot((prev) => ({ ...prev, currentUserId: user.id }));
    }
  };

  const logout = async () => {
    if (CLOUD_MODE && supabase) {
      await supabase.auth.signOut();
      setCloudUserId(null);
      setCloudState(EMPTY_APP_STATE);
      return;
    }
    commitSnapshot((prev) => ({ ...prev, currentUserId: null }));
  };

  const setShift = async (
    employeeId: string,
    date: string,
    shift: ShiftType,
  ): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可修改排班" };

    const targetEmp = state.employees.find((e) => e.id === employeeId);
    const empName = targetEmp?.name ?? employeeId;

    if (CLOUD_MODE && supabase) {
      try {
        await upsertShiftCloud(supabase, employeeId, date, shift, admin.id);
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "调整排班",
          `${empName} (${date})`,
          `将班次调整为：${shift}`,
        );
        setCloudState((prev) => {
          const idx = prev.shifts.findIndex(
            (s) => s.employeeId === employeeId && s.date === date,
          );
          const nextShifts = [...prev.shifts];
          if (idx >= 0) nextShifts[idx] = { employeeId, date, shift };
          else nextShifts.push({ employeeId, date, shift });
          return {
            ...prev,
            shifts: nextShifts,
            auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
          };
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "排班保存失败" };
      }
    }

    commitSnapshot((snap) => {
      const prev = snap.state;
      const idx = prev.shifts.findIndex(
        (s) => s.employeeId === employeeId && s.date === date,
      );
      const nextShifts = [...prev.shifts];
      if (idx >= 0) {
        nextShifts[idx] = { employeeId, date, shift };
      } else {
        nextShifts.push({ employeeId, date, shift });
      }
      return {
        ...snap,
        state: {
          ...prev,
          shifts: nextShifts,
          auditLogs: appendLog(
            prev,
            admin,
            "调整排班",
            `${empName} (${date})`,
            `将班次调整为：${shift}`,
          ),
        },
      };
    });
    return { ok: true };
  };

  const copyLastWeekSchedule = async (
    targetWeekStart: string,
  ): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可复制排班" };

    const prevWeekStart = shiftWeek(targetWeekStart, -1);
    const activeSales = state.employees.filter((e) => e.role === "sales" && e.active);
    if (activeSales.length === 0) {
      return { ok: false, error: "当前没有在职的普通销售账号可供排班" };
    }

    const prevMap = new Map<string, ShiftType>();
    state.shifts.forEach((s) => {
      prevMap.set(`${s.employeeId}:${s.date}`, s.shift);
    });

    let copiedFromPrevCount = 0;
    const targetDates = new Set(
      Array.from({ length: 7 }, (_, i) => addDays(targetWeekStart, i)),
    );

    const newRecords: Array<{
      employeeId: string;
      date: string;
      shift: ShiftType;
    }> = [];
    for (const emp of activeSales) {
      for (let dayIdx = 0; dayIdx < 7; dayIdx += 1) {
        const prevDate = addDays(prevWeekStart, dayIdx);
        const targetDate = addDays(targetWeekStart, dayIdx);
        const prevShift = prevMap.get(`${emp.id}:${prevDate}`);
        if (prevShift) copiedFromPrevCount += 1;
        newRecords.push({
          employeeId: emp.id,
          date: targetDate,
          shift: prevShift ?? "off",
        });
      }
    }

    if (CLOUD_MODE && supabase) {
      try {
        await upsertShiftsBatchCloud(
          supabase,
          newRecords.map((r) => ({
            employee_id: r.employeeId,
            shift_date: r.date,
            shift_type: r.shift,
            updated_by: admin.id,
          })),
        );
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "复制上周排班",
          `${targetWeekStart} 周排班`,
          `从 ${prevWeekStart} 周复制了 ${activeSales.length} 名在职销售的 7 天班表`,
        );
        setCloudState((prev) => {
          const remaining = prev.shifts.filter((s) => !targetDates.has(s.date));
          return {
            ...prev,
            shifts: [...remaining, ...newRecords],
            auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
          };
        });
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "复制排班失败" };
      }
    } else {
      commitSnapshot((snap) => {
        const prev = snap.state;
        const remaining = prev.shifts.filter((s) => !targetDates.has(s.date));
        return {
          ...snap,
          state: {
            ...prev,
            shifts: [...remaining, ...newRecords],
            auditLogs: appendLog(
              prev,
              admin,
              "复制上周排班",
              `${targetWeekStart} 周排班`,
              `从 ${prevWeekStart} 周复制了 ${activeSales.length} 名在职销售的 7 天班表`,
            ),
          },
        };
      });
    }

    if (copiedFromPrevCount === 0) {
      return {
        ok: true,
        message: "上周暂无历史排班记录，已为本周生成默认班次（休息），可直接点击格子调整",
      };
    }

    return {
      ok: true,
      message: `已将上周班表复制到本周（共更新 ${activeSales.length * 7} 个排班格）`,
    };
  };

  const addOrder = async (input: OrderInput): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可录入订单" };

    const customerName = input.customerName.trim();
    if (!customerName) return { ok: false, error: "请填写客户名称" };
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { ok: false, error: "成交金额必须大于 0" };
    }

    let calc;
    try {
      calc = calculateOrderCommission(input.amount, state.tiers);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "提成计算失败" };
    }

    const emp = state.employees.find((e) => e.id === input.employeeId);
    if (!emp) return { ok: false, error: "请选择有效的销售人员" };

    const roundedAmount = Math.round(input.amount * 100) / 100;
    const orderNo = makeOrderNo(state.orders);

    if (CLOUD_MODE && supabase) {
      try {
        const created = await insertOrderCloud(
          supabase,
          {
            orderNo,
            employeeId: input.employeeId,
            customerName,
            amount: roundedAmount,
            orderDate: input.orderDate,
            note: input.note.trim(),
          },
          calc,
        );
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "录入订单",
          `${created.orderNo} (${emp.name})`,
          `客户「${customerName}」，成交 ¥${created.amount}，命中${calc.tierName}，提成 ¥${calc.commissionAmount}`,
        );
        setCloudState((prev) => ({
          ...prev,
          orders: [created, ...prev.orders],
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return { ok: true, message: `已录入订单 ${created.orderNo}` };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "订单录入失败" };
      }
    }

    const newOrder: SalesOrder = {
      id: makeId("ord"),
      orderNo,
      employeeId: input.employeeId,
      customerName,
      amount: roundedAmount,
      orderDate: input.orderDate,
      tierId: calc.tierId,
      tierName: calc.tierName,
      commissionRate: calc.commissionRate,
      commissionAmount: calc.commissionAmount,
      note: input.note.trim(),
      createdAt: formatNow(),
    };

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        orders: [newOrder, ...snap.state.orders],
        auditLogs: appendLog(
          snap.state,
          admin,
          "录入订单",
          `${newOrder.orderNo} (${emp.name})`,
          `客户「${customerName}」，成交 ¥${newOrder.amount}，命中${calc.tierName}，提成 ¥${calc.commissionAmount}`,
        ),
      },
    }));

    return { ok: true, message: `已录入订单 ${newOrder.orderNo}` };
  };

  const updateOrder = async (
    orderId: string,
    input: OrderInput,
  ): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可编辑订单" };

    const existing = state.orders.find((o) => o.id === orderId);
    if (!existing) return { ok: false, error: "未找到该订单记录" };

    const customerName = input.customerName.trim();
    if (!customerName) return { ok: false, error: "请填写客户名称" };
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { ok: false, error: "成交金额必须大于 0" };
    }

    let calc;
    try {
      calc = calculateOrderCommission(input.amount, state.tiers);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "提成计算失败" };
    }

    const emp = state.employees.find((e) => e.id === input.employeeId);
    if (!emp) return { ok: false, error: "请选择有效的销售人员" };

    const roundedAmount = Math.round(input.amount * 100) / 100;

    if (CLOUD_MODE && supabase) {
      try {
        const updated = await updateOrderCloud(
          supabase,
          orderId,
          {
            employeeId: input.employeeId,
            customerName,
            amount: roundedAmount,
            orderDate: input.orderDate,
            note: input.note.trim(),
          },
          calc,
        );
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "编辑订单",
          `${existing.orderNo} (${emp.name})`,
          `金额更新为 ¥${updated.amount}，重算提成 ¥${updated.commissionAmount}`,
        );
        setCloudState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? updated : o)),
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return { ok: true, message: `已更新订单 ${existing.orderNo}` };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "订单更新失败" };
      }
    }

    const updated: SalesOrder = {
      ...existing,
      employeeId: input.employeeId,
      customerName,
      amount: roundedAmount,
      orderDate: input.orderDate,
      note: input.note.trim(),
      tierId: calc.tierId,
      tierName: calc.tierName,
      commissionRate: calc.commissionRate,
      commissionAmount: calc.commissionAmount,
    };

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        orders: snap.state.orders.map((o) => (o.id === orderId ? updated : o)),
        auditLogs: appendLog(
          snap.state,
          admin,
          "编辑订单",
          `${existing.orderNo} (${emp.name})`,
          `金额更新为 ¥${updated.amount}，重算提成 ¥${updated.commissionAmount}`,
        ),
      },
    }));

    return { ok: true, message: `已更新订单 ${existing.orderNo}` };
  };

  const deleteOrder = async (orderId: string): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可删除订单" };

    const existing = state.orders.find((o) => o.id === orderId);
    if (!existing) return { ok: false, error: "未找到该订单" };

    if (CLOUD_MODE && supabase) {
      try {
        await deleteOrderCloud(supabase, orderId);
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "删除订单",
          existing.orderNo,
          `删除客户「${existing.customerName}」成交额 ¥${existing.amount} 的记录`,
        );
        setCloudState((prev) => ({
          ...prev,
          orders: prev.orders.filter((o) => o.id !== orderId),
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return { ok: true, message: `已删除订单 ${existing.orderNo}` };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "删除失败" };
      }
    }

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        orders: snap.state.orders.filter((o) => o.id !== orderId),
        auditLogs: appendLog(
          snap.state,
          admin,
          "删除订单",
          existing.orderNo,
          `删除客户「${existing.customerName}」成交额 ¥${existing.amount} 的记录`,
        ),
      },
    }));

    return { ok: true, message: `已删除订单 ${existing.orderNo}` };
  };

  const saveCommissionTiers = async (
    tiers: CommissionTier[],
  ): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可修改提成规则" };

    const validation = validateCommissionTiers(tiers);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    const ordered = [...tiers].sort((a, b) => a.minAmount - b.minAmount);
    const summary = ordered
      .map((t) => `${t.name} ${Math.round(t.rate * 1000) / 10}%`)
      .join(" / ");

    if (CLOUD_MODE && supabase) {
      try {
        const savedTiers = await saveCommissionTiersCloud(
          supabase,
          ordered,
          state.tiers.map((t) => t.id),
        );
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "更新提成规则",
          "分档提成配置",
          `保存 ${savedTiers.length} 档规则：${summary}（不影响历史订单快照）`,
        );
        setCloudState((prev) => ({
          ...prev,
          tiers: savedTiers,
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return { ok: true, message: "提成规则已保存到云端，新录入订单将立即按新规则计提" };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "规则保存失败" };
      }
    }

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        tiers: ordered,
        auditLogs: appendLog(
          snap.state,
          admin,
          "更新提成规则",
          "分档提成配置",
          `保存 ${ordered.length} 档规则：${summary}（不影响历史订单快照）`,
        ),
      },
    }));

    return { ok: true, message: "提成规则已保存，新录入的订单将立即按新规则计提" };
  };

  const addEmployee = async (input: NewEmployeeInput): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可新增员工" };

    if (CLOUD_MODE) {
      return {
        ok: false,
        error:
          "云端模式下请让新员工在登录页点击「注册新账号」自行注册，注册后会自动出现在员工列表中",
      };
    }

    const name = input.name.trim();
    const team = input.team.trim() || "华东直销一组";

    if (!name) return { ok: false, error: "请输入员工姓名" };
    const accountCheck = normalizeLoginAccount(input.email);
    if (!accountCheck.ok) {
      return { ok: false, error: accountCheck.error };
    }
    const email = accountCheck.email;

    if (state.employees.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: "该账号/邮箱已存在，请更换" };
    }

    const newEmp: Employee = {
      id: makeId("emp"),
      name,
      email,
      password: input.password?.trim() || "sales123",
      role: input.role,
      team,
      active: true,
      createdAt: formatLocalDate(new Date()),
    };

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        employees: [...snap.state.employees, newEmp],
        auditLogs: appendLog(
          snap.state,
          admin,
          "新增员工",
          `${name} (${email})`,
          `角色：${input.role === "admin" ? "管理员" : "普通销售"}，团队：${team}`,
        ),
      },
    }));

    return { ok: true, message: `已添加员工 ${name}（默认密码：${newEmp.password}）` };
  };

  const toggleEmployeeActive = async (employeeId: string): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可调整员工状态" };

    if (employeeId === admin.id) {
      return { ok: false, error: "不能停用当前正在登录的管理员账号" };
    }

    const target = state.employees.find((e) => e.id === employeeId);
    if (!target) return { ok: false, error: "未找到该员工" };

    const nextActive = !target.active;

    if (CLOUD_MODE && supabase) {
      try {
        await updateEmployeeCloud(supabase, employeeId, { active: nextActive });
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          nextActive ? "启用员工" : "停用员工",
          target.name,
          nextActive ? "恢复账号登录与排班" : "停用账号（保留历史订单记录）",
        );
        setCloudState((prev) => ({
          ...prev,
          employees: prev.employees.map((e) =>
            e.id === employeeId ? { ...e, active: nextActive } : e,
          ),
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return { ok: true, message: `已${nextActive ? "启用" : "停用"} ${target.name}` };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "状态更新失败" };
      }
    }

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        employees: snap.state.employees.map((e) =>
          e.id === employeeId ? { ...e, active: nextActive } : e,
        ),
        auditLogs: appendLog(
          snap.state,
          admin,
          nextActive ? "启用员工" : "停用员工",
          target.name,
          nextActive ? "恢复账号登录与排班" : "停用账号（保留历史订单记录）",
        ),
      },
    }));

    return { ok: true, message: `已${nextActive ? "启用" : "停用"} ${target.name}` };
  };

  const updateEmployeeRole = async (
    employeeId: string,
    role: UserRole,
  ): Promise<ActionResult> => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可调整员工角色" };

    if (employeeId === admin.id) {
      return { ok: false, error: "不能修改当前正在登录的管理员自身角色" };
    }

    const target = state.employees.find((e) => e.id === employeeId);
    if (!target) return { ok: false, error: "未找到该员工" };

    if (CLOUD_MODE && supabase) {
      try {
        await updateEmployeeCloud(supabase, employeeId, { role });
        const log = await insertAuditLogCloud(
          supabase,
          admin,
          "调整角色",
          target.name,
          `将账号角色设为：${role === "admin" ? "管理员" : "普通销售"}`,
        );
        setCloudState((prev) => ({
          ...prev,
          employees: prev.employees.map((e) =>
            e.id === employeeId ? { ...e, role } : e,
          ),
          auditLogs: log ? [log, ...prev.auditLogs].slice(0, 120) : prev.auditLogs,
        }));
        return {
          ok: true,
          message: `已将 ${target.name} 设为${role === "admin" ? "管理员" : "普通销售"}`,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "角色修改失败" };
      }
    }

    commitSnapshot((snap) => ({
      ...snap,
      state: {
        ...snap.state,
        employees: snap.state.employees.map((e) =>
          e.id === employeeId ? { ...e, role } : e,
        ),
        auditLogs: appendLog(
          snap.state,
          admin,
          "调整角色",
          target.name,
          `将账号角色设为：${role === "admin" ? "管理员" : "普通销售"}`,
        ),
      },
    }));

    return {
      ok: true,
      message: `已将 ${target.name} 设为${role === "admin" ? "管理员" : "普通销售"}`,
    };
  };

  const resetDemoData = () => {
    if (CLOUD_MODE) return;
    const today = getTodayDateStr();
    const fresh = createSeedState(today);
    commitSnapshot((snap) => ({
      ...snap,
      todayDate: today,
      currentWeekStart: getWeekStart(today),
      state: fresh,
      currentUserId:
        snap.currentUserId &&
        fresh.employees.some((e) => e.id === snap.currentUserId)
          ? snap.currentUserId
          : "emp-admin",
    }));
  };

  return (
    <AppStoreContext.Provider
      value={{
        storageMode,
        isHydrated,
        todayDate,
        currentWeekStart,
        state,
        currentUser,
        login,
        register,
        quickLogin,
        logout,
        setShift,
        copyLastWeekSchedule,
        addOrder,
        updateOrder,
        deleteOrder,
        saveCommissionTiers,
        addEmployee,
        toggleEmployeeActive,
        updateEmployeeRole,
        resetDemoData,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore 必须在 AppStoreProvider 内部使用");
  }
  return ctx;
}
