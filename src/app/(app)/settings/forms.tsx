"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  changePasswordAction,
  saveLevelsAction,
  updateResourceAction,
  updateThemeAction,
  updateWorkspaceAction,
  type FormState,
} from "@/actions/settings";
import { THEMES, themeTierOk } from "@/lib/themes";
import { TEMPLATES, templatesForPlan } from "@/lib/templates";
import { applyTemplateAction, importBackupAction, resetWorkspaceAction } from "@/actions/settings";
import { createWorkspaceAction, deleteWorkspaceAction } from "@/actions/workspaces";
import {
  Alert,
  Button,
  Field,
  Input,
  Select,
  Table,
  Td,
  Th,
  Tr,
  cn,
} from "@/components/ui";

export function ThemeForm({
  plan,
  currentTheme,
  currentAccent,
}: {
  plan: string;
  currentTheme: string;
  currentAccent: string | null;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateThemeAction,
    {},
  );

  const allowed = THEMES.filter((t) => themeTierOk(plan, t.id));
  const premium = plan === "premium";

  return (
    <form action={formAction} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <Field label="Theme">
        <Select name="theme" defaultValue={currentTheme}>
          {THEMES.map((t) => {
            const ok = themeTierOk(plan, t.id);
            return (
              <option key={t.id} value={t.id} disabled={!ok}>
                {t.label}
                {!ok ? " (upgrade)" : ""}
              </option>
            );
          })}
          {premium ? <option value="custom">Custom (hex)</option> : null}
        </Select>
      </Field>

      {premium ? (
        <Field label="Custom Accent Color" hint="Premium only. Hex like #37d6a0.">
          <Input name="customAccent" defaultValue={currentAccent ?? ""} placeholder="#37d6a0" maxLength={7} />
        </Field>
      ) : null}

      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Apply theme"}
      </Button>

      <p className="text-[11px] text-faint">
        Mid unlocks ROYGBIV accent themes. Premium adds a fully custom accent color.
      </p>
    </form>
  );
}

