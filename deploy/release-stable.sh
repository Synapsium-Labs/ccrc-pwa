#!/usr/bin/env bash
# release-stable.sh — a push to `stable` PROMOTES the release already cut for
# the commit at its HEAD (design 2026-09-20 §4, decision 3). Two flags flip
# and one read-back; NO BUILD — a rebuild of the same tree is a different
# build.json (builtAt), a different MANIFEST, a different digest: two byte
# strings claiming one version, and the promoted one is the one nobody ran.
#
# THE TAG AT HEAD IS THE WHOLE INPUT. `stable` is fast-forward-only (its
# ruleset refuses force pushes and deletion — not merge commits: main's own
# history carries them, D-3130), so what lands here is a commit that was on
# main; a HEAD with no release tag (a merge commit, or a `main` merge that
# changed nothing that ships, which release-main.sh cuts no release for) is
# refused here (exit 2), and the refusal names the newest release HEAD
# contains and says why there is none (D-6398): when HEAD's own merge changed
# only docs/ or the root's Markdown, no release-main run started for it (the
# trigger's paths-ignore); otherwise it points at release-main's run for
# HEAD's sha, which says whether its build came out unchanged, or was
# cancelled before it started because a later merge's run replaced it (the
# workflow's concurrency group), and then that later run's line covers this
# merge; and when HEAD's changed paths cannot be read (no parent, a failed
# diff) it points at the run and says so — "promote a tree nobody built" is
# unexpressible. THIS script is that guard.
# It never promotes a release HEAD only contains.
# D-3129: HEAD may carry MORE THAN ONE release-shaped tag (e.g. an
# auto-tagged patch sitting on the same commit as a hand-cut minor) — a
# `head -n1` over `git tag --points-at HEAD` would silently promote
# whichever tag sorts first and make IT latest. Collect every release tag at
# HEAD and refuse (exit 2) unless there is exactly one: a promotion names
# ONE release, and picking for the operator is worse than asking.
#
# TWO EDITS, NOT ONE: the REST doc says drafts and prereleases cannot be set
# as latest, and one PATCH carrying both fields would be validated against a
# state this design has not measured. `--latest` is deliberate: GitHub's
# automatic "latest" is the newest non-prerelease by the COMMIT's date, so
# an older commit promoted after a newer one would not win by itself.
# Because `--latest` can therefore point latest/download at an OLDER tag by
# a routine act, every node's floor (design §9) is keyed to the version it
# resolved, not to the presence of --to.
#
# THE READ-BACK is `gh api …/releases/latest`: `gh release view` has no
# isLatest field and neither does the REST release object — "latest" is a
# property of that endpoint's answer. `{owner}/{repo}` are gh's own
# placeholders, filled from the checkout: this file spells no org.
#
# D-3128: "already stable" is IDEMPOTENT in the sense of CONVERGING to the
# promoted state — stable AND latest — not in the sense of a bare early
# return. A prior run can flip --prerelease=false and then die before
# --latest ever lands (a killed process, a transient gh failure); the next
# run must finish that job, not print "already stable" over an unfinished
# one and exit 0 while latest/download still serves another tag.
#
# INSTALL TIMES (effortless install wave 11): with `--install-times FILE` the
# gate run's measured install times are uploaded to the release as
# install-times.json, after the success line of every path that ends in a
# promoted release. It is a record only: an absent or empty FILE is said and an
# upload that fails warns, and neither changes the exit code — the install-e2e
# job's own result is what gated. A refusal never uploads.
set -euo pipefail

