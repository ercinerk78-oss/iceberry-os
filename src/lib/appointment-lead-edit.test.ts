import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("appointment list exposes the existing lead editor after scheduling", () => {
  const page = readFileSync("src/app/appointments/list/page.tsx", "utf8");
  assert.match(page, /requirePermission\("appointments"\)/);
  assert.match(page, /AppointmentCard key=\{appointment.id\} appointment=\{appointment\}/);
  const card = readFileSync("src/components/appointments/appointment-card.tsx", "utf8");
  assert.match(card, /AppointmentLeadEditDialog lead=\{appointment.lead\}/);
  for (const field of ["email", "source", "description"]) assert.match(page, new RegExp(`${field}: true`));
});
test("lead edits revalidate appointment screens without recreating appointments or tasks", () => {
  const actions = readFileSync("src/app/leads/actions.ts", "utf8");
  assert.match(actions, /revalidatePath\("\/appointments\/list"\)/);
  const update = actions.split("export async function updateLead(")[1].split("export async function addLeadActivity")[0];
  assert.match(update, /hasPermissionWithOverrides/);
  assert.match(update, /LEAD_UPDATED/);
  assert.match(update, /if \(concepts.length \|\| previous.requestedConcept !== data.requestedConcept\)/);
  assert.doesNotMatch(update, /\.(leadAppointment|candidateTask|task)\.(create|delete|update)/);
});
test("editing keeps entered values on validation errors and closes on repeated successful saves", () => {
  const dialog = readFileSync("src/components/appointments/appointment-lead-edit-dialog.tsx", "utf8");
  assert.match(dialog, /onReset=\{event => event.preventDefault\(\)\}/);
  assert.match(dialog, /\}, \[state\]\)/);
  assert.doesNotMatch(dialog, /Randevu öncesi/);
});
