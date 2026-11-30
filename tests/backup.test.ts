import { describe, expect, it } from "vitest";
import { backupSchema, BACKUP_VERSION } from "../src/lib/backup";

describe("backup schema", () => {
  it("accepts an empty backup", () => {
    const result = backupSchema.safeParse({ version: BACKUP_VERSION });
    expect(result.success).toBe(true);
  });

  it("rejects the wrong version", () => {
    const result = backupSchema.safeParse({ version: 999 });
    expect(result.success).toBe(false);
  });

  it("rejects negative quantities", () => {
    const result = backupSchema.safeParse({
      version: BACKUP_VERSION,
      resources: [{ id: "r1", name: "Iron", unitPrice: -1 }],
    });
    expect(result.success).toBe(false);
  });

  it("fills defaults", () => {
    const result = backupSchema.safeParse({ version: BACKUP_VERSION });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.resources).toEqual([]);
      expect(result.data.payments).toEqual([]);
    }
  });
});
