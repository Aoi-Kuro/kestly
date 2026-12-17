// Runs Vitest from the upper-case spelling of this folder. On Windows a terminal
// may start in "c:\..." while Node resolves packages as "C:\...": Vitest 5 then
// loads its runner twice and every suite fails before running.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const cwd = process.cwd().replace(/^[a-z](?=:)/, (d) => d.toUpperCase());
const bin = path.join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const run = spawnSync(process.execPath, [bin, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(run.status ?? 1);
