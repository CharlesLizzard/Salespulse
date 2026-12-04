import type {
  AppState,
  CommissionTier,
  Employee,
  SalesOrder,
  ShiftRecord,
  ShiftType,
} from "../types/domain";
import { calculateOrderCommission } from "./commission";
import { addDays, getWeekStart, shiftWeek } from "./week";

export const DEFAULT_TIERS: CommissionTier[] = [
  {
    id: "tier-basic",
    name: "基础档",
    minAmount: 0,
    maxAmount: 5000,
    rate: 0.05,
  },
  {
    id: "tier-growth",
    name: "成长档",
    minAmount: 5000,
    maxAmount: 20000,
    rate: 0.08,
  },
  {
    id: "tier-enterprise",
    name: "大单档",
    minAmount: 20000,
    maxAmount: null,
    rate: 0.12,
  },
];

export const DEFAULT_EMPLOYEES: Employee[] = [
  {
    id: "emp-admin",
    name: "陈明远",
    email: "admin@salespulse.cn",
    password: "admin123",
    role: "admin",
    team: "销售管理中心",
    active: true,
    createdAt: "2026-10-01",
  },
  {
    id: "emp-lin",
    name: "林晚",
    email: "linwan@salespulse.cn",
    password: "sales123",
    role: "sales",
    team: "华东直销一组",
    active: true,
    createdAt: "2026-10-08",
  },
  {
    id: "emp-zhou",
    name: "周明",
    email: "zhouming@salespulse.cn",
    password: "sales123",
    role: "sales",
    team: "华东直销一组",
    active: true,
    createdAt: "2026-10-12",
  },
  {
    id: "emp-su",
    name: "苏晴",
    email: "suqing@salespulse.cn",
    password: "sales123",
    role: "sales",
    team: "大客户拓展组",
    active: true,
    createdAt: "2026-10-20",
  },
  {
    id: "emp-lu",
    name: "陆远",
    email: "luyuan@salespulse.cn",
    password: "sales123",
    role: "sales",
    team: "华东直销一组",
    active: true,
    createdAt: "2026-11-02",
  },
  {
    id: "emp-jiang",
    name: "江涛",
    email: "jiangtao@salespulse.cn",
    password: "sales123",
    role: "sales",
    team: "大客户拓展组",
    active: true,
    createdAt: "2026-11-10",
  },
];

/**
 * 基于当前自然周动态生成演示数据，确保用户无论哪天打开都能看到本周与上周的完整班表和开单绩效。
 */
