import { AsyncLocalStorage } from "node:async_hooks";
import { registerNumberFormatGetter } from "./money";

export type NumberFormat = "full" | "compact";

const store = new AsyncLocalStorage<NumberFormat>();

registerNumberFormatGetter(() => store.getStore() ?? "full");

export function setNumberFormat(format: string | null | undefined): void {
  const safe: NumberFormat = format === "compact" ? "compact" : "full";
  store.enterWith(safe);
}