HERE="${BASH_SOURCE[0]}"; [[ "$HERE" == */* ]] || HERE="./$HERE"
ROOT="$(cd "${HERE%/*}/.." && pwd)"

usage() { echo "usage: bash deploy/release-stable.sh [--install-times FILE] — on the stable branch's HEAD: flip the release tagged here from prerelease to stable and make it latest, then upload FILE as install-times.json; never builds"; }
die() { echo "release-stable.sh: $*" >&2; exit 1; }

INSTALL_TIMES=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --install-times)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "release-stable.sh: --install-times needs a value (the install proof's install-times.json)" >&2; usage >&2; exit 2; }
      INSTALL_TIMES="$2"; shift 2 ;;
    *) echo "release-stable.sh: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# The install proof's measured times, put on the release this run promoted —
# a record, never a gate: it runs after the success line and after the
# read-back, names its own absence and its own failure, and never changes the
# exit code (the install-e2e job's own result is what gated). Without the flag
# it does nothing. The file is copied under the name the release carries, into
# a directory of its own; --clobber lets a re-run replace the asset.
upload_install_times() {
  [ -n "$INSTALL_TIMES" ] || return 0
  if [ ! -s "$INSTALL_TIMES" ]; then
    echo "release-stable.sh: no install-times.json from the gate run ($INSTALL_TIMES) — $TAG is promoted without its install times; the install-e2e job's own result is what gated"
    return 0
  fi
  local dir
  if dir="$(mktemp -d)" && cp "$INSTALL_TIMES" "$dir/install-times.json" \
      && gh release upload "$TAG" "$dir/install-times.json" --clobber; then
    echo "release-stable.sh: uploaded install-times.json to $TAG"
  else
    echo "release-stable.sh: WARN: uploading install-times.json to $TAG failed — the promotion stands; re-run the promote job to retry the upload (--clobber replaces it)"
  fi
  return 0
}

# The read-back the promotion and the idempotent-convergence path share —
# ONE `gh api` line, never pasted twice.
read_latest() { gh api 'repos/{owner}/{repo}/releases/latest' --jq .tag_name; }

SHAPE='^v[0-9]+\.[0-9]+\.[0-9]+$'
mapfile -t TAGS < <(git -C "$ROOT" tag --points-at HEAD | grep -E "$SHAPE" || true)
if [ "${#TAGS[@]}" -eq 0 ]; then
  SHORT="$(git -C "$ROOT" rev-parse --short HEAD)"
  # The one refusal, spelled once: the prefix, the way forward and the tail
  # are the same whatever the reason. $1 closes the HEAD parenthesis, $2 says
  # where stable stands now, $3 is "first" or "next". No contained release is
  # ever named as something to push, and no push, rewind or force command is
  # printed. It measures no build and runs none. $WHY says why there is no
  # release for this HEAD (see why_untagged).
  refuse_untagged() {
    echo "release-stable.sh: stable must fast-forward to a commit released from main; a merge commit has no release to promote (HEAD $SHORT carries no vX.Y.Z tag$1). $WHY $2 and cannot move back (fast-forward only); the $3 release cut from a descendant of $SHORT is the next commit it can promote. Nothing was changed" >&2
    exit 2
  }
  # Whether a release-main run exists for HEAD depends on HEAD's own merge
  # (HEAD^ to HEAD), not on the range since the last release: that workflow's
  # trigger ignores a push whose every path is under docs/ or is a root *.md
  # (no slash). Every path matching says no run started; any other path points
  # at the run for HEAD's sha; no parent, or a failed diff, does the same and
  # says the paths could not be read. Two cases a match would get wrong are
  # turned into the pointer form, the safe direction: a path git quotes (a
  # tab, a quote, a backslash) fails the match, and --no-renames lists a
  # rename by both its names, so a shipped file moved under docs/ still names
  # its shipped source. These arms are a second copy of the trigger's
  # paths-ignore list; W25-T8 reads that list from release-main.yml and ties
  # each pattern to an arm here (D-6512).
  why_untagged() {
    local pointer="A main merge whose build came out unchanged cuts no release either: the release-main run for $FULL printed \"built unchanged\" or what differed, or was cancelled before it started because a later merge's run replaced it, and then that later run's line covers this merge"
    local paths p n=0
    if ! paths="$(git -C "$ROOT" diff --no-renames --name-only HEAD^ HEAD 2>/dev/null)"; then
      WHY="$pointer (HEAD's changed paths could not be read)."
      return
    fi
    while IFS= read -r p; do
      [ -n "$p" ] || continue
      n=$((n + 1))
      case "$p" in
        docs/*) ;;
        */*) WHY="$pointer."; return ;;
        *.md) ;;
        *) WHY="$pointer."; return ;;
      esac
    done <<< "$paths"
    if [ "$n" -gt 0 ]; then
      WHY="HEAD's merge changed only docs/ or the root's Markdown, so no release-main run started for it."
    else
      WHY="$pointer."
    fi
  }
  FULL="$(git -C "$ROOT" rev-parse HEAD)"
  why_untagged
  NEWEST="$(git -C "$ROOT" tag --merged HEAD | grep -E "$SHAPE" | sort -V | tail -n1)" || NEWEST=""
  [ -n "$NEWEST" ] || refuse_untagged ", and it contains no release tag" "stable now points at $SHORT" first
  refuse_untagged "; the newest release it contains is $NEWEST" "stable now sits past $NEWEST" next
