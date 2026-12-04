import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/supabase/config";

/**
 * 创建浏览器端 Supabase 客户端（用于 Client Components 中的登录、查询与写入）
 */
export function createSupabaseBrowserClient() {
  const { url, publishableKey } = getSupabaseEnv();
  if (!url || !publishableKey) {
    throw new Error("尚未配置 Supabase 环境变量（NEXT_PUBLIC_SUPABASE_URL / PUBLISHABLE_KEY）");
  }
  return createBrowserClient(url, publishableKey);
}