function TemplateCard({ template, ok }: { template: (typeof TEMPLATES)[number]; ok: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    applyTemplateAction,
    {},
  );
  return (
    <div className={`rounded-lg border border-line p-3 ${ok ? "" : "opacity-60"}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink">{template.name}</p>
        <span className="text-[10px] uppercase text-faint">{template.tier}</span>
      </div>
      <p className="mt-1 text-[11px] text-muted">{template.description}</p>
      <p className="mt-1 text-[10px] text-faint">
        {template.resources.length} resources · {template.levels.length} levels
      </p>
      {state.error ? <p className="mt-1 text-[10px] text-danger">{state.error}</p> : null}
      {state.success ? <p className="mt-1 text-[10px] text-accent">{state.success}</p> : null}
      {ok ? (
        <form action={action} className="mt-2">
          <input type="hidden" name="templateId" value={template.id} />
          <button
            type="submit"
            disabled={pending}
            className="text-xs text-accent hover:underline disabled:opacity-50"
          >
            {pending ? "Applying…" : "Apply"}
          </button>
        </form>
      ) : (
        <p className="mt-2 text-[10px] text-faint">Upgrade to unlock</p>
      )}
    </div>
  );
}

export function TemplatePicker({ plan }: { plan: string }) {
  const available = templatesForPlan(plan);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        Apply a starter setup to this workspace. Replaces resources and trading-post levels; blocked if stock exists.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {TEMPLATES.map((t) => (
          <TemplateCard key={t.id} template={t} ok={available.some((a) => a.id === t.id)} />
        ))}
      </div>
    </div>
  );
}

export function ResetWorkspaceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    resetWorkspaceAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <p className="text-xs text-muted">
        Permanently deletes all resources, levels, suppliers, stock, sales, and payments for this workspace. Type{" "}
        <span className="font-mono text-ink">RESET</span> to confirm.
      </p>
      <Field label="Confirmation">
        <Input name="confirm" placeholder="RESET" />
      </Field>
      <Field label="Your Password">
        <Input name="password" type="password" placeholder="••••••••" />
      </Field>
      <Button type="submit" variant="danger" className="w-full" disabled={pending}>
        {pending ? "Resetting…" : "Reset workspace"}
      </Button>
    </form>
  );
}

export function WorkspaceCreateForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createWorkspaceAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <Field label="Workspace Name">
        <Input name="name" placeholder="My new workspace" required />
      </Field>
      <Field label="Currency">
        <Input name="currency" defaultValue="Credits" />
      </Field>
      <Button type="submit" variant="primary" className="w-full" disabled={pending}>
        {pending ? "Creating…" : "Create Workspace"}
      </Button>
    </form>
  );
}

export function WorkspaceDeleteForm({ tenantId }: { tenantId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    deleteWorkspaceAction,
    {},
  );
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-[11px] text-danger hover:underline">
        Delete workspace
      </summary>
      <form action={action} className="mt-2 space-y-2">
        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        {state.success ? <Alert tone="success">{state.success}</Alert> : null}
        <input type="hidden" name="tenantId" value={tenantId} />
        <Input name="confirm" placeholder="Type DELETE" required />
        <Button type="submit" variant="danger" size="sm" disabled={pending}>
          {pending ? "Deleting…" : "Delete Workspace"}
        </Button>
      </form>
    </details>
  );
}

export function BackupRestoreForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    importBackupAction,
    {},
  );
  return (
    <div className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <p className="text-xs text-muted">
        Download a full JSON backup from{" "}
        <a href="/api/backup" className="text-accent hover:underline">
          /api/backup
        </a>
        . To restore, upload a backup file and type <span className="font-mono text-ink">RESTORE</span>.
      </p>
      <form action={action} className="space-y-3">
        <Field label="Backup File">
          <Input name="file" type="file" accept="application/json" required />
        </Field>
        <Field label="Confirmation">
          <Input name="confirm" placeholder="RESTORE" />
        </Field>
        <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
          {pending ? "Restoring…" : "Restore backup"}
        </Button>
      </form>
    </div>
  );
}

export function WorkspaceForm({
  name,
  currency,
  numberFormat,
}: {
  name: string;
  currency: string;
  numberFormat: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateWorkspaceAction,
    {},
  );

  return (
    <form action={formAction} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <Field label="Workspace Name">
        <Input name="name" defaultValue={name} required maxLength={80} />
      </Field>
      <Field label="Currency Label" hint="Shown next to every amount, e.g. Credits or Gold.">
        <Input name="currency" defaultValue={currency} required maxLength={20} />
      </Field>

      <Field label="Number Format" hint="Compact shows 2.5M / 470K.">
        <Select name="numberFormat" defaultValue={numberFormat}>
          <option value="full">Full (2,500,000)</option>
          <option value="compact">Compact (2.5M)</option>
        </Select>
      </Field>

      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save workspace"}
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    changePasswordAction,
    {},
  );

  return (
    <form action={formAction} className="space-y-3">
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <Field label="Current Password">
        <Input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Field label="New Password" hint="At least 8 characters.">
        <Input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={200}
          required
        />
      </Field>
      <Field label="Confirm New Password">
        <Input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={200}
          required
        />
      </Field>

      <Button type="submit" variant="secondary" className="w-full" disabled={pending}>
        {pending ? "Updating…" : "Update password"}
      </Button>
    </form>
  );
}

export function ResourceForm({
  resource,
}: {
  resource: {
    id: string;
    name: string;
    unitLabel: string;
    unitPrice: number;
    lowStockThreshold: number;
  };
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateResourceAction,
    {},
  );

  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-line bg-surface/70 p-4">
      <input type="hidden" name="id" value={resource.id} />

      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <Field label="Name">
        <Input name="name" defaultValue={resource.name} required maxLength={60} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Unit Label">
          <Input name="unitLabel" defaultValue={resource.unitLabel} maxLength={20} />
        </Field>
        <Field label="Default Price">
          <Input
            name="unitPrice"
            defaultValue={resource.unitPrice}
            inputMode="numeric"
            className="num"
            required
          />
        </Field>
      </div>

      <Field label="Low-Stock Threshold" hint="Warn when stock drops to or below this.">
        <Input
          name="lowStockThreshold"
          defaultValue={resource.lowStockThreshold}
          inputMode="numeric"
          className="num"
        />
      </Field>

      <Button type="submit" variant="secondary" size="sm" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save resource"}
      </Button>
    </form>
  );
}

type EditableRow = {
  key: string;
  level: string;
  maxCargoValue: string;
  taxPercent: string;
  flatFee: string;
  minTax: string;
};

export function LevelsEditor({
  levels,
}: {
  levels: {
    level: number;
    maxCargoValue: number;
    taxRateBps: number;
    flatFee: number;
    minTax: number;
  }[];
}) {
  const [rows, setRows] = useState<EditableRow[]>(() =>
    levels.map((level) => ({
      key: `level-${level.level}`,
      level: String(level.level),
      maxCargoValue: String(level.maxCargoValue),
      taxPercent: (level.taxRateBps / 100).toString(),
      flatFee: String(level.flatFee),
      minTax: String(level.minTax),
    })),
  );

  const [state, formAction, pending] = useActionState<FormState, FormData>(saveLevelsAction, {});

  const payload = JSON.stringify(
    rows.map((row) => ({
      level: Number(row.level) || 0,
      maxCargoValue: Number(row.maxCargoValue.replace(/[^\d]/g, "")) || 0,
      taxRateBps: Math.round((Number(row.taxPercent.replace(",", ".")) || 0) * 100),
      flatFee: Number(row.flatFee.replace(/[^\d]/g, "")) || 0,
      minTax: Number(row.minTax.replace(/[^\d]/g, "")) || 0,
    })),
  );

  function update(key: string, field: keyof EditableRow, value: string) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
  }

  function addRow() {
    const highest = rows.reduce((max, row) => Math.max(max, Number(row.level) || 0), 0);
    setRows((current) => [
      ...current,
      {
        key: `new-${Date.now()}`,
        level: String(highest + 1),
        maxCargoValue: "",
        taxPercent: "0",
        flatFee: "0",
        minTax: "0",
      },
    ]);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="rows" value={payload} />

      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}

      <div className="overflow-x-auto rounded-lg border border-line">
        <Table>
          <thead>
            <tr>
              <Th className="w-16">Level</Th>
              <Th align="right">Max Cargo Value</Th>
              <Th align="right">Tax %</Th>
              <Th align="right">Flat Fee</Th>
              <Th align="right">Min Tax</Th>
              <Th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Tr key={row.key}>
                <Td>
                  <Input
                    value={row.level}
                    onChange={(event) => update(row.key, "level", event.target.value)}
                    inputMode="numeric"
                    className={cn("num h-8 w-14 px-2 text-xs")}
                  />
                </Td>
                <Td>
                  <Input
                    value={row.maxCargoValue}
                    onChange={(event) => update(row.key, "maxCargoValue", event.target.value)}
                    inputMode="numeric"
                    className="num h-8 w-full min-w-28 px-2 text-right text-xs"
                  />
                </Td>
                <Td>
                  <Input
                    value={row.taxPercent}
                    onChange={(event) => update(row.key, "taxPercent", event.target.value)}
                    inputMode="decimal"
                    className="num h-8 w-20 px-2 text-right text-xs"
                  />
                </Td>
                <Td>
                  <Input
                    value={row.flatFee}
                    onChange={(event) => update(row.key, "flatFee", event.target.value)}
                    inputMode="numeric"
                    className="num h-8 w-24 px-2 text-right text-xs"
                  />
                </Td>
                <Td>
                  <Input
                    value={row.minTax}
                    onChange={(event) => update(row.key, "minTax", event.target.value)}
                    inputMode="numeric"
                    className="num h-8 w-24 px-2 text-right text-xs"
                  />
                </Td>
                <Td>
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    title="Remove Level"
                    className="grid size-7 place-items-center rounded-md text-faint hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={addRow}>
          <Plus className="size-3.5" />
          Add level
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : `Save ${rows.length} levels`}
        </Button>
      </div>

      <p className="text-[11px] leading-relaxed text-faint">
        Tax per trip = (cargo value × tax %) or the minimum tax, whichever is higher, plus the flat
        fee. Leave the tax % at 0 and use a flat fee for per-trip pricing.
      </p>
    </form>
  );
}
