import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AppStoreProvider } from "@/lib/store";

export const metadata: Metadata = {
  title: "销绩通 SalesPulse - 销售团队排班与绩效统计后台",
  description: "企业级销售团队周排班、单笔订单分档提成自动核算与绩效统计后台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">
        <AppStoreProvider>
          <Suspense
            fallback={
              <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
                正在加载销绩通工作台...
              </div>
            }
          >
            {children}
          </Suspense>
        </AppStoreProvider>
      </body>
    </html>
  );
}
