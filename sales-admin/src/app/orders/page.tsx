"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/layout/AdminShell";
import { WeekSelector } from "@/components/WeekSelector";
import {
  calculateOrderCommission,
  formatCurrency,
  formatRate,
} from "@/lib/commission";
import { useAppStore, type OrderInput } from "@/lib/store";
import { isDateInWeek } from "@/lib/week";
import type { SalesOrder } from "@/types/domain";

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export default function OrdersPage() {
  const { state, currentUser, todayDate, currentWeekStart, addOrder, updateOrder, deleteOrder } = useAppStore();
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const weekStart = selectedWeekStart ?? currentWeekStart;
  const [searchQuery, setSearchQuery] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesOrder | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const activeSales = useMemo(
    () => state.employees.filter((e) => e.role === "sales" && e.active),
    [state.employees],
  );

  const [formState, setFormState] = useState<{
    employeeId: string;
    customerName: string;
    amountStr: string;
    orderDate: string;
    note: string;
  }>({
    employeeId: activeSales[0]?.id ?? "",
    customerName: "",
    amountStr: "",
    orderDate: todayDate,
    note: "",
  });
  const [formError, setFormError] = useState<string | null>(null);

  const isAdmin = currentUser?.role === "admin";

  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    state.employees.forEach((e) => map.set(e.id, e.name));
    return map;
  }, [state.employees]);

  const tierOptions = useMemo(() => {
    const set = new Set<string>();
    state.tiers.forEach((t) => set.add(t.name));
    state.orders.forEach((o) => set.add(o.tierName));
    return Array.from(set);
  }, [state.tiers, state.orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.orders.filter((order) => {
      if (!isDateInWeek(order.orderDate, weekStart)) return false;
      if (!isAdmin && currentUser && order.employeeId !== currentUser.id) {
        return false;
      }
      if (isAdmin && employeeFilter !== "all" && order.employeeId !== employeeFilter) {
        return false;
      }
      if (tierFilter !== "all" && order.tierName !== tierFilter) {
        return false;
      }
      if (q) {
        const hitCustomer = order.customerName.toLowerCase().includes(q);
        const hitOrderNo = order.orderNo.toLowerCase().includes(q);
        if (!hitCustomer && !hitOrderNo) return false;
      }
      return true;
    });
  }, [
    state.orders,
    weekStart,
    isAdmin,
    currentUser,
    employeeFilter,
    tierFilter,
    searchQuery,
  ]);

  const summary = useMemo(() => {
    const totalAmount = filteredOrders.reduce((s, o) => s + o.amount, 0);
    const totalCommission = filteredOrders.reduce((s, o) => s + o.commissionAmount, 0);
    return { count: filteredOrders.length, totalAmount, totalCommission };
  }, [filteredOrders]);

  // 录单/改单弹窗里的实时提成试算预览
  const livePreview = useMemo(() => {
    const amount = Number(formState.amountStr);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    try {
      return calculateOrderCommission(amount, state.tiers);
    } catch {
      return null;
    }
  }, [formState.amountStr, state.tiers]);

  const showToast = (msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => setBannerMsg(null), 3000);
  };

  const openCreateModal = () => {
    const defaultDate = isDateInWeek(todayDate, weekStart) ? todayDate : weekStart;
    setEditingOrder(null);
    setFormState({
      employeeId: activeSales[0]?.id ?? "",
      customerName: "",
      amountStr: "",
      orderDate: defaultDate,
      note: "",
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (order: SalesOrder) => {
    setEditingOrder(order);
    setFormState({
      employeeId: order.employeeId,
      customerName: order.customerName,
      amountStr: String(order.amount),
      orderDate: order.orderDate,
      note: order.note,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setSubmitting(true);

    try {
      const amount = Number(formState.amountStr);
      const payload: OrderInput = {
        employeeId: formState.employeeId,
        customerName: formState.customerName,
        amount,
        orderDate: formState.orderDate,
        note: formState.note,
      };

      const res = editingOrder
        ? await updateOrder(editingOrder.id, payload)
        : await addOrder(payload);

      if (!res.ok) {
        setFormError(res.error ?? "保存失败");
        return;
      }

      setModalOpen(false);
      if (res.message) showToast(res.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || submitting) return;
    setSubmitting(true);
    try {
      const res = await deleteOrder(deleteTarget.id);
      setDeleteTarget(null);
      if (res.ok && res.message) showToast(res.message);
      else if (res.error) showToast(res.error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "订单编号",
      "开单日期",
      "销售姓名",
      "客户名称",
      "成交金额(元)",
      "命中档位",
      "提成比例",
      "应发提成(元)",
      "备注",
    ];
    const rows = filteredOrders.map((o) => [
      o.orderNo,
      o.orderDate,
      employeeNameMap.get(o.employeeId) ?? o.employeeId,
      o.customerName,
      o.amount.toFixed(2),
      o.tierName,
      formatRate(o.commissionRate),
      o.commissionAmount.toFixed(2),
      o.note,
    ]);
    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `销绩通周结算_${weekStart}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("已导出本周对账 CSV 文件");
  };

  return (
    <AdminShell
      title="开单记录与周绩效结算"
      subtitle={
        isAdmin
          ? "录入成交金额自动匹配分档提成，支持筛选、修改与导出每周财务对账表"
          : "查看本人开单记录、命中价格档位与每周应得提成明细"
      }
    >
      <div className="space-y-5">
        {/* 顶部工具栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WeekSelector weekStart={weekStart} onChange={setSelectedWeekStart} />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-slate-500" />
              导出本周对账 CSV
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                录入新订单
              </button>
            )}
          </div>
        </div>

        {/* 筛选栏 + 汇总栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索客户名称或单号..."
                className="w-52 rounded-lg border border-slate-200 bg-slate-50/50 py-1.5 pr-3 pl-9 text-xs text-slate-900 outline-hidden focus:border-blue-500 focus:bg-white"
              />
            </div>

            {isAdmin && (
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                aria-label="按销售筛选"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-hidden focus:border-blue-500"
              >
                <option value="all">全部销售</option>
                {state.employees
                  .filter((e) => e.role === "sales")
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
              </select>
            )}

            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              aria-label="按档位筛选"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-hidden focus:border-blue-500"
            >
              <option value="all">全部价格档位</option>
              {tierOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            {bannerMsg && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                <Sparkles className="h-3.5 w-3.5" />
                {bannerMsg}
              </span>
            )}
            <span className="text-slate-500">
              当前共 <strong className="text-slate-900">{summary.count}</strong> 笔
            </span>
            <span className="text-slate-500">
              成交总额{" "}
              <strong className="text-slate-900">
                {formatCurrency(summary.totalAmount)}
              </strong>
            </span>
            <span className="text-slate-500">
              应发提成{" "}
              <strong className="text-emerald-700">
                {formatCurrency(summary.totalCommission)}
              </strong>
            </span>
          </div>
        </div>

        {/* 订单列表 */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {filteredOrders.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              当前筛选条件下暂无订单记录
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500">
                    <th className="px-4 py-3 font-medium">单号 / 日期</th>
                    {isAdmin && <th className="px-4 py-3 font-medium">销售</th>}
                    <th className="px-4 py-3 font-medium">客户名称</th>
                    <th className="px-4 py-3 text-right font-medium">成交金额</th>
                    <th className="px-4 py-3 font-medium">命中档位（快照）</th>
                    <th className="px-4 py-3 text-right font-medium">提成金额</th>
                    <th className="px-4 py-3 font-medium">备注</th>
                    {isAdmin && <th className="px-4 py-3 text-right font-medium">操作</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-medium text-slate-900">{order.orderNo}</div>
                        <div className="text-xs text-slate-500">{order.orderDate}</div>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {employeeNameMap.get(order.employeeId) ?? order.employeeId}
                        </td>
                      )}
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {order.customerName}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(order.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                          {order.tierName} · {formatRate(order.commissionRate)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                        {formatCurrency(order.commissionAmount)}
                      </td>
                      <td className="max-w-[180px] truncate px-4 py-3 text-xs text-slate-500">
                        {order.note || "--"}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(order)}
                              className="cursor-pointer rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              title="编辑订单"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(order)}
                              className="cursor-pointer rounded-md border border-slate-200 p-1.5 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              title="删除订单"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 新增 / 编辑订单弹窗 */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingOrder ? `编辑订单 · ${editingOrder.orderNo}` : "录入新订单"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="关闭弹窗"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOrder} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    销售人员 <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formState.employeeId}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, employeeId: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-hidden focus:border-blue-500"
                  >
                    {activeSales.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}（{emp.team}）
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    开单日期 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formState.orderDate}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, orderDate: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-hidden focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  客户名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={formState.customerName}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, customerName: e.target.value }))
                  }
                  placeholder="例如：杭州星辰科技有限公司"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  成交金额（元） <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={formState.amountStr}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, amountStr: e.target.value }))
                  }
                  placeholder="输入金额，系统自动匹配分档提成"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 tabular-nums outline-hidden focus:border-blue-500"
                />
              </div>

              {/* 实时分档试算预览 */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs">
                <div className="font-semibold text-emerald-900">实时提成试算预览</div>
                {livePreview ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <span className="text-emerald-800">
                      命中档位：<strong>{livePreview.tierName}</strong>（
                      {formatRate(livePreview.commissionRate)}）
                    </span>
                    <span className="text-sm font-bold text-emerald-700">
                      预计提成 {formatCurrency(livePreview.commissionAmount)}
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-emerald-800/80">
                    请输入大于 0 的成交金额，系统将按当前分档规则自动算出提成。
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  备注（选填）
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={formState.note}
                  onChange={(e) => setFormState((s) => ({ ...s, note: e.target.value }))}
                  placeholder="可选填合同编号或回款说明"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-hidden focus:border-blue-500"
                />
              </div>

              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  {editingOrder ? "保存修改" : "确认录入并计提"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 删除二次确认弹窗 */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">确认删除该订单？</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              将删除订单 <strong>{deleteTarget.orderNo}</strong>（客户「
              {deleteTarget.customerName}」，成交金额{" "}
              {formatCurrency(deleteTarget.amount)}），删除后本周提成汇总将同步更新。
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="cursor-pointer rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
