// Runs the guard tests for every bug Soham has reported (docs/regression-bugs.json) and writes what
// each one checked and found to docs/regression-report.md. Usage: node scripts/regression.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const bugs = JSON.parse(readFileSync("docs/regression-bugs.json", "utf8"));
const rows = [];
for (const bug of bugs) {
  const output = "regression-run.json";
  const pattern = bug.pattern ? ` -t "${bug.pattern}"` : "";
  spawnSync(`npx vitest run ${bug.files.join(" ")} --reporter=json --outputFile=${output}${pattern}`, { shell: true, encoding: "utf8" });
  const result = JSON.parse(readFileSync(output, "utf8"));
  const tests = result.testResults.flatMap((file) => file.assertionResults);
  const ran = tests.filter((t) => t.status !== "pending" && t.status !== "skipped");
  const failed = ran.filter((t) => t.status === "failed");
  const detail = failed.slice(0, 4).map((t) => `${t.ancestorTitles.at(-1) ?? ""} > ${t.title}: ${(t.failureMessages[0] ?? "").split("\n")[0].slice(0, 160)}`);
  rows.push({ bug, ran: ran.length, failed: failed.length, detail });
  console.log(`${failed.length === 0 ? "PASS" : "FAIL"} ${bug.id}: ${ran.length} tests ran, ${failed.length} failed`);
}
const today = new Date().toISOString().slice(0, 16).replace("T", " ");
const lines = [`# Regression report (${today} UTC)`, "", "One row per reported bug: what the guard ran and what it found.", "", "| Bug | Reported | Tests run | Failed | Result |", "| --- | --- | --- | --- | --- |"];
for (const { bug, ran, failed } of rows) lines.push(`| ${bug.id} | ${bug.reported} | ${ran} | ${failed} | ${failed === 0 && ran > 0 ? "pass" : ran === 0 ? "NOTHING RAN" : "FAIL"} |`);
lines.push("");
for (const { bug, ran, failed, detail } of rows) {
  lines.push(`## ${bug.id}`, "", `Bug: ${bug.bug}`, "", `Checked: ${bug.files.join(", ")}${bug.pattern ? ` (tests matching "${bug.pattern}")` : ""}: ${ran} tests, ${failed} failed.`, "");
  for (const line of detail) lines.push(`- ${line}`);
  if (detail.length) lines.push("");
}
writeFileSync("docs/regression-report.md", lines.join("\n"));
