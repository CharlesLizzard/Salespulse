import type { CommissionTier } from "../types/domain";

export interface CommissionCalculation {
  tierId: string;
  tierName: string;
  commissionRate: number;
  commissionAmount: number;
}

export interface TierValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * 将提成档位按金额下限升序排列，保证区间匹配顺序确定。
 */
export function sortTiers(tiers: CommissionTier[]): CommissionTier[] {
  return [...tiers].sort((a, b) => a.minAmount - b.minAmount);
}

/**
 * 比较两份提成档位配置是否完全一致（比例按万分之一精度对齐以避免浮点数误差）。
 */
export function areCommissionTiersEqual(
  a: CommissionTier[],
  b: CommissionTier[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((tier, idx) => {
    const other = b[idx];
    return (
      tier.id === other.id &&
      tier.name === other.name &&
      tier.minAmount === other.minAmount &&
      tier.maxAmount === other.maxAmount &&
      Math.round(tier.rate * 10000) === Math.round(other.rate * 10000)
    );
  });
}

/**
 * 根据单笔成交金额匹配对应的分档提成规则（左闭右开区间 [minAmount, maxAmount)）。
 */
export function matchCommissionTier(
  amount: number,
  tiers: CommissionTier[],
): CommissionTier | null {
  if (!Number.isFinite(amount) || amount < 0 || tiers.length === 0) {
    return null;
  }
  const ordered = sortTiers(tiers);
  return (
    ordered.find(
      (tier) =>
        amount >= tier.minAmount &&
        (tier.maxAmount === null || amount < tier.maxAmount),
    ) ?? null
  );
}

/**
 * 计算单笔订单命中的档位及四舍五入到分的提成金额。
 */
export function calculateOrderCommission(
  amount: number,
  tiers: CommissionTier[],
): CommissionCalculation {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("成交金额必须大于 0");
  }
  const tier = matchCommissionTier(amount, tiers);
  if (!tier) {
    throw new Error("未匹配到有效的提成档位，请检查提成规则配置");
  }
  const commissionAmount = Math.round(amount * tier.rate * 100) / 100;
  return {
    tierId: tier.id,
    tierName: tier.name,
    commissionRate: tier.rate,
    commissionAmount,
  };
}

/**
 * 校验提成档位配置的完整性：
 * 1. 至少保留 1 个档位；
 * 2. 首档下限必须从 0 开始；
 * 3. 相邻档位必须首尾连续（前档上限 === 后档下限），避免盲区或重叠；
 * 4. 末档上限必须为空（不封顶）；
 * 5. 提成比例必须在 (0, 1] 之间。
 */
export function validateCommissionTiers(
  tiers: CommissionTier[],
): TierValidationResult {
  if (tiers.length === 0) {
    return { valid: false, error: "至少需要保留 1 个提成档位" };
  }

  const ordered = sortTiers(tiers);

  if (ordered[0].minAmount !== 0) {
    return { valid: false, error: "第一档的金额下限必须从 ¥0 开始" };
  }

  for (let i = 0; i < ordered.length; i += 1) {
    const tier = ordered[i];
    if (!tier.name.trim()) {
      return { valid: false, error: `第 ${i + 1} 档名称不能为空` };
    }
    if (!Number.isFinite(tier.rate) || tier.rate <= 0 || tier.rate > 1) {
      return {
        valid: false,
        error: `「${tier.name}」的提成比例必须在 0.1% 到 100% 之间`,
      };
    }

    const isLast = i === ordered.length - 1;
    if (isLast) {
      if (tier.maxAmount !== null) {
        return {
          valid: false,
          error: `最后一档「${tier.name}」必须设置为不封顶（上限留空）`,
        };
      }
    } else {
      if (tier.maxAmount === null) {
        return {
          valid: false,
          error: `只有最后一档可以不封顶，请为「${tier.name}」设置金额上限`,
        };
      }
      if (tier.maxAmount <= tier.minAmount) {
        return {
          valid: false,
          error: `「${tier.name}」的金额上限必须大于下限`,
        };
      }
      const nextTier = ordered[i + 1];
      if (tier.maxAmount !== nextTier.minAmount) {
        return {
          valid: false,
          error: `「${tier.name}」的上限（¥${tier.maxAmount}）必须等于下一档「${nextTier.name}」的下限（¥${nextTier.minAmount}），不能有空档或重叠`,
        };
      }
    }
  }

  return { valid: true };
}

/**
 * 格式化人民币金额（千分位 + 两位小数）。
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * 格式化提成比例展示（例如 0.08 -> "8%"，0.085 -> "8.5%"）。
 */
export function formatRate(rate: number): string {
  const pct = Math.round(rate * 1000) / 10;
  return `${pct}%`;
}

/**
 * 格式化档位区间文本。
 */
export function formatTierRange(tier: CommissionTier): string {
  if (tier.minAmount === 0 && tier.maxAmount !== null) {
    return `¥${tier.maxAmount.toLocaleString("zh-CN")} 以下`;
  }
  if (tier.maxAmount === null) {
    return `¥${tier.minAmount.toLocaleString("zh-CN")} 及以上`;
  }
  return `¥${tier.minAmount.toLocaleString("zh-CN")} ~ ¥${(tier.maxAmount - 0.01).toLocaleString("zh-CN")}`;
}
