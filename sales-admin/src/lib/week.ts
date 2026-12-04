/**
 * 自然周（周一 ~ 周日）纯本地日期工具
 * 避免使用 Date.toISOString() 造成 UTC 时区偏差导致日期偏移一天
 */

const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

export interface WeekDayInfo {
  date: string;
  weekdayLabel: string;
  shortDate: string;
  isToday: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

export function getTodayDateStr(): string {
  return formatLocalDate(new Date());
}

/**
 * 计算任意日期所属自然周的周一日期（YYYY-MM-DD）
 */
export function getWeekStart(dateStr?: string): string {
  const target = dateStr ? parseLocalDate(dateStr) : new Date();
  const day = target.getDay(); // 0=周日, 1=周一 ... 6=周六
  const diffToMonday = day === 0 ? -6 : 1 - day;
  target.setDate(target.getDate() + diffToMonday);
  return formatLocalDate(target);
}

/**
 * 返回以 weekStart（周一）为起点的 7 天信息
 */
export function getWeekDays(weekStart: string, todayDate?: string): WeekDayInfo[] {
  const today = todayDate ?? getTodayDateStr();
  return WEEKDAY_LABELS.map((weekdayLabel, idx) => {
    const date = addDays(weekStart, idx);
    const [, m, d] = date.split("-");
    return {
      date,
      weekdayLabel,
      shortDate: `${m}/${d}`,
      isToday: date === today,
    };
  });
}

export function shiftWeek(weekStart: string, deltaWeeks: number): string {
  return addDays(weekStart, deltaWeeks * 7);
}

export function formatWeekRange(weekStart: string): string {
  const sunday = addDays(weekStart, 6);
  return `${weekStart.replaceAll("-", "/")} ~ ${sunday.replaceAll("-", "/")}`;
}

export function isDateInWeek(dateStr: string, weekStart: string): boolean {
  const sunday = addDays(weekStart, 6);
  return dateStr >= weekStart && dateStr <= sunday;
}
