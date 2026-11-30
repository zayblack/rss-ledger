/**
 * End-to-end smoke test for plans, workspaces and read-only mode.
 *
 * Run it against a COPY of a database and a server pointed at that copy —
 * never against live data.
 *
 *   cp prisma/prod.db /tmp/opencode/smoke.db
 *   DATABASE_URL="file:/tmp/opencode/smoke.db" PAYMONGO_WEBHOOK_SECRET=smoketest \
 *     npx next start -p 3002 &
 *   SMOKE_BASE_URL=http://localhost:3002 DATABASE_URL="file:/tmp/opencode/smoke.db" \
 *     npm run smoke
 */
import { createHmac } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3002";
const EMAIL = `smoke-${Date.now()}@example.com`;

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`SMOKE FAILED: ${message}`);
  console.log(`  ✓ ${message}`);
}

function decode(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function formFields(html: string, marker: string): Record<string, string> {
  return formFieldsAll(html, [marker]);
}

function formFieldsAll(html: string, markers: string[]): Record<string, string> {
  const forms = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)];
  const form = forms.find((f) => markers.every((marker) => f[1].includes(marker)));
  if (!form) throw new Error(`No form containing ${markers.join(" + ")} in page`);
  const fields: Record<string, string> = {};
  for (const input of form[1].matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const name = input[0].match(/name="([^"]+)"/)?.[1];
    const value = input[0].match(/value="([^"]*)"/)?.[1] ?? "";
    if (name) fields[decode(name)] = decode(value);
  }
  return fields;
}

async function get(path: string, cookie: string): Promise<string> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { cookie },
    redirect: "manual",
  });
  check(res.status === 200, `GET ${path} returned ${res.status}`);
  return res.text();
}

async function post(
  path: string,
  fields: Record<string, string>,
  cookie: string,
): Promise<Response> {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { cookie, origin: BASE },
    body,
    redirect: "manual",
  });
}

