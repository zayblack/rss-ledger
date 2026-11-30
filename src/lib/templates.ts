import type { ThemeId } from "./themes";

export type TemplateResource = {
  name: string;
  unitLabel: string;
  unitPrice: number;
  lowStockThreshold: number;
};

export type TemplateLevel = {
  level: number;
  maxCargoValue: number;
  taxRateBps: number;
  flatFee: number;
  minTax: number;
};

export type WorkspaceTemplate = {
  id: string;
  name: string;
  description: string;
  tier: "basic" | "mid" | "premium";
  currency: string;
  theme: ThemeId;
  numberFormat?: "full" | "compact";
  perSalePayments?: boolean;
  resources: TemplateResource[];
  levels: TemplateLevel[];
};

export const TEMPLATES: WorkspaceTemplate[] = [
  {
    id: "gaming",
    name: "Gaming Seller",
    description: "Starter pack for in-game resource sellers (ore, silk, hides, crystals).",
    tier: "mid",
    currency: "Credits",
    theme: "indigo",
    resources: [
      { name: "Iron Ore", unitLabel: "units", unitPrice: 18000, lowStockThreshold: 100 },
      { name: "Raw Silk", unitLabel: "units", unitPrice: 25000, lowStockThreshold: 80 },
      { name: "Cured Hide", unitLabel: "units", unitPrice: 12000, lowStockThreshold: 150 },
      { name: "Mana Crystal", unitLabel: "units", unitPrice: 40000, lowStockThreshold: 40 },
    ],
    levels: [
      { level: 1, maxCargoValue: 100000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 2, maxCargoValue: 150000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 3, maxCargoValue: 220000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 5, maxCargoValue: 400000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 10, maxCargoValue: 1150000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 20, maxCargoValue: 2500000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
    ],
  },
  {
    id: "general",
    name: "General Seller",
    description: "A neutral starter setup you can rename to fit any product.",
    tier: "mid",
    currency: "Credits",
    theme: "blue",
    resources: [
      { name: "Widget A", unitLabel: "units", unitPrice: 10000, lowStockThreshold: 50 },
      { name: "Widget B", unitLabel: "units", unitPrice: 15000, lowStockThreshold: 40 },
      { name: "Widget C", unitLabel: "units", unitPrice: 20000, lowStockThreshold: 30 },
    ],
    levels: [
      { level: 1, maxCargoValue: 100000, taxRateBps: 2000, flatFee: 0, minTax: 0 },
      { level: 5, maxCargoValue: 400000, taxRateBps: 2000, flatFee: 0, minTax: 0 },
      { level: 10, maxCargoValue: 1000000, taxRateBps: 2000, flatFee: 0, minTax: 0 },
      { level: 20, maxCargoValue: 2500000, taxRateBps: 2000, flatFee: 0, minTax: 0 },
    ],
  },
  {
    id: "bulk",
    name: "Bulk Trader",
    description: "High-volume, low-margin setup with a large cargo cap ladder.",
    tier: "premium",
    currency: "Credits",
    theme: "violet",
    resources: [
      { name: "Bulk Ore", unitLabel: "tons", unitPrice: 5000, lowStockThreshold: 500 },
      { name: "Bulk Fiber", unitLabel: "tons", unitPrice: 3000, lowStockThreshold: 500 },
      { name: "Bulk Metal", unitLabel: "tons", unitPrice: 8000, lowStockThreshold: 300 },
    ],
    levels: [
      { level: 1, maxCargoValue: 500000, taxRateBps: 1500, flatFee: 0, minTax: 0 },
      { level: 5, maxCargoValue: 2000000, taxRateBps: 1500, flatFee: 0, minTax: 0 },
      { level: 10, maxCargoValue: 5000000, taxRateBps: 1500, flatFee: 0, minTax: 0 },
      { level: 20, maxCargoValue: 10000000, taxRateBps: 1500, flatFee: 0, minTax: 0 },
    ],
  },
  {
    id: "rok",
    name: "RoK",
    description: "Rise of Kingdoms — Food, Wood, Stone, Gold with compact numbers.",
    tier: "mid",
    currency: "Credits",
    theme: "orange",
    numberFormat: "compact",
    perSalePayments: true,
    resources: [
      { name: "Food", unitLabel: "units", unitPrice: 10000, lowStockThreshold: 1000000 },
      { name: "Wood", unitLabel: "units", unitPrice: 10000, lowStockThreshold: 1000000 },
      { name: "Stone", unitLabel: "units", unitPrice: 12000, lowStockThreshold: 500000 },
      { name: "Gold", unitLabel: "units", unitPrice: 32000, lowStockThreshold: 100000 },
    ],
    levels: [
      { level: 1, maxCargoValue: 100000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 2, maxCargoValue: 150000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 3, maxCargoValue: 220000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 5, maxCargoValue: 400000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 10, maxCargoValue: 1150000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
      { level: 20, maxCargoValue: 2500000, taxRateBps: 2350, flatFee: 0, minTax: 0 },
    ],
  },
];

export function templateById(id: string): WorkspaceTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function templatesForPlan(plan: string): WorkspaceTemplate[] {
  const order = { basic: 0, mid: 1, premium: 2 };
  const rank = order[plan as keyof typeof order] ?? 0;
  return TEMPLATES.filter((t) => (order[t.tier] ?? 0) <= rank);
}
