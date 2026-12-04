"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Search, Sparkles } from "lucide-react";
import { AdminShell } from "@/components/layout/AdminShell";
import { WeekSelector } from "@/components/WeekSelector";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { getWeekDays } from "@/lib/week";
import { SHIFT_META, type ShiftType } from "@/types/domain";

const SHIFT_OPTIONS: ShiftType[] = ["morning", "evening", "full", "off"];

export default function SchedulePage() {
  const { state, currentUser, todayDate, currentWeekStart, setShift, copyLastWeekSchedule } = useAppStore();
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const weekStart = selectedWeekStart ?? currentWeekStart;
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCell, setActiveCell] = useState<{
    employeeId: string;
    date: string;
  } | null>(null);
  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const isAdmin = currentUser?.role === "admin";
  const weekDays = useMemo(() => getWeekDays(weekStart, todayDate), [weekStart, todayDate]);

  const shiftMap = useMemo(() => {
    const map = new Map<string, ShiftType>();
    state.shifts.forEach((s) => {
      map.set(`${s.employeeId}:${s.date}`, s.shift);
    });
    return map;
  }, [state.shifts]);

  const visibleEmployees = useMemo(() => {
    const base = state.employees.filter((e) => e.role === "sales" && e.active);
    if (!isAdmin && currentUser) {
      return state.employees.filter((e) => e.id === currentUser.id);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (e) =>
        e.name.toLowerCase().includes(q) || e.team.toLowerCase().includes(q),
    );
  }, [state.employees, isAdmin, currentUser, searchQuery]);

  // 统计每天在岗总人数（仅管理员底栏展示）
  const dailyWorkingCounts = useMemo(() => {
    return weekDays.map((day) => {
      let count = 0;
      visibleEmployees.forEach((emp) => {
        const shift = shiftMap.get(`${emp.id}:${day.date}`) ?? "off";
        if (SHIFT_META[shift].isWorking) count += 1;
      });
      return count;
    });
  }, [weekDays, visibleEmployees, shiftMap]);

  const handleSelectShift = async (
    employeeId: string,
    date: string,
    shift: ShiftType,
  ) => {
    setActiveCell(null);
    const res = await setShift(employeeId, date, shift);
    setBannerMsg(res.ok ? "班次已更新" : (res.error ?? "班次更新失败"));
    setTimeout(() => setBannerMsg(null), 2500);
  };

  const handleConfirmCopyLastWeek = async () => {
    const res = await copyLastWeekSchedule(weekStart);
    setCopyDialogOpen(false);
    setBannerMsg(res.message ?? res.error ?? null);
    setTimeout(() => setBannerMsg(null), 3500);
  };

  return (
    <AdminShell
      title="员工周排班表"
      subtitle={
        isAdmin
          ? "点击任意格子即可切换早班/晚班/全天/休息，或一键复制上周排班后微调"
          : "查看你本人的每周排班安排与上班时段"
      }
    >
      <div className="space-y-5">
        {/* 顶部工具栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <WeekSelector weekStart={weekStart} onChange={setSelectedWeekStart} />
            {isAdmin && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索销售姓名或团队..."
                  className="w-52 rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-900 outline-hidden focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                />
              </div>
            )}
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setCopyDialogOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
            >
              <Copy className="h-4 w-4" />
              一键复制上周排班
            </button>
          )}
        </div>

        {/* 图例与反馈提示 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-slate-500">班次说明：</span>
            {SHIFT_OPTIONS.map((key) => {
              const meta = SHIFT_META[key];
              return (
                <div
                  key={key}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium",
                    meta.badgeClass,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} />
                  <span>{meta.label}</span>
                  <span className="opacity-75">({meta.hours})</span>
                </div>
              );
            })}
          </div>

          {bannerMsg && (
            <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              {bannerMsg}
            </div>
          )}
        </div>

        {/* 主体视图：管理员二维排班网格 vs 普通销售个人班表 */}
        {isAdmin ? (
          <div className="overflow-visible rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-600">
                    <th className="w-48 px-4 py-3 font-semibold">销售 / 本周出勤</th>
                    {weekDays.map((day) => (
                      <th
                        key={day.date}
                        className={cn(
                          "px-2 py-3 text-center font-semibold",
                          day.isToday && "bg-blue-50/70 text-blue-700",
                        )}
                      >
                        <div>{day.weekdayLabel}</div>
                        <div className="mt-0.5 text-[11px] font-normal text-slate-500 tabular-nums">
                          {day.shortDate}
                          {day.isToday ? " · 今天" : ""}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleEmployees.map((emp) => {
                    const workDays = weekDays.reduce((acc, day) => {
                      const shift = shiftMap.get(`${emp.id}:${day.date}`) ?? "off";
                      return acc + (SHIFT_META[shift].isWorking ? 1 : 0);
                    }, 0);

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/40">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{emp.name}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                            <span>{emp.team}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums">
                              在岗 {workDays} 天
                            </span>
                          </div>
                        </td>

                        {weekDays.map((day) => {
                          const currentShift =
                            shiftMap.get(`${emp.id}:${day.date}`) ?? "off";
                          const meta = SHIFT_META[currentShift];
                          const isOpen =
                            activeCell?.employeeId === emp.id &&
                            activeCell?.date === day.date;

                          return (
                            <td
                              key={day.date}
                              className={cn(
                                "relative px-2 py-2.5 text-center",
                                day.isToday && "bg-blue-50/30",
                              )}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveCell(
                                    isOpen ? null : { employeeId: emp.id, date: day.date },
                                  )
                                }
                                className={cn(
                                  "w-full cursor-pointer rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                                  meta.badgeClass,
                                  isOpen && "ring-2 ring-blue-500",
                                )}
                              >
                                {meta.label}
                              </button>

                              {isOpen && (
                                <>
                                  <div
                                    className="fixed inset-0 z-20"
                                    onClick={() => setActiveCell(null)}
                                  />
                                  <div className="absolute top-full left-1/2 z-30 mt-1 w-40 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                                    {SHIFT_OPTIONS.map((opt) => {
                                      const optMeta = SHIFT_META[opt];
                                      const selected = opt === currentShift;
                                      return (
                                        <button
                                          key={opt}
                                          type="button"
                                          onClick={() =>
                                            handleSelectShift(emp.id, day.date, opt)
                                          }
                                          className={cn(
                                            "flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                                            selected
                                              ? "bg-blue-50 font-semibold text-blue-700"
                                              : "text-slate-700 hover:bg-slate-100",
                                          )}
                                        >
                                          <span className="flex items-center gap-2">
                                            <span
                                              className={cn(
                                                "h-2 w-2 rounded-full",
                                                optMeta.dotClass,
                                              )}
                                            />
                                            {optMeta.label}
                                          </span>
                                          {selected && <Check className="h-3.5 w-3.5" />}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <td className="px-4 py-3">每日在岗人数</td>
                    {dailyWorkingCounts.map((cnt, idx) => (
                      <td key={weekDays[idx].date} className="px-2 py-3 text-center tabular-nums">
                        {cnt} 人在岗
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 text-sm font-semibold text-slate-900">
              {currentUser?.name} 的个人周排班表（只读）
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
              {weekDays.map((day) => {
                const shift =
                  (currentUser && shiftMap.get(`${currentUser.id}:${day.date}`)) || "off";
                const meta = SHIFT_META[shift];
                return (
                  <div
                    key={day.date}
                    className={cn(
                      "rounded-xl border p-4",
                      day.isToday
                        ? "border-blue-400 bg-blue-50/40 ring-1 ring-blue-400/30"
                        : "border-slate-200 bg-slate-50/50",
                    )}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{day.weekdayLabel}</span>
                      <span className="text-slate-500 tabular-nums">{day.shortDate}</span>
                    </div>
                    <div
                      className={cn(
                        "mt-3 inline-flex rounded-md border px-2.5 py-1 text-xs font-semibold",
                        meta.badgeClass,
                      )}
                    >
                      {meta.label}
                    </div>
                    <div className="mt-2 text-xs text-slate-500">{meta.hours}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 复制上周排班二次确认弹窗 */}
      {copyDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">确认复制上周排班？</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              将把上一周对应每位在职销售的周一至周日班次，覆盖复制到当前查看的这一周（之后你仍可点击任意格子单独微调）。
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCopyDialogOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmCopyLastWeek}
                className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                确认复制并覆盖本周
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
