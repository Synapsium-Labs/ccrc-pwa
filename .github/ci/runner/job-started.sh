#!/bin/bash
# The runner's job-started hook (ACTIONS_RUNNER_HOOK_JOB_STARTED, set by the image), inside the container: the second
# check of the pool's rule, after GitHub assigned a job and before any of its steps. Exit 1 fails the job unstarted.
# It passes on only the values the rule reads (env -i: nothing else in the environment can reach node), and every path
# is absolute and baked into the image from main, never the job's checkout.
exec /usr/bin/env -i \
  GITHUB_EVENT_NAME="${GITHUB_EVENT_NAME-}" GITHUB_REF="${GITHUB_REF-}" GITHUB_WORKFLOW_REF="${GITHUB_WORKFLOW_REF-}" \
  GITHUB_REPOSITORY="${GITHUB_REPOSITORY-}" GITHUB_REPOSITORY_ID="${GITHUB_REPOSITORY_ID-}" GITHUB_RUN_ID="${GITHUB_RUN_ID-}" \
  GITHUB_EVENT_PATH="${GITHUB_EVENT_PATH-}" CCRC_CI_REPO_ID="${CCRC_CI_REPO_ID-}" CCRC_CI_APPROVED_RUNS="${CCRC_CI_APPROVED_RUNS-}" \
  /opt/ccrc-ci/node/bin/node /opt/ccrc-ci/pool-policy.mjs hook
