const { spawnSync } = require('node:child_process');
const path = require('node:path');
process.loadEnvFile(path.join(require('node:os').homedir(), 'playledger-counter.env'));
const result = spawnSync(process.execPath,[process.env.npm_execpath,'run','start:dev'],{cwd:path.resolve('../backend'),stdio:'inherit'});
process.exitCode = result.status ?? 1;
