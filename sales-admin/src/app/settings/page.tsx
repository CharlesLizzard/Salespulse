"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calculator,
  History,
  Info,
  Plus,
  Save,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  calculateOrderCommission,
  formatCurrency,
  formatRate,
} from "@/lib/commission";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { CommissionTier, UserRole } from "@/types/domain";

type SettingsTab = "tiers" | "employees" | "logs";

export default function SettingsPage() {
  const {
    state,
    currentUser,
    saveCommissionTiers,
    addEmployee,
    toggleEmployeeActive,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<SettingsTab>("tiers");
  const [draftTiers, setDraftTiers] = useState<CommissionTier[]>(() => state.tiers);
  const [tierError, setTierError] = useState<string | null>(null);
  const [tierSuccess, setTierSuccess] = useState<string | null>(null);
  const [simAmountStr, setSimAmountStr] = useState("12000");

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empForm, setEmpForm] = useState<{
    name: string;
    email: string;
    team: string;
    role: UserRole;
  }>({
    name: "",
    email: "",
    team: "华东直销一组",
    role: "sales",
  });
  const [empError, setEmpError] = useState<string | null>(null);
  const [empSuccess, setEmpSuccess] = useState<string | null>(null);

  const simPreview = useMemo(() => {
    const val = Number(simAmountStr);
    if (!Number.isFinite(val) || val <= 0) return null;
    try {
      return calculateOrderCommission(val, draftTiers);
    } catch {
      return null;
    }
  }, [simAmountStr, draftTiers]);

  // 角色拦截：普通销售无权限访问系统设置
  if (currentUser && currentUser.role !== "admin") {
    return (
      <AdminShell title="员工与提成规则" subtitle="仅管理员可访问系统规则与员工管理">
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">无访问权限</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            当前登录账号为普通销售（{currentUser.name}
            ），仅管理员可查看和修改提成档位、员工账号及操作审计日志。
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            返回我的周绩效看板
          </Link>
        </div>
      </AdminShell>
    );
  }

  const handleUpdateTier = (
    idx: number,
    patch: Partial<CommissionTier>,
  ) => {
    setTierError(null);
    setTierSuccess(null);
    setDraftTiers((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleAddTier = () => {
    setTierError(null);
    setTierSuccess(null);
    setDraftTiers((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      const splitPoint = last ? last.minAmount + 10000 : 0;
      if (last && last.maxAmount === null) {
        next[next.length - 1] = { ...last, maxAmount: splitPoint };
      }
      next.push({
        id: `tier-${Date.now()}`,
        name: `进阶档 ${next.length + 1}`,
        minAmount: splitPoint,
        maxAmount: null,
        rate: last ? Math.min(1, Number((last.rate + 0.02).toFixed(3))) : 0.05,
      });
      return next;
    });
  };

  const handleRemoveTier = (idx: number) => {
    if (draftTiers.length <= 1) return;
    setTierError(null);
    setTierSuccess(null);
    setDraftTiers((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      next[0] = { ...next[0], minAmount: 0 };
      next[next.length - 1] = { ...next[next.length - 1], maxAmount: null };
      return next;
    });
  };

  const handleSaveTiers = () => {
    setTierError(null);
    setTierSuccess(null);
    const res = saveCommissionTiers(draftTiers);
    if (!res.ok) {
      setTierError(res.error ?? "规则校验失败");
      return;
    }
    setTierSuccess(res.message ?? "保存成功");
  };

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError(null);
    const res = addEmployee(empForm);
    if (!res.ok) {
      setEmpError(res.error ?? "添加失败");
      return;
    }
    setEmpModalOpen(false);
    setEmpForm({ name: "", email: "", team: "华东直销一组", role: "sales" });
    setEmpSuccess(res.message ?? "已添加员工");
    setTimeout(() => setEmpSuccess(null), 4000);
  };

  const tabs: Array<{
    key: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "tiers", label: "分档提成规则", icon: Sliders },
    { key: "employees", label: "员工账号管理", icon: Users },
    { key: "logs", label: "操作审计日志", icon: History },
  ];

  return (
    <AdminShell
      title="员工管理与提成规则"
      subtitle="配置单笔成交价格分档比例、维护团队账号并追溯全部关键操作记录"
    >
      <div className="space-y-5">
        {/* 页签切换 */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: 分档提成规则 */}
        {activeTab === "tiers" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    单笔订单价格分档配置
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    区间按「下限含、上限不含」连续匹配，例如 ¥5,000 会命中第二档。
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddTier}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    增加一档
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTiers}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Save className="h-3.5 w-3.5" />
                    保存规则
                  </button>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="pb-2.5 font-medium">档位名称</th>
                      <th className="pb-2.5 font-medium">金额下限（含，元）</th>
                      <th className="pb-2.5 font-medium">金额上限（不含，元）</th>
                      <th className="pb-2.5 font-medium">提成比例（%）</th>
                      <th className="pb-2.5 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftTiers.map((tier, idx) => {
                      const isFirst = idx === 0;
                      const isLast = idx === draftTiers.length - 1;
                      return (
                        <tr key={tier.id}>
                          <td className="py-2.5 pr-2">
                            <input
                              type="text"
                              value={tier.name}
                              onChange={(e) =>
                                handleUpdateTier(idx, { name: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 outline-hidden focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2.5 pr-2">
                            <input
                              type="number"
                              min={0}
                              disabled={isFirst}
                              value={tier.minAmount}
                              onChange={(e) =>
                                handleUpdateTier(idx, {
                                  minAmount: Number(e.target.value),
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 tabular-nums outline-hidden focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
                            />
                          </td>
                          <td className="py-2.5 pr-2">
                            {isLast ? (
                              <span className="inline-block rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                                不封顶（∞）
                              </span>
                            ) : (
                              <input
                                type="number"
                                min={1}
                                value={tier.maxAmount ?? ""}
                                onChange={(e) =>
                                  handleUpdateTier(idx, {
                                    maxAmount:
                                      e.target.value === ""
                                        ? null
                                        : Number(e.target.value),
                                  })
                                }
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 tabular-nums outline-hidden focus:border-blue-500"
                              />
                            )}
                          </td>
                          <td className="py-2.5 pr-2">
                            <input
                              type="number"
                              min={0.1}
                              max={100}
                              step={0.1}
                              value={Math.round(tier.rate * 1000) / 10}
                              onChange={(e) =>
                                handleUpdateTier(idx, {
                                  rate: Number(e.target.value) / 100,
                                })
                              }
                              className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 tabular-nums outline-hidden focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              disabled={draftTiers.length <= 1}
                              onClick={() => handleRemoveTier(idx)}
                              className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                              title="删除档位"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {tierError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {tierError}
                </div>
              )}
              {tierSuccess && (
                <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {tierSuccess}
                </div>
              )}

              <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  <strong>历史快照保护：</strong>
                  修改并保存新规则后，只对<strong>之后新录入或重新编辑</strong>
                  的订单生效；已经成交结算的历史订单会保留成交当时的档位和提成金额，不会篡改旧账。
                </span>
              </div>
            </div>

            {/* 提成试算器 */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-semibold text-slate-900">提成试算器</h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                输入任意单笔订单成交价，即时验证当前草稿档位的计算结果。
              </p>

              <div className="mt-4">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  模拟成交金额（元）
                </label>
                <input
                  type="number"
                  min={1}
                  value={simAmountStr}
                  onChange={(e) => setSimAmountStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 tabular-nums outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                {simPreview ? (
                  <div className="space-y-2 tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-600">命中档位</span>
                      <span className="font-semibold text-slate-900">
                        {simPreview.tierName}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">适用比例</span>
                      <span className="font-semibold text-blue-700">
                        {formatRate(simPreview.commissionRate)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-emerald-200 pt-2">
                      <span className="font-medium text-emerald-900">预计提成</span>
                      <span className="text-base font-bold text-emerald-700">
                        {formatCurrency(simPreview.commissionAmount)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-slate-500">请输入有效金额以预览结果</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: 员工账号管理 */}
        {activeTab === "employees" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">销售与管理员列表</h2>
                <p className="text-xs text-slate-500">
                  停用员工后其将无法登录且不再出现在本周排班表，但历史订单会完整保留。
                </p>
              </div>
              <div className="flex items-center gap-2">
                {empSuccess && (
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                    {empSuccess}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEmpError(null);
                    setEmpModalOpen(true);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  新增员工
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="pb-2.5 font-medium">姓名</th>
                    <th className="pb-2.5 font-medium">登录邮箱</th>
                    <th className="pb-2.5 font-medium">团队</th>
                    <th className="pb-2.5 font-medium">角色</th>
                    <th className="pb-2.5 font-medium">状态</th>
                    <th className="pb-2.5 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.employees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 font-medium text-slate-900">{emp.name}</td>
                      <td className="py-3 text-xs text-slate-600">{emp.email}</td>
                      <td className="py-3 text-xs text-slate-600">{emp.team}</td>
                      <td className="py-3 text-xs">
                        <span
                          className={cn(
                            "rounded px-2 py-0.5 font-medium",
                            emp.role === "admin"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-slate-100 text-slate-700",
                          )}
                        >
                          {emp.role === "admin" ? "管理员" : "普通销售"}
                        </span>
                      </td>
                      <td className="py-3 text-xs">
                        <span
                          className={cn(
                            "rounded px-2 py-0.5 font-medium",
                            emp.active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500",
                          )}
                        >
                          {emp.active ? "在职可用" : "已停用"}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          disabled={emp.id === currentUser?.id}
                          onClick={() => toggleEmployeeActive(emp.id)}
                          className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {emp.active ? "停用" : "恢复启用"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: 操作审计日志 */}
        {activeTab === "logs" && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">系统操作审计日志</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              企业后台核心合规要求：排班改动、复制上周、订单增删改与规则变更均有据可查。
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="pb-2.5 font-medium">操作时间</th>
                    <th className="pb-2.5 font-medium">操作人</th>
                    <th className="pb-2.5 font-medium">动作</th>
                    <th className="pb-2.5 font-medium">对象</th>
                    <th className="pb-2.5 font-medium">变更详情</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 text-slate-500 tabular-nums">
                        {log.timestamp}
                      </td>
                      <td className="py-2.5 font-medium text-slate-900">
                        {log.actorName}
                      </td>
                      <td className="py-2.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-800">{log.target}</td>
                      <td className="py-2.5 text-slate-600">{log.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 新增员工弹窗 */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">新增员工账号</h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddEmployee} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  员工姓名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={empForm.name}
                  onChange={(e) =>
                    setEmpForm((s) => ({ ...s, name: e.target.value }))
                  }
                  placeholder="例如：张悦"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  登录邮箱 <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={empForm.email}
                  onChange={(e) =>
                    setEmpForm((s) => ({ ...s, email: e.target.value }))
                  }
                  placeholder="zhangyue@salespulse.cn"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    所属团队
                  </label>
                  <input
                    type="text"
                    value={empForm.team}
                    onChange={(e) =>
                      setEmpForm((s) => ({ ...s, team: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-hidden focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    账号角色
                  </label>
                  <select
                    value={empForm.role}
                    onChange={(e) =>
                      setEmpForm((s) => ({ ...s, role: e.target.value as UserRole }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-hidden focus:border-blue-500"
                  >
                    <option value="sales">普通销售</option>
                    <option value="admin">管理员</option>
                  </select>
                </div>
              </div>

              {empError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {empError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEmpModalOpen(false)}
                  className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  确认新增
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