async function main() {
  console.log(`Smoke test on ${BASE} (copy database)`);

  const user = await prisma.user.create({
    data: { email: EMAIL, name: "Smoke User", passwordHash: "x", plan: "basic" },
  });
  const tenantA = await prisma.tenant.create({ data: { name: "Smoke A", currency: "Credits" } });
  const tenantB = await prisma.tenant.create({ data: { name: "Smoke B", currency: "Credits" } });
  for (const tenantId of [tenantA.id, tenantB.id]) {
    await prisma.membership.create({
      data: { userId: user.id, tenantId, role: "owner" },
    });
  }
  const session = await prisma.session.create({
    data: {
      token: `smoke-${Date.now()}`,
      userId: user.id,
      expiresAt: new Date(Date.now() + 3_600_000),
      activeTenantId: tenantA.id,
    },
  });
  const cookie = `rl_session=${session.token}`;

  // 0. Invite acceptance: fresh isolated workspace with starter data only.
  const inviteOwner = await prisma.user.create({
    data: { email: `smoke-owner-${Date.now()}@example.com`, name: "Inviter", passwordHash: "x" },
  });
  const inviterTenant = await prisma.tenant.create({
    data: { name: "Smoke Inviter", currency: "Credits" },
  });
  await prisma.membership.create({
    data: { userId: inviteOwner.id, tenantId: inviterTenant.id, role: "owner" },
  });
  await prisma.resource.create({
    data: { tenantId: inviterTenant.id, name: "Smoke Ore", unitPrice: 1000n },
  });
  await prisma.tradingPostLevel.create({
    data: {
      tenantId: inviterTenant.id,
      level: 1,
      maxCargoValue: 100000n,
      taxRateBps: 1000,
    },
  });
  const invite = await prisma.invite.create({
    data: {
      tenantId: inviterTenant.id,
      email: `smoke-invite-${Date.now()}@example.com`,
      token: `smoke-invite-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdById: inviteOwner.id,
      expiresAt: new Date(Date.now() + 3_600_000),
      tenantName: "Invitee Workspace",
    },
  });
  try {
    const invitePage = await get(`/accept-invite/${invite.token}`, "");
    const accepted = await post(
      `/accept-invite/${invite.token}`,
      {
        ...formFields(invitePage, `value="${invite.token}"`),
        name: "Smoke Invitee",
        workspaceName: "Invitee Workspace",
        password: "smokepass123",
        confirm: "smokepass123",
      },
      "",
    );
    check(
      accepted.status === 303 || accepted.status === 307,
      `invite acceptance redirected (${accepted.status})`,
    );
    const invitee = await prisma.user.findUnique({
      where: { email: invite.email },
      include: { memberships: { include: { tenant: true } } },
    });
    check(Boolean(invitee), "invite created a new account");
    const inviteeTenant = invitee?.memberships[0]?.tenant;
    check(inviteeTenant?.name === "Invitee Workspace", "invitee got their own workspace");
    check(
      (await prisma.resource.count({ where: { tenantId: inviteeTenant!.id } })) === 1 &&
        (await prisma.tradingPostLevel.count({ where: { tenantId: inviteeTenant!.id } })) === 1,
      "starter resource and level were copied",
    );
    check(
      (await prisma.sale.count({ where: { tenantId: inviteeTenant!.id } })) === 0,
      "no business data was copied",
    );
  } finally {
    const invitee = await prisma.user.findUnique({ where: { email: invite.email } });
    if (invitee) {
      const owned = await prisma.membership.findMany({
        where: { userId: invitee.id },
        select: { tenantId: true },
      });
      await prisma.session.deleteMany({ where: { userId: invitee.id } });
      await prisma.membership.deleteMany({ where: { userId: invitee.id } });
      await prisma.tenant.deleteMany({ where: { id: { in: owned.map((m) => m.tenantId) } } });
      await prisma.user.delete({ where: { id: invitee.id } });
    }
    await prisma.invite.delete({ where: { id: invite.id } }).catch(() => undefined);
    await prisma.membership.deleteMany({ where: { tenantId: inviterTenant.id } });
    await prisma.tenant.delete({ where: { id: inviterTenant.id } });
    await prisma.user.delete({ where: { id: inviteOwner.id } });
  }

  try {
    // 1. Basic with two workspaces: second is locked.
    let html = await get("/settings?tab=workspaces", cookie);
    check(html.includes("Basic plan · 2 of 1 used"), "basic shows 2 of 1 used");
    check(html.includes("1 locked"), "the extra workspace is reported as locked");
    check(html.includes("Upgrade to unlock"), "locked workspace shows an upgrade hint");

    // 2. A session pointing at the locked workspace falls back and is persisted.
    await prisma.session.update({
      where: { id: session.id },
      data: { activeTenantId: tenantB.id },
    });
    html = await get("/settings?tab=workspaces", cookie);
    check(html.includes("Smoke A"), "fallback resolves to the primary workspace");
    const persisted = await prisma.session.findUnique({ where: { id: session.id } });
    check(persisted?.activeTenantId === tenantA.id, "fallback is persisted to the session");

    // 3. Upgrade through the payment webhook: no locks, and switching works.
    const raw = JSON.stringify({
      data: {
        id: `smoke-event-${Date.now()}`,
        attributes: {
          type: "checkout_session.payment.paid",
          data: {
            id: "smoke-checkout",
            attributes: {
              metadata: { userId: user.id, tenantId: tenantA.id, plan: "mid" },
              line_items: [{ amount: 69900, currency: "PHP", quantity: 1 }],
            },
          },
        },
      },
    });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac("sha256", process.env.PAYMONGO_WEBHOOK_SECRET ?? "smoketest")
      .update(`${timestamp}.${raw}`)
      .digest("hex");
    const webhookRes = await fetch(`${BASE}/api/webhooks/paymongo`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "paymongo-signature": `t=${timestamp},te=${signature}`,
      },
      body: raw,
    });
    check(webhookRes.status === 200, `webhook accepted the payment event (${webhookRes.status})`);
    const upgraded = await prisma.user.findUnique({ where: { id: user.id } });
    check(upgraded?.plan === "mid", "webhook upgraded the account to mid");

    html = await get("/settings?tab=workspaces", cookie);
    check(html.includes("Mid plan · 2 of 3 used"), "mid shows 2 of 3 used");
    check(!html.includes("Upgrade to unlock"), "no locked workspaces on mid");

    const switchResponse = await post(
      "/settings?tab=workspaces",
      formFields(html, `value="${tenantB.id}"`),
      cookie,
    );
    check(
      switchResponse.status === 303 || switchResponse.status === 307,
      `switch action redirected (${switchResponse.status})`,
    );
    const switched = await prisma.session.findUnique({ where: { id: session.id } });
    check(switched?.activeTenantId === tenantB.id, "switch action activated the second workspace");

    // 4. Lapsed subscription: read-only banner and blocked mutation.
    await prisma.user.update({
      where: { id: user.id },
      data: { subscriptionStatus: "past_due" },
    });
    html = await get("/settings?tab=workspaces", cookie);
    check(html.includes("Your subscription has lapsed"), "read-only banner is shown");

    const createFields = formFields(html, 'name="name"');
    const blocked = await post("/settings?tab=workspaces", createFields, cookie);
    const location = blocked.headers.get("location") ?? "";
    check(location.includes("error=read-only"), "mutation redirects to the renewal page");

    // 5. Renewal restores writes.
    await prisma.user.update({
      where: { id: user.id },
      data: { subscriptionStatus: "active" },
    });
    html = await get("/dashboard", cookie);
    check(!html.includes("Your subscription has lapsed"), "renewal removes the banner");

    // 6. Backup export works.
    const backupRes = await fetch(`${BASE}/api/backup`, { headers: { cookie } });
    check(backupRes.status === 200, "backup export returned 200");
    const backup = await backupRes.json();
    check(
      Array.isArray(backup.resources) && Array.isArray(backup.sales),
      "backup payload is valid",
    );

    // 7. Deleting an owned workspace works and reassigns sessions.
    html = await get("/settings?tab=workspaces", cookie);
    const deleted = await post(
      "/settings?tab=workspaces",
      {
        ...formFieldsAll(html, ['name="confirm"', `value="${tenantB.id}"`]),
        confirm: "DELETE",
      },
      cookie,
    );
    check(deleted.status === 200, `delete action responded (${deleted.status})`);
    check(
      !(await deleted.text()).includes("cannot delete your last workspace"),
      "delete action did not reject the request",
    );
    check(
      (await prisma.tenant.count({ where: { id: { in: [tenantA.id, tenantB.id] } } })) === 1,
      "the extra workspace was deleted",
    );

    console.log("\nAll smoke checks passed.");
  } finally {
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.membership.deleteMany({ where: { userId: user.id } });
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantA.id, tenantB.id] } } });
    await prisma.user.delete({ where: { id: user.id } });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
