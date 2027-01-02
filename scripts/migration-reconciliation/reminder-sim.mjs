// Replays the hourly invoice reminder cron against invoice rows exported by
// the reconcile harness, using the REAL nextStageFor from
// src/lib/paymentReminders.ts (extracted and type-stripped, not copied).
//
//   node scripts/migration-reconciliation/reminder-sim.mjs <invoices.json>
//
// Fails (exit 1) if any invoice that existed before the migration would be
// emailed. Also reports, without failing, two cases for the logic agent:
// a brand-new invoice (designed: one "sent" email) and an invoice with a due
// date (the stage-memory bug: repeated emails every hour).
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const src = readFileSync(new URL("../../src/lib/paymentReminders.ts", import.meta.url), "utf8");
function extract(name) {
  const start = src.search(new RegExp(`(export )?function ${name}\\(`));
  if (start < 0) throw new Error(`${name} not found`);
  let depth = 0;
  for (let i = src.indexOf("{", src.indexOf(")", start)); i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1).replace(/^export /, "");
  }
  throw new Error(`${name} unterminated`);
}
const code = stripTypeScriptTypes(`${extract("daysBetween")}\n${extract("nextStageFor")}`) + "\nreturn nextStageFor;";
const nextStageFor = new Function(code)();

function replay(inv, hours, start) {
  const row = { ...inv };
  const sends = [];
  for (let h = 0; h < hours; h++) {
    const t = new Date(start.getTime() + h * 3600_000);
    const stage = nextStageFor(row, t);
    if (stage) { sends.push(stage); row.last_reminder_stage = stage; }
  }
  return sends;
}

const say = (line) => process.stdout.write(`${line}\n`);
const rows = JSON.parse(readFileSync(process.argv[2], "utf8")) ?? [];
const start = new Date();
const HOURS = 24 * 30;
let existingSends = 0;
for (const r of rows) existingSends += replay(r, HOURS, start).length;
say(`existing open invoices: ${rows.length}; emails over the next 30 days of hourly runs: ${existingSends}`);

const fresh = replay({ sent_at: start.toISOString(), due_date: null, last_reminder_stage: null }, HOURS, start);
say(`new invoice created after the migration (no due date): ${fresh.length} email(s) [${fresh.join(", ")}]`);
const due = new Date(start.getTime() + 2 * 86400_000).toISOString().slice(0, 10);
const withDue = replay({ sent_at: start.toISOString(), due_date: due, last_reminder_stage: "sent" }, 24 * 3, start);
say(`invoice with a due date in 2 days (logic bug, not caused by the migration): ${withDue.length} emails in 72 hours`);

if (existingSends !== 0) { console.error("FAIL: an invoice that existed before the migration would be emailed"); process.exit(1); }
say("PASS: no email for any invoice that existed before the migration");
