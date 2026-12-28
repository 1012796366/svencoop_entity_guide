// Validate a translated batch: node tools/check-batch.mjs batch-001 [--verbose]
import { checkBatch } from './lib/check-batch-core.mjs';

const name = process.argv[2];
const verbose = process.argv.includes('--verbose');
if (!name) { console.error('usage: node tools/check-batch.mjs batch-001'); process.exit(2); }
const res = checkBatch(name, { verbose });
process.stdout.write(res.text);
process.exit(res.problems.length === 0 && !res.missing ? 0 : 1);
