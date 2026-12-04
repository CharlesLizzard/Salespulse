export const DEFAULT_ACCOUNT_DOMAIN = "salespulse.cn";

export type NormalizeAccountResult =
  | { ok: true; email: string; autoCompleted: boolean }
  | { ok: false; error: string };

/**
 * 放宽登录/注册账号输入限制：
 * - 允许直接输入简写账号（如 admin、sales1），自动补全为 @salespulse.cn；
 * - 允许输入 @ 后缺后缀的简写（如 test@abc），自动补全 .cn；
 * - 标准邮箱原样保留（去空格并转小写）。
 */
export function normalizeLoginAccount(raw: string): NormalizeAccountResult {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return { ok: false, error: "请输入账号或邮箱" };
  }
  if (/\s/.test(cleaned)) {
    return { ok: false, error: "账号或邮箱中不能包含空格" };
  }

  if (!cleaned.includes("@")) {
    if (!/^[a-z0-9._+-]{2,32}$/.test(cleaned)) {
      return {
        ok: false,
        error: "简写账号请使用 2～32 位英文字母、数字（如 admin、sales1），或输入完整邮箱",
      };
    }
    return {
      ok: true,
      email: `${cleaned}@${DEFAULT_ACCOUNT_DOMAIN}`,
      autoCompleted: true,
    };
  }

  const parts = cleaned.split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "账号格式不正确，请输入简写账号或完整邮箱" };
  }

  const [localPart, domainPart] = parts;
  let normalizedDomain = domainPart;
  let autoCompleted = false;

  if (!normalizedDomain.includes(".")) {
    normalizedDomain = `${normalizedDomain}.cn`;
    autoCompleted = true;
  }

  const email = `${localPart}@${normalizedDomain}`;
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    return {
      ok: false,
      error: "账号格式不受支持，请使用英文字母/数字简写（如 sales1）或标准邮箱",
    };
  }

  return { ok: true, email, autoCompleted };
}
