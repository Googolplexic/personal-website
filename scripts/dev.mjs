import { execFileSync, spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const projectRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: scriptRoot,
    encoding: 'utf8',
}).trim();
const reactRouterCli = resolve(projectRoot, 'node_modules/@react-router/dev/bin.js');
const child = spawn(process.execPath, [reactRouterCli, 'dev', ...process.argv.slice(2)], {
    cwd: projectRoot,
    stdio: 'inherit',
});

child.on('error', (error) => {
    console.error('Could not start the React Router dev server:', error.message);
    process.exitCode = 1;
});

child.on('exit', (code, signal) => {
    process.exitCode = signal ? 1 : code ?? 1;
});
