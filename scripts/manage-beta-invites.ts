import "dotenv/config";
import { randomBytes } from "node:crypto";
import { createBetaInvite, listBetaInvites, revokeBetaInvite } from "../server/db";

function usage(): never {
  console.error(`Usage:
  pnpm beta:invites seed [--count 10] [--label-prefix "BETA-"]
  pnpm beta:invites create --label "Tester name" [--uses 1] [--expires 2026-12-31]
  pnpm beta:invites list
  pnpm beta:invites revoke CODE`);
  process.exit(1);
}

function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

/** Same strength as invites made in Admin → Beta invites: 128 random bits, impossible to guess. */
function makeCode(): string {
  return `COACHOS-${randomBytes(16).toString("hex").toUpperCase()}`;
}

function printInvite(invite: {
  code: string;
  label: string;
  uses: number;
  maxUses: number;
  expiresAt: Date | null;
  revokedAt: Date | null;
}) {
  console.log(`${invite.code}\t${invite.label}\t${invite.uses}/${invite.maxUses}\t${invite.expiresAt?.toISOString().slice(0, 10) ?? "never"}\t${invite.revokedAt ? "revoked" : "active"}`);
}

const [command, ...args] = process.argv.slice(2);
if (!command) usage();

if (command === "list") {
  console.log("CODE\tLABEL\tUSES\tEXPIRES\tSTATUS");
  for (const invite of await listBetaInvites()) printInvite(invite);
  process.exit(0);
}

if (command === "revoke") {
  const code = args[0];
  if (!code) usage();
  console.log((await revokeBetaInvite(code)) ? `Revoked ${code.toUpperCase()}` : `No active invite found for ${code.toUpperCase()}`);
  process.exit(0);
}

if (command === "create" || command === "seed") {
  const count = command === "seed" ? Number(valueAfter(args, "--count") ?? "10") : 1;
  if (!Number.isInteger(count) || count < 1 || count > 100) usage();
  const label = valueAfter(args, "--label") ?? "Unassigned tester";
  const labelPrefix = valueAfter(args, "--label-prefix") ?? "Tester ";
  const maxUses = Number(valueAfter(args, "--uses") ?? "1");
  const expires = valueAfter(args, "--expires");
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) usage();
  const expiresAt = expires ? new Date(`${expires}T23:59:59.000Z`) : null;
  if (expires && (!expiresAt || Number.isNaN(expiresAt.getTime()))) usage();

  console.log("CODE\tLABEL\tUSES\tEXPIRES\tSTATUS");
  for (let index = 0; index < count; index++) {
    const invite = await createBetaInvite({
      code: makeCode(),
      label: command === "seed" ? `${labelPrefix}${String(index + 1).padStart(2, "0")}` : label,
      maxUses,
      expiresAt,
    });
    printInvite(invite);
  }
  process.exit(0);
}

usage();
