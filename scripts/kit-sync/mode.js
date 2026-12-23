// Whether this run may write. Both the sync and its report ask, so it lives in neither: they would
// require each other.
'use strict';

// Only a manual run can be dry in Actions: `inputs` is empty on a push and at night.
function isDryRun(argv, env) {
  if (argv.includes('--dry-run')) return true;
  if (!env.GITHUB_ACTIONS) return true;
  return env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.DRY_RUN !== 'false';
}

module.exports = { isDryRun };
