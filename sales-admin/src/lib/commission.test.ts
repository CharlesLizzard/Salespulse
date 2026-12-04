import test from "node:test";
import assert from "node:assert/strict";
import {
  areCommissionTiersEqual,
  calculateOrderCommission,
  matchCommissionTier,
  validateCommissionTiers,
} from "./commission.ts";
import { normalizeLoginAccount } from "./auth-input.ts";
import { addDays, getWeekDays, getWeekStart, isDateInWeek } from "./week.ts";
import type { CommissionTier } from "../types/domain.ts";

const DEFAULT_TIERS: CommissionTier[] = [
  { id: "tier-1", name: "基础档", minAmount: 0, maxAmount: 5000, rate: 0.05 },
  { id: "tier-2", name: "成长档", minAmount: 5000, maxAmount: 20000, rate: 0.08 },
  { id: "tier-3", name: "大单档", minAmount: 20000, maxAmount: null, rate: 0.12 },
];

test("matchCommissionTier hits exact [min, max) boundaries", () => {
  assert.equal(matchCommissionTier(0, DEFAULT_TIERS)?.id, "tier-1");
  assert.equal(matchCommissionTier(4999.99, DEFAULT_TIERS)?.id, "tier-1");
  assert.equal(matchCommissionTier(5000, DEFAULT_TIERS)?.id, "tier-2");
  assert.equal(matchCommissionTier(19999.99, DEFAULT_TIERS)?.id, "tier-2");
  assert.equal(matchCommissionTier(20000, DEFAULT_TIERS)?.id, "tier-3");
  assert.equal(matchCommissionTier(85000, DEFAULT_TIERS)?.id, "tier-3");
  assert.equal(matchCommissionTier(-100, DEFAULT_TIERS), null);
});

test("calculateOrderCommission computes tier and rounds to 2 decimals", () => {
  const c1 = calculateOrderCommission(4999, DEFAULT_TIERS);
  assert.equal(c1.tierName, "基础档");
  assert.equal(c1.commissionRate, 0.05);
  assert.equal(c1.commissionAmount, 249.95);

  const c2 = calculateOrderCommission(5000, DEFAULT_TIERS);
  assert.equal(c2.tierName, "成长档");
  assert.equal(c2.commissionRate, 0.08);
  assert.equal(c2.commissionAmount, 400);

  const c3 = calculateOrderCommission(20000, DEFAULT_TIERS);
  assert.equal(c3.tierName, "大单档");
  assert.equal(c3.commissionRate, 0.12);
  assert.equal(c3.commissionAmount, 2400);

  const c4 = calculateOrderCommission(1234.56, DEFAULT_TIERS);
  assert.equal(c4.commissionAmount, 61.73);

  assert.throws(() => calculateOrderCommission(0, DEFAULT_TIERS));
  assert.throws(() => calculateOrderCommission(-50, DEFAULT_TIERS));
});

test("validateCommissionTiers accepts valid contiguous tiers and rejects gaps/overlaps", () => {
  assert.deepEqual(validateCommissionTiers(DEFAULT_TIERS), { valid: true });

  const gapTiers: CommissionTier[] = [
    { id: "t1", name: "基础档", minAmount: 0, maxAmount: 4000, rate: 0.05 },
    { id: "t2", name: "大单档", minAmount: 5000, maxAmount: null, rate: 0.12 },
  ];
  assert.equal(validateCommissionTiers(gapTiers).valid, false);

  const nonZeroStart: CommissionTier[] = [
    { id: "t1", name: "基础档", minAmount: 1000, maxAmount: null, rate: 0.05 },
  ];
  assert.equal(validateCommissionTiers(nonZeroStart).valid, false);

  const cappedLast: CommissionTier[] = [
    { id: "t1", name: "基础档", minAmount: 0, maxAmount: 5000, rate: 0.05 },
  ];
  assert.equal(validateCommissionTiers(cappedLast).valid, false);
});

test("week utilities compute Monday-to-Sunday natural week consistently", () => {
  // 2026-12-04 is Friday -> Monday is 2026-11-30, Sunday is 2026-12-06
  const weekStart = getWeekStart("2026-12-04");
  assert.equal(weekStart, "2026-11-30");

  // 2026-12-06 is Sunday -> Monday is still 2026-11-30
  assert.equal(getWeekStart("2026-12-06"), "2026-11-30");

  const days = getWeekDays(weekStart);
  assert.equal(days.length, 7);
  assert.equal(days[0].weekdayLabel, "周一");
  assert.equal(days[0].date, "2026-11-30");
  assert.equal(days[6].weekdayLabel, "周日");
  assert.equal(days[6].date, "2026-12-06");

  assert.equal(isDateInWeek("2026-11-30", weekStart), true);
  assert.equal(isDateInWeek("2026-12-06", weekStart), true);
  assert.equal(isDateInWeek(addDays(weekStart, 7), weekStart), false);
});

test("areCommissionTiersEqual compares tiers accurately with float rate tolerance", () => {
  const cloned = DEFAULT_TIERS.map((t) => ({
    ...t,
    rate: (Math.round(t.rate * 1000) / 10) / 100,
  }));
  assert.equal(areCommissionTiersEqual(DEFAULT_TIERS, cloned), true);

  const modifiedRate = DEFAULT_TIERS.map((t, i) =>
    i === 0 ? { ...t, rate: 0.06 } : t,
  );
  assert.equal(areCommissionTiersEqual(DEFAULT_TIERS, modifiedRate), false);

  const modifiedName = DEFAULT_TIERS.map((t, i) =>
    i === 1 ? { ...t, name: "进阶档" } : t,
  );
  assert.equal(areCommissionTiersEqual(DEFAULT_TIERS, modifiedName), false);

  assert.equal(areCommissionTiersEqual(DEFAULT_TIERS, DEFAULT_TIERS.slice(0, 2)), false);
});

test("normalizeLoginAccount supports short usernames and standard emails", () => {
  assert.deepEqual(normalizeLoginAccount("Admin"), {
    ok: true,
    email: "admin@salespulse.cn",
    autoCompleted: true,
  });
  assert.deepEqual(normalizeLoginAccount(" sales1 "), {
    ok: true,
    email: "sales1@salespulse.cn",
    autoCompleted: true,
  });
  assert.deepEqual(normalizeLoginAccount("ljk122300@gmail.com"), {
    ok: true,
    email: "ljk122300@gmail.com",
    autoCompleted: false,
  });
  assert.deepEqual(normalizeLoginAccount("test@abc"), {
    ok: true,
    email: "test@abc.cn",
    autoCompleted: true,
  });
  assert.equal(normalizeLoginAccount("测试账号").ok, false);
  assert.equal(normalizeLoginAccount("a b@qq.com").ok, false);
});
