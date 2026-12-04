"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  Cloud,
  LogOut,
  Menu,
  ReceiptText,
  RotateCcw,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "周绩效看板", icon: BarChart3 },
  { href: "/schedule", label: "员工周排班", icon: CalendarDays },
  { href: "/orders", label: "开单与绩效结算", icon: ReceiptText },
  { href: "/settings", label: "员工与提成规则", icon: Settings, adminOnly: true },
];

const emptySubscribe = () => () => {};

export function AdminShell({
  title,
  subtitle,
  beforeLeave,
  children,
}: {
  title: string;
  subtitle?: string;
  beforeLeave?: (proceed: () => void) => boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    storageMode,
    isHydrated,
    currentUser,
    state,
    quickLogin,
    logout,
    resetDemoData,
  } = useAppStore();
  const isCloud = storageMode === "supabase";

  const isClientMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isClientMounted && isHydrated && !currentUser) {
      router.replace("/login");
    }
  }, [isClientMounted, isHydrated, currentUser, router]);

  if (!isClientMounted || !isHydrated || !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-500 shadow-xs">
          正在加载工作台...
        </div>
      </div>
    );
  }

  const isAdmin = currentUser.role === "admin";
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const activeUsers = state.employees.filter((e) => e.active);

  const runWithGuard = (action: () => void) => {
    if (beforeLeave && !beforeLeave(action)) {
      return;
    }
    action();
  };

  const handleReset = () => {
    resetDemoData();
    setToastMsg("已恢复初始演示数据");
    setTimeout(() => setToastMsg(null), 2600);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* 移动端顶部栏 */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
            SP
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">销绩通 SalesPulse</div>
            <div className="text-xs text-slate-500">
              {currentUser.name} · {isAdmin ? "管理员" : "销售人员"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          aria-label="打开导航菜单"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* 左侧导航栏 */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white shadow-xs">
            SP
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight text-slate-900">
              销绩通 SalesPulse
            </div>
            <div className="text-xs text-slate-500">销售排班与分档提成</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="主导航">
          {visibleNavItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  if (item.href !== pathname && beforeLeave) {
                    e.preventDefault();
                    runWithGuard(() => {
                      setMobileMenuOpen(false);
                      router.push(item.href);
                    });
                    return;
                  }
                  setMobileMenuOpen(false);
                }}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon
                  className={cn("h-4 w-4", active ? "text-blue-600" : "text-slate-400")}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* 当前视角提示卡片 */}
        <div className="border-t border-slate-200 p-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <ShieldCheck className="h-4 w-4 text-blue-600" />
              ) : (
                <UserCheck className="h-4 w-4 text-emerald-600" />
              )}
              <span className="text-xs font-semibold text-slate-800">
                {isAdmin ? "管理员全队视角" : "个人只读视角"}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {isAdmin
                ? "可编排全员班表、录入订单并调整提成档位。"
                : "仅展示你本人的排班、开单记录与每周提成。"}
            </p>
          </div>
        </div>
      </aside>

      {/* 移动端遮罩 */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* 右侧主内容区 */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-6 py-3.5 backdrop-blur-xs">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {toastMsg && (
              <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                {toastMsg}
              </span>
            )}

            {isCloud ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-medium text-emerald-700">
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">云端已连接</span>
                </span>
                <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
                  <span
                    className={cn(
                      "inline-block h-2 w-2 rounded-full",
                      isAdmin ? "bg-blue-600" : "bg-emerald-500",
                    )}
                  />
                  <span>
                    {currentUser.name}（{isAdmin ? "管理员" : "销售"}）
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* 演示模式快捷切换角色（方便体验管理员/销售隔离） */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSwitcherOpen((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <span
                      className={cn(
                        "inline-block h-2 w-2 rounded-full",
                        isAdmin ? "bg-blue-600" : "bg-emerald-500",
                      )}
                    />
                    <span>
                      {currentUser.name}（{isAdmin ? "管理员" : "销售"}）
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  </button>

                  {switcherOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setSwitcherOpen(false)}
                      />
                      <div className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                        <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400">
                          切换体验视角（演示快捷切换）
                        </div>
                        {activeUsers.map((emp) => (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => {
                              setSwitcherOpen(false);
                              if (emp.id !== currentUser.id) {
                                runWithGuard(() => quickLogin(emp.id));
                              }
                            }}
                            className={cn(
                              "flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                              emp.id === currentUser.id
                                ? "bg-blue-50 font-semibold text-blue-700"
                                : "text-slate-700 hover:bg-slate-100",
                            )}
                          >
                            <span>
                              {emp.name} · {emp.team}
                            </span>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px]",
                                emp.role === "admin"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-slate-100 text-slate-600",
                              )}
                            >
                              {emp.role === "admin" ? "管理员" : "销售"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => runWithGuard(handleReset)}
                  title="恢复初始演示数据"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">重置数据</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                runWithGuard(() => {
                  void logout().then(() => router.push("/login"));
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">退出</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
