#!/usr/bin/env bash
# The spot runner's pre-job hook (ACTIONS_RUNNER_HOOK_JOB_STARTED, set in the runner's .env by provision.sh).
# A non-zero exit fails the job before its first step. The rule is job-policy.mjs's, baked from main into the image;
# the expected repository is the file provision.sh wrote, so no variable a workflow sets can move it.
unset CCRC_POLICY_EXPECTED_FILE
exec /opt/ccrc-ci/node/bin/node /opt/ccrc-ci/job-policy.mjs hook
