"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { formatWeekRange, shiftWeek } from "@/lib/week";

interface WeekSelectorProps {
  weekStart: string;
  onChange: (nextWeekStart: string) => void;
}

/**
 * 统一的自然周切换器（上一周 / 本周 / 下一周 + 日期范围展示）
 */
export function WeekSelector({ weekStart, onChange }: WeekSelectorProps) {
  const { currentWeekStart } = useAppStore();
  const isCurrentWeek = weekStart === currentWeekStart;

  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-xs">
      <button
        type="button"
        onClick={() => onChange(shiftWeek(weekStart, -1))}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        aria-label="上一周"
      >
        <ChevronLeft className="h-4 w-4" />
        上一周
      </button>

      <div className="flex items-center gap-1.5 border-x border-slate-200 px-3 text-sm font-medium text-slate-800 tabular-nums">
        <Calendar className="h-4 w-4 text-blue-600" />
        <span>{formatWeekRange(weekStart)}</span>
        {isCurrentWeek && (
          <span className="ml-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
            本周
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => onChange(shiftWeek(weekStart, 1))}
        className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        aria-label="下一周"
      >
        下一周
        <ChevronRight className="h-4 w-4" />
      </button>

      {!isCurrentWeek && (
        <button
          type="button"
          onClick={() => onChange(currentWeekStart)}
          className="cursor-pointer rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
        >
          回到本周
        </button>
      )}
    </div>
  );
}