export function createSeedState(anchorDateStr?: string): AppState {
  const currentWeek = getWeekStart(anchorDateStr);
  const lastWeek = shiftWeek(currentWeek, -1);

  const lastWeekTemplates: Record<string, ShiftType[]> = {
    "emp-lin": ["morning", "morning", "full", "morning", "morning", "off", "off"],
    "emp-zhou": ["evening", "evening", "morning", "full", "evening", "off", "off"],
    "emp-su": ["full", "morning", "morning", "evening", "full", "off", "off"],
    "emp-lu": ["off", "morning", "evening", "morning", "morning", "full", "off"],
    "emp-jiang": ["morning", "off", "evening", "evening", "morning", "morning", "full"],
  };

  // 本周故意留少量班次或微调，方便用户测试“一键复制上周排班”
  const currentWeekTemplates: Record<string, ShiftType[]> = {
    "emp-lin": ["morning", "morning", "morning", "full", "morning", "off", "off"],
    "emp-zhou": ["evening", "morning", "evening", "morning", "full", "off", "off"],
    "emp-su": ["full", "morning", "off", "morning", "evening", "off", "off"],
    "emp-lu": ["morning", "evening", "morning", "off", "morning", "full", "off"],
    "emp-jiang": ["off", "morning", "evening", "morning", "morning", "off", "full"],
  };

  const shifts: ShiftRecord[] = [];
  for (const [employeeId, pattern] of Object.entries(lastWeekTemplates)) {
    pattern.forEach((shift, dayIdx) => {
      shifts.push({ employeeId, date: addDays(lastWeek, dayIdx), shift });
    });
  }
  for (const [employeeId, pattern] of Object.entries(currentWeekTemplates)) {
    pattern.forEach((shift, dayIdx) => {
      shifts.push({ employeeId, date: addDays(currentWeek, dayIdx), shift });
    });
  }

  const rawOrders: Array<{
    id: string;
    orderNo: string;
    employeeId: string;
    customerName: string;
    amount: number;
    week: "current" | "last";
    dayOffset: number;
    note: string;
  }> = [
    {
      id: "ord-101",
      orderNo: "SP-2026-101",
      employeeId: "emp-lin",
      customerName: "杭州星辰数科有限公司",
      amount: 26800,
      week: "current",
      dayOffset: 0,
      note: "年度 SaaS 企业版签约",
    },
    {
      id: "ord-102",
      orderNo: "SP-2026-102",
      employeeId: "emp-lin",
      customerName: "宁波锐驰物流",
      amount: 8400,
      week: "current",
      dayOffset: 2,
      note: "标准版增购 12 个坐席",
    },
    {
      id: "ord-103",
      orderNo: "SP-2026-103",
      employeeId: "emp-lin",
      customerName: "嘉兴优麦烘焙",
      amount: 3200,
      week: "current",
      dayOffset: 3,
      note: "入门版季度套餐",
    },
    {
      id: "ord-104",
      orderNo: "SP-2026-104",
      employeeId: "emp-su",
      customerName: "上海远景智能制造",
      amount: 42000,
      week: "current",
      dayOffset: 1,
      note: "集团多门店定制部署",
    },
    {
      id: "ord-105",
      orderNo: "SP-2026-105",
      employeeId: "emp-su",
      customerName: "苏州清源医疗器械",
      amount: 12500,
      week: "current",
      dayOffset: 3,
      note: "标准版年费续签",
    },
    {
      id: "ord-106",
      orderNo: "SP-2026-106",
      employeeId: "emp-zhou",
      customerName: "南京极光跨境电商",
      amount: 15800,
      week: "current",
      dayOffset: 0,
      note: "专业版首年签约",
    },
    {
      id: "ord-107",
      orderNo: "SP-2026-107",
      employeeId: "emp-zhou",
      customerName: "无锡瑞丰五金",
      amount: 4500,
      week: "current",
      dayOffset: 2,
      note: "基础版半年套餐",
    },
    {
      id: "ord-108",
      orderNo: "SP-2026-108",
      employeeId: "emp-lu",
      customerName: "合肥智联仓储",
      amount: 6900,
      week: "current",
      dayOffset: 1,
      note: "含首年实施服务",
    },
    {
      id: "ord-109",
      orderNo: "SP-2026-109",
      employeeId: "emp-jiang",
      customerName: "常州博远新能源",
      amount: 21500,
      week: "current",
      dayOffset: 4,
      note: "大客户年度框架首单",
    },
    {
      id: "ord-110",
      orderNo: "SP-2026-110",
      employeeId: "emp-jiang",
      customerName: "镇江盛达建材",
      amount: 2800,
      week: "current",
      dayOffset: 4,
      note: "试用转正基础版",
    },
    // 上周历史订单（方便切换周次对比）
    {
      id: "ord-091",
      orderNo: "SP-2026-091",
      employeeId: "emp-lin",
      customerName: "杭州蓝鲸教育",
      amount: 14200,
      week: "last",
      dayOffset: 1,
      note: "上周已回款",
    },
    {
      id: "ord-092",
      orderNo: "SP-2026-092",
      employeeId: "emp-zhou",
      customerName: "温州康泰医疗",
      amount: 24000,
      week: "last",
      dayOffset: 2,
      note: "上周大单结算",
    },
    {
      id: "ord-093",
      orderNo: "SP-2026-093",
      employeeId: "emp-su",
      customerName: "上海微光传媒",
      amount: 4800,
      week: "last",
      dayOffset: 3,
      note: "基础档测试单",
    },
    {
      id: "ord-094",
      orderNo: "SP-2026-094",
      employeeId: "emp-lu",
      customerName: "绍兴云织纺织",
      amount: 9600,
      week: "last",
      dayOffset: 4,
      note: "标准版年费",
    },
  ];

  const orders: SalesOrder[] = rawOrders.map((item) => {
    const baseWeek = item.week === "current" ? currentWeek : lastWeek;
    const orderDate = addDays(baseWeek, item.dayOffset);
    const calc = calculateOrderCommission(item.amount, DEFAULT_TIERS);
    return {
      id: item.id,
      orderNo: item.orderNo,
      employeeId: item.employeeId,
      customerName: item.customerName,
      amount: item.amount,
      orderDate,
      tierId: calc.tierId,
      tierName: calc.tierName,
      commissionRate: calc.commissionRate,
      commissionAmount: calc.commissionAmount,
      note: item.note,
      createdAt: `${orderDate} 15:30:00`,
    };
  });

  return {
    employees: DEFAULT_EMPLOYEES,
    tiers: DEFAULT_TIERS,
    shifts,
    orders,
    auditLogs: [
      {
        id: "log-init-1",
        timestamp: `${currentWeek} 09:00:00`,
        actorName: "陈明远",
        actorRole: "admin",
        action: "初始化规则",
        target: "分档提成规则",
        detail: "设置默认 3 档：基础档 5% / 成长档 8% / 大单档 12%",
      },
      {
        id: "log-init-2",
        timestamp: `${currentWeek} 09:05:00`,
        actorName: "陈明远",
        actorRole: "admin",
        action: "生成周排班",
        target: "全队周排班表",
        detail: "已预置本周与上周演示排班数据",
      },
    ],
  };
}
