"use client";

import React, { createContext, useContext, useMemo, useSyncExternalStore } from "react";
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
import { createSeedState } from "@/lib/seed-data";
import { addDays, formatLocalDate, getTodayDateStr, getWeekStart, shiftWeek } from "@/lib/week";

const STORAGE_KEY = "salespulse_v1_state";
const SESSION_KEY = "salespulse_v1_user_id";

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
  isHydrated: boolean;
  todayDate: string;
  currentWeekStart: string;
  state: AppState;
  currentUser: Employee | null;
  login: (email: string, password: string) => ActionResult;
  quickLogin: (employeeId: string) => void;
  logout: () => void;
  setShift: (employeeId: string, date: string, shift: ShiftType) => ActionResult;
  copyLastWeekSchedule: (targetWeekStart: string) => ActionResult;
  addOrder: (input: OrderInput) => ActionResult;
  updateOrder: (orderId: string, input: OrderInput) => ActionResult;
  deleteOrder: (orderId: string) => ActionResult;
  saveCommissionTiers: (tiers: CommissionTier[]) => ActionResult;
  addEmployee: (input: NewEmployeeInput) => ActionResult;
  toggleEmployeeActive: (employeeId: string) => ActionResult;
  resetDemoData: () => void;
}

const SERVER_ANCHOR_DATE = "2026-11-30";

const SERVER_SNAPSHOT: StoreSnapshot = {
  isHydrated: false,
  todayDate: SERVER_ANCHOR_DATE,
  currentWeekStart: SERVER_ANCHOR_DATE,
  state: createSeedState(SERVER_ANCHOR_DATE),
  currentUserId: null,
};

let clientSnapshot: StoreSnapshot | null = null;
const listeners = new Set<() => void>();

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

function makeOrderNo(existingCount: number): string {
  const seq = String(existingCount + 101).padStart(3, "0");
  return `SP-${new Date().getFullYear()}-${seq}`;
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

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const snapshot = useSyncExternalStore(
    subscribe,
    loadClientSnapshot,
    getServerSnapshot,
  );
  const { isHydrated, todayDate, currentWeekStart, state, currentUserId } = snapshot;

  const currentUser = useMemo(() => {
    if (!currentUserId) return null;
    const found = state.employees.find((e) => e.id === currentUserId && e.active);
    return found ?? null;
  }, [state.employees, currentUserId]);

  const requireAdmin = (): Employee | null => {
    if (!currentUser || currentUser.role !== "admin") return null;
    return currentUser;
  };

  const login = (email: string, password: string): ActionResult => {
    const normalized = email.trim().toLowerCase();
    const user = state.employees.find(
      (e) => e.email.toLowerCase() === normalized && e.password === password,
    );
    if (!user) {
      return { ok: false, error: "邮箱或密码不正确，请重试或点击下方演示账号快捷登录" };
    }
    if (!user.active) {
      return { ok: false, error: "该员工账号已被停用，请联系管理员恢复" };
    }
    commitSnapshot((prev) => ({ ...prev, currentUserId: user.id }));
    return { ok: true };
  };

  const quickLogin = (employeeId: string) => {
    const user = state.employees.find((e) => e.id === employeeId && e.active);
    if (user) {
      commitSnapshot((prev) => ({ ...prev, currentUserId: user.id }));
    }
  };

  const logout = () => {
    commitSnapshot((prev) => ({ ...prev, currentUserId: null }));
  };

  const setShift = (
    employeeId: string,
    date: string,
    shift: ShiftType,
  ): ActionResult => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可修改排班" };

    const targetEmp = state.employees.find((e) => e.id === employeeId);
    const empName = targetEmp?.name ?? employeeId;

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

  const copyLastWeekSchedule = (targetWeekStart: string): ActionResult => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可复制排班" };

    const prevWeekStart = shiftWeek(targetWeekStart, -1);
    const activeSales = state.employees.filter((e) => e.role === "sales" && e.active);

    const prevMap = new Map<string, ShiftType>();
    state.shifts.forEach((s) => {
      prevMap.set(`${s.employeeId}:${s.date}`, s.shift);
    });

    let copiedFromPrevCount = 0;
    const targetDates = new Set(
      Array.from({ length: 7 }, (_, i) => addDays(targetWeekStart, i)),
    );

    commitSnapshot((snap) => {
      const prev = snap.state;
      const remaining = prev.shifts.filter((s) => !targetDates.has(s.date));
      const nextWeekShifts = [...remaining];

      for (const emp of activeSales) {
        for (let dayIdx = 0; dayIdx < 7; dayIdx += 1) {
          const prevDate = addDays(prevWeekStart, dayIdx);
          const targetDate = addDays(targetWeekStart, dayIdx);
          const prevShift = prevMap.get(`${emp.id}:${prevDate}`);
          if (prevShift) copiedFromPrevCount += 1;
          nextWeekShifts.push({
            employeeId: emp.id,
            date: targetDate,
            shift: prevShift ?? "off",
          });
        }
      }

      return {
        ...snap,
        state: {
          ...prev,
          shifts: nextWeekShifts,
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

  const addOrder = (input: OrderInput): ActionResult => {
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

    const newOrder: SalesOrder = {
      id: makeId("ord"),
      orderNo: makeOrderNo(state.orders.length),
      employeeId: input.employeeId,
      customerName,
      amount: Math.round(input.amount * 100) / 100,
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

  const updateOrder = (orderId: string, input: OrderInput): ActionResult => {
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

    const updated: SalesOrder = {
      ...existing,
      employeeId: input.employeeId,
      customerName,
      amount: Math.round(input.amount * 100) / 100,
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

  const deleteOrder = (orderId: string): ActionResult => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可删除订单" };

    const existing = state.orders.find((o) => o.id === orderId);
    if (!existing) return { ok: false, error: "未找到该订单" };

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

  const saveCommissionTiers = (tiers: CommissionTier[]): ActionResult => {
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

  const addEmployee = (input: NewEmployeeInput): ActionResult => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可新增员工" };

    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const team = input.team.trim() || "华东直销一组";

    if (!name) return { ok: false, error: "请输入员工姓名" };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: "请输入有效的邮箱地址" };
    }
    if (state.employees.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: "该邮箱已存在，请更换邮箱" };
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

  const toggleEmployeeActive = (employeeId: string): ActionResult => {
    const admin = requireAdmin();
    if (!admin) return { ok: false, error: "仅管理员可调整员工状态" };

    if (employeeId === admin.id) {
      return { ok: false, error: "不能停用当前正在登录的管理员账号" };
    }

    const target = state.employees.find((e) => e.id === employeeId);
    if (!target) return { ok: false, error: "未找到该员工" };

    const nextActive = !target.active;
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

  const resetDemoData = () => {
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
        isHydrated,
        todayDate,
        currentWeekStart,
        state,
        currentUser,
        login,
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
