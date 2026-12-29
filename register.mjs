import { register } from './core/registry.mjs';
import { realpathSync } from 'node:fs';
const [folder, ...args] = process.argv.slice(2);
const usage = 'Use node register.mjs <folder> [--init project-id] [--worktree role folder]';
try {
  if (!folder) throw Error(usage);
  let id;
  const worktrees = Object.create(null);
  while (args.length) {
    const flag = args.shift(),
      value = args.shift();
    if (!value) throw Error(usage);
    if (flag === '--init' && !id) id = value;
    else if (flag === '--worktree' && args.length && !worktrees[value])
      worktrees[value] = realpathSync(args.shift());
    else throw Error(usage);
  }
  console.log(
    'Registered ' +
      register(folder, id, undefined, worktrees) +
      '. Restart the dashboard to load this registration.',
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
