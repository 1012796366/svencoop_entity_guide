// Run the batch validator over every output batch (in-process) and aggregate a report.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBatch } from './lib/check-batch-core.mjs';

const ROOT = process.cwd();
const index = JSON.parse(readFileSync(join(ROOT, 'i18n', 'work', 'index.json'), 'utf8'));
const detail = [];
let pass = 0, fail = 0, totalWarn = 0, issues = 0, unitsChecked = 0, unitsTotal = 0;
for (const b of index.batches) {
  const r = checkBatch(b.name, { root: ROOT });
  unitsChecked += r.checked || 0; unitsTotal += r.total || 0;
  totalWarn += (r.warnings || []).length;
  issues += (r.problems || []).length;
  if (!r.missing && (r.problems || []).length === 0) pass++;
  else { fail++; detail.push('### ' + b.name + '\n' + r.text); }
  console.log(r.text.split('\n')[0]);
}
const report = `批次总数 ${index.batches.length}；通过 ${pass}；失败 ${fail}；单元 ${unitsChecked}/${unitsTotal}；合计 problems=${issues}；warnings=${totalWarn}\n\n` + detail.join('\n');
writeFileSync(join(ROOT, 'raw', 'translation-check-report.txt'), report, 'utf8');
console.log(`\nSUMMARY batches=${index.batches.length} pass=${pass} fail=${fail} units=${unitsChecked}/${unitsTotal} problems=${issues} warnings=${totalWarn}`);
process.exit(fail ? 1 : 0);
