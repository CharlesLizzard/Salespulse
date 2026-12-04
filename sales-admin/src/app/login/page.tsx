"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Mail, ShieldCheck, UserCheck } from "lucide-react";
import { useAppStore } from "@/lib/store";

const emptySubscribe = () => () => {};

export default function LoginPage() {
  const router = useRouter();
  const { isHydrated, currentUser, state, login, quickLogin } = useAppStore();
  const isClientMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [email, setEmail] = useState("admin@salespulse.cn");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isClientMounted && isHydrated && currentUser) {
      router.replace("/");
    }
  }, [isClientMounted, isHydrated, currentUser, router]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = login(email, password);
    if (!res.ok) {
      setError(res.error ?? "登录失败");
      return;
    }
    router.push("/");
  };

  const demoAccounts = [
    {
      id: "emp-admin",
      title: "管理员视角 · 陈明远",
      subtitle: "admin@salespulse.cn / admin123",
      desc: "可排班、一键复制上周、录改订单、调提成规则",
      isAdmin: true,
    },
    {
      id: "emp-lin",
      title: "普通销售视角 · 林晚",
      subtitle: "linwan@salespulse.cn / sales123",
      desc: "仅看个人班表与本人每周开单提成明细",
      isAdmin: false,
    },
    {
      id: "emp-zhou",
      title: "普通销售视角 · 周明",
      subtitle: "zhouming@salespulse.cn / sales123",
      desc: "切换另一名销售，验证数据严格隔离",
      isAdmin: false,
    },
  ].filter((item) =>
    !isClientMounted
      ? true
      : state.employees.some((e) => e.id === item.id && e.active),
  );

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid md:grid-cols-12">
        {/* 左侧品牌与说明区 */}
        <div className="flex flex-col justify-between bg-slate-900 p-8 text-white md:col-span-5">
          <div>
            <div className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
                SP
              </div>
              <span className="text-lg font-semibold tracking-tight">销绩通 SalesPulse</span>
            </div>
            <h1 className="mt-6 text-2xl font-bold leading-snug">
              销售团队周排班与分档提成后台
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              按“员工 × 周一到周日”一键完成排班，录入订单成交价自动套用阶梯提成档位，并严格隔离管理员与普通销售视角。
            </p>
          </div>

          <div className="mt-8 space-y-2.5 rounded-xl border border-slate-800 bg-slate-800/50 p-4 text-xs text-slate-300">
            <div className="font-semibold text-white">默认分档提成规则（可在后台修改）</div>
            <div className="flex justify-between">
              <span>基础档（¥5,000 以下）</span>
              <span className="font-semibold text-emerald-400">5%</span>
            </div>
            <div className="flex justify-between">
              <span>成长档（¥5,000 ~ ¥19,999）</span>
              <span className="font-semibold text-emerald-400">8%</span>
            </div>
            <div className="flex justify-between">
              <span>大单档（¥20,000 及以上）</span>
              <span className="font-semibold text-emerald-400">12%</span>
            </div>
          </div>
        </div>

        {/* 右侧登录表单与演示快捷入口 */}
        <div className="p-8 md:col-span-7">
          <h2 className="text-xl font-semibold text-slate-900">账号登录</h2>
          <p className="mt-1 text-xs text-slate-500">
            当前为 V1 本地可交互演示版，所有操作会自动保存至浏览器本地存储。
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                工作邮箱
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-hidden transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                  placeholder="请输入工作邮箱"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                登录密码
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 outline-hidden transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
                  placeholder="请输入密码"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
            >
              登录进入后台
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-7 border-t border-slate-200 pt-5">
            <div className="mb-3 text-xs font-semibold text-slate-700">
              零基础快捷体验：一键切换角色登录
            </div>
            <div className="space-y-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    quickLogin(acc.id);
                    router.push("/");
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50"
                >
                  <div className="flex items-start gap-2.5">
                    {acc.isAdmin ? (
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    ) : (
                      <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{acc.title}</div>
                      <div className="text-[11px] text-slate-500">{acc.desc}</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium text-blue-600">进入 →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