fi
if [ "${#TAGS[@]}" -gt 1 ]; then
  echo "release-stable.sh: HEAD carries more than one release tag (${TAGS[*]}) — a promotion names one release; delete the tag that is not the release (git push origin --delete <tag>) and re-push stable. Nothing was changed" >&2
  exit 2
fi
TAG="${TAGS[0]}"

VIEW="$(gh release view "$TAG" --json isPrerelease,isDraft --jq '[.isPrerelease, .isDraft] | @tsv')" \
  || die "no GitHub release at $TAG — release-main.sh's trap exists to prevent a release-less tag, and this one exists anyway; cut the release by hand or move stable to a released commit. Nothing was changed"
IFS=$'\t' read -r PRE DRAFT <<< "$VIEW"
[ "$DRAFT" = true ] || [ "$DRAFT" = false ] || die "unexpected answer from gh release view for $TAG: '$VIEW'. Nothing was changed"
[ "$DRAFT" != true ] || die "$TAG is a DRAFT release — publish it before promoting. Nothing was changed"

if [ "$PRE" = true ]; then
  gh release edit "$TAG" --prerelease=false \
    || die "gh release edit $TAG --prerelease=false failed — $TAG is still a prerelease"
  gh release edit "$TAG" --latest \
    || die "gh release edit $TAG --latest failed — $TAG is stable, but latest/download may still serve another tag; re-run"
  LATEST="$(read_latest)" \
    || die "promoted $TAG to stable, but the latest read-back failed — check: gh api repos/{owner}/{repo}/releases/latest"
  [ "$LATEST" = "$TAG" ] \
    || die "promoted $TAG to stable, but GitHub's latest is $LATEST — re-run (a second --latest is idempotent), then check the release page"
  echo "release-stable.sh: promoted $TAG to stable (latest: $LATEST)"
  upload_install_times
  exit 0
fi
[ "$PRE" = false ] || die "unexpected answer from gh release view for $TAG: '$VIEW'. Nothing was changed"

# PRE = false: already stable. Read latest too — a run that flipped the flag
# earlier but never reached --latest left this unfinished (D-3128).
LATEST="$(read_latest)" \
  || die "$TAG is stable, but the latest read-back failed — check: gh api repos/{owner}/{repo}/releases/latest"
if [ "$LATEST" = "$TAG" ]; then
  echo "release-stable.sh: already stable $TAG (latest: $TAG)"
  upload_install_times
  exit 0
fi
echo "release-stable.sh: $TAG is stable but GitHub's latest is $LATEST — finishing the promotion"
gh release edit "$TAG" --latest \
  || die "gh release edit $TAG --latest failed — $TAG is stable, but latest/download may still serve another tag; re-run"
LATEST="$(read_latest)" \
  || die "promoted $TAG to stable, but the latest read-back failed — check: gh api repos/{owner}/{repo}/releases/latest"
[ "$LATEST" = "$TAG" ] \
  || die "promoted $TAG to stable, but GitHub's latest is $LATEST — re-run (a second --latest is idempotent), then check the release page"
echo "release-stable.sh: promoted $TAG to stable (latest: $LATEST)"
upload_install_times
