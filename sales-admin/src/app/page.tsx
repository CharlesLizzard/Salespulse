"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CircleDollarSign,
  ReceiptText,
  TrendingUp,
} from "lucide-react";
import { AdminShell } from "@/components/layout/AdminShell";
import { WeekSelector } from "@/components/WeekSelector";
import { formatCurrency, formatRate, sortTiers } from "@/lib/commission";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { getWeekDays, isDateInWeek } from "@/lib/week";
import { SHIFT_META, type ShiftType } from "@/types/domain";

export default function DashboardPage() {
  const { state, currentUser, todayDate, currentWeekStart } = useAppStore();
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const weekStart = selectedWeekStart ?? currentWeekStart;

  const isAdmin = currentUser?.role === "admin";
  const weekDays = useMemo(() => getWeekDays(weekStart, todayDate), [weekStart, todayDate]);

  // 角色隔离：管理员看全队订单，普通销售只看自己
  const scopedOrders = useMemo(() => {
    return state.orders.filter((order) => {
      if (!isDateInWeek(order.orderDate, weekStart)) return false;
      if (!isAdmin && currentUser) {
        return order.employeeId === currentUser.id;
      }
      return true;
    });
  }, [state.orders, weekStart, isAdmin, currentUser]);

  const kpi = useMemo(() => {
    const totalAmount = scopedOrders.reduce((sum, o) => sum + o.amount, 0);
    const totalCommission = scopedOrders.reduce((sum, o) => sum + o.commissionAmount, 0);
    const orderCount = scopedOrders.length;
    const avgOrder = orderCount > 0 ? totalAmount / orderCount : 0;
    return { totalAmount, totalCommission, orderCount, avgOrder };
  }, [scopedOrders]);

  // 按档位汇总（兼容已配置档位与历史订单快照名称）
  const tierBreakdown = useMemo(() => {
    const orderedTiers = sortTiers(state.tiers);
    const map = new Map<
      string,
      { name: string; rate: number; count: number; amount: number; commission: number }
    >();

    orderedTiers.forEach((t) => {
      map.set(t.name, {
        name: t.name,
        rate: t.rate,
        count: 0,
        amount: 0,
        commission: 0,
      });
    });

    scopedOrders.forEach((order) => {
      const existing = map.get(order.tierName);
      if (existing) {
        existing.count += 1;
        existing.amount += order.amount;
        existing.commission += order.commissionAmount;
      } else {
        map.set(order.tierName, {
          name: order.tierName,
          rate: order.commissionRate,
          count: 1,
          amount: order.amount,
          commission: order.commissionAmount,
        });
      }
    });

    return Array.from(map.values());
  }, [scopedOrders, state.tiers]);

  // 管理员：销售本周排班在岗天数 + 绩效排行榜
  const leaderboard = useMemo(() => {
    if (!isAdmin) return [];
    const salesEmployees = state.employees.filter((e) => e.role === "sales" && e.active);
    const weekDateSet = new Set(weekDays.map((d) => d.date));

    const shiftDaysByEmp = new Map<string, number>();
    state.shifts.forEach((s) => {
      if (weekDateSet.has(s.date) && SHIFT_META[s.shift].isWorking) {
        shiftDaysByEmp.set(s.employeeId, (shiftDaysByEmp.get(s.employeeId) ?? 0) + 1);
      }
    });

    const statsByEmp = new Map<
      string,
      { orderCount: number; totalAmount: number; totalCommission: number }
    >();
    scopedOrders.forEach((o) => {
      const cur = statsByEmp.get(o.employeeId) ?? {
        orderCount: 0,
        totalAmount: 0,
        totalCommission: 0,
      };
      cur.orderCount += 1;
      cur.totalAmount += o.amount;
      cur.totalCommission += o.commissionAmount;
      statsByEmp.set(o.employeeId, cur);
    });

    return salesEmployees
      .map((emp) => {
        const st = statsByEmp.get(emp.id) ?? {
          orderCount: 0,
          totalAmount: 0,
          totalCommission: 0,
        };
        return {
          employee: emp,
          workDays: shiftDaysByEmp.get(emp.id) ?? 0,
          ...st,
        };
      })
      .sort((a, b) => b.totalCommission - a.totalCommission || b.totalAmount - a.totalAmount);
  }, [isAdmin, state.employees, state.shifts, scopedOrders, weekDays]);

  // 普通销售：个人本周班表速览
  const personalWeekShifts = useMemo(() => {
    if (isAdmin || !currentUser) return [];
    const map = new Map<string, ShiftType>();
    state.shifts.forEach((s) => {
      if (s.employeeId === currentUser.id) {
        map.set(s.date, s.shift);
      }
    });
    return weekDays.map((day) => ({
      ...day,
      shift: map.get(day.date) ?? ("off" as ShiftType),
    }));
  }, [isAdmin, currentUser, state.shifts, weekDays]);

  return (
    <AdminShell
      title={isAdmin ? "周绩效看板（全队总览）" : `周绩效看板（${currentUser?.name ?? ""}）`}
      subtitle="按自然周统计单笔订单分档提成、排班出勤与业绩分布"
    >
      <div className="space-y-6">
        {/* 顶部操作栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WeekSelector weekStart={weekStart} onChange={setSelectedWeekStart} />
          <div className="flex items-center gap-2">
            <Link
              href="/schedule"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <CalendarDays className="h-4 w-4 text-blue-600" />
              {isAdmin ? "去排班" : "查看我的排班"}
            </Link>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
            >
              <ReceiptText className="h-4 w-4" />
              {isAdmin ? "录入订单 / 结算" : "查看我的提成明细"}
            </Link>
          </div>
        </div>

        {/* 4 个核心 KPI 卡片 */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                {isAdmin ? "本周团队总成交额" : "我本周的总成交额"}
              </span>
              <CircleDollarSign className="h-4 w-4 text-blue-600" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatCurrency(kpi.totalAmount)}
            </div>
            <p className="mt-1 text-xs text-slate-500">按开单日期归属自然周</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">本周成交单数</span>
              <ReceiptText className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpi.orderCount} 单
            </div>
            <p className="mt-1 text-xs text-slate-500">每单自动匹配单笔价格档位</p>
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-emerald-800">
                {isAdmin ? "本周应发总提成" : "我本周的预计提成"}
              </span>
              <Award className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight text-emerald-700 tabular-nums">
              {formatCurrency(kpi.totalCommission)}
            </div>
            <p className="mt-1 text-xs text-emerald-700/80">精确到分，支持导出对账</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">平均客单价</span>
              <TrendingUp className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatCurrency(kpi.avgOrder)}
            </div>
            <p className="mt-1 text-xs text-slate-500">高客单价适用更高提成档位</p>
          </div>
        </div>

        {/* 普通销售专属：本周个人班表速览 */}
        {!isAdmin && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">我本周的排班安排</h2>
                <p className="text-xs text-slate-500">如需调班请联系管理员修改</p>
              </div>
              <Link
                href="/schedule"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                展开详情 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {personalWeekShifts.map((day) => {
                const meta = SHIFT_META[day.shift];
                return (
                  <div
                    key={day.date}
                    className={cn(
                      "rounded-lg border p-3",
                      day.isToday
                        ? "border-blue-400 bg-blue-50/40 ring-1 ring-blue-400/30"
                        : "border-slate-200 bg-slate-50/50",
                    )}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{day.weekdayLabel}</span>
                      <span className="text-slate-500 tabular-nums">{day.shortDate}</span>
                    </div>
                    <div
                      className={cn(
                        "mt-2 inline-flex rounded-md border px-2 py-0.5 text-xs font-medium",
                        meta.badgeClass,
                      )}
                    >
                      {meta.label}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">{meta.hours}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 主内容双栏：价格档位分布 + 团队排行或个人近期开单 */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <h2 className="text-sm font-semibold text-slate-900">各价格档位成交分布</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              直观查看高客单与基础单在本周业绩中的占比
            </p>

            <div className="mt-5 space-y-4">
              {tierBreakdown.map((item) => {
                const pct =
                  kpi.totalAmount > 0 ? Math.round((item.amount / kpi.totalAmount) * 100) : 0;
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">{item.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {formatRate(item.rate)}
                        </span>
                        <span className="text-slate-500">{item.count} 单</span>
                      </div>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(item.amount)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>金额占比 {pct}%</span>
                      <span className="text-emerald-700">
                        对应提成 {formatCurrency(item.commission)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            {isAdmin ? (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      销售周绩效核算表
                    </h2>
                    <p className="text-xs text-slate-500">
                      结合本周排班在岗天数与实得提成，按应发提成降序排列
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="pb-2.5 font-medium">销售</th>
                        <th className="pb-2.5 font-medium">团队</th>
                        <th className="pb-2.5 text-center font-medium">本周排班</th>
                        <th className="pb-2.5 text-right font-medium">单量</th>
                        <th className="pb-2.5 text-right font-medium">成交总额</th>
                        <th className="pb-2.5 text-right font-medium">应发提成</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {leaderboard.map((row) => (
                        <tr key={row.employee.id} className="hover:bg-slate-50/80">
                          <td className="py-3 font-medium text-slate-900">
                            {row.employee.name}
                          </td>
                          <td className="py-3 text-xs text-slate-500">{row.employee.team}</td>
                          <td className="py-3 text-center tabular-nums">
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                              {row.workDays} 天
                            </span>
                          </td>
                          <td className="py-3 text-right text-slate-700 tabular-nums">
                            {row.orderCount}
                          </td>
                          <td className="py-3 text-right font-medium text-slate-900 tabular-nums">
                            {formatCurrency(row.totalAmount)}
                          </td>
                          <td className="py-3 text-right font-semibold text-emerald-700 tabular-nums">
                            {formatCurrency(row.totalCommission)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">我本周的开单明细</h2>
                    <p className="text-xs text-slate-500">仅展示本人成交的订单与提成快照</p>
                  </div>
                  <Link
                    href="/orders"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                  >
                    全部明细 <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {scopedOrders.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
                    本周暂未录入你的开单记录
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="pb-2.5 font-medium">客户</th>
                          <th className="pb-2.5 font-medium">开单日期</th>
                          <th className="pb-2.5 font-medium">命中档位</th>
                          <th className="pb-2.5 text-right font-medium">成交金额</th>
                          <th className="pb-2.5 text-right font-medium">提成</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {scopedOrders.map((order) => (
                          <tr key={order.id} className="hover:bg-slate-50/80">
                            <td className="py-3 font-medium text-slate-900">
                              {order.customerName}
                            </td>
                            <td className="py-3 text-xs text-slate-500 tabular-nums">
                              {order.orderDate}
                            </td>
                            <td className="py-3 text-xs">
                              <span className="rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700">
                                {order.tierName} · {formatRate(order.commissionRate)}
                              </span>
                            </td>
                            <td className="py-3 text-right font-medium text-slate-900 tabular-nums">
                              {formatCurrency(order.amount)}
                            </td>
                            <td className="py-3 text-right font-semibold text-emerald-700 tabular-nums">
                              {formatCurrency(order.commissionAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
