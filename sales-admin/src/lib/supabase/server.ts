import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * 创建服务端 Supabase 客户端（用于 Server Components、Server Actions 与 Route Handlers）
 */
export async function createSupabaseServerClient() {
  const { url, publishableKey } = getSupabaseEnv();
  if (!url || !publishableKey) {
    throw new Error("尚未配置 Supabase 环境变量（NEXT_PUBLIC_SUPABASE_URL / PUBLISHABLE_KEY）");
  }

  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // 在 Server Component 渲染阶段调用 setAll 可安全忽略（会话刷新由 Proxy/Middleware 接管）
        }
      },
    },
  });
}
