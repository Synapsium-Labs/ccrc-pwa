#!/usr/bin/env bash
# macos-user.sh <env-out> <intel|arm64>
#
# Makes the fresh admin user the macOS install-proof legs install as, and makes the hosted runner look like a clean
# machine to that user (effortless install wave 11, call 5008, D-9450, D-9470). Called by
# .github/workflows/install-e2e.yml's `macos` job, on a hosted macOS runner only: it adds a user, uninstalls formulae
# and changes the ownership of the brew prefix, so it must never run on a person's machine.
#
# It runs after brew's bash was installed for the build, and uninstalls that bash too, so this script stays in the
# bash 3.2 subset (no mapfile, no `local -A`, no `${x,,}`); the workflow starts it with /bin/bash.
#
# What it does:
#   1. makes a random password (`openssl rand -hex 16`) and prints `::add-mask::<password>` BEFORE anything uses it, so
#      no log shows it;
#   2. `sudo sysadminctl -addUser e2e-user -password <pw> -admin -home /Users/e2e-user`, then
#      `sudo createhomedir -c -u e2e-user`; it checks with `id` that the user exists, and prints an `::error::` and
#      exits 1 when sysadminctl made none;
#   3. as the runner, `brew uninstall --ignore-dependencies --force` for each formula the bootstrap installs
#      (git bash tmux flock jq coreutils gh), so the one command has to install them (D-9450: a hosted runner is not a
#      clean machine); on `intel` also `node` and every installed `node@*`;
#   4. `sudo chown -R e2e-user "$(brew --prefix)"`: brew installs run as the person (D-9470) and refuse a prefix they
#      cannot write;
#   5. on `intel` only, checks the fresh user's login PATH finds no `node` (the private Node is what the install must
#      use) and prints `::error::Node is on the fresh user's PATH (<path>)` and exits 1 when it does;
#   6. writes <env-out> (mode 600): E2E_USER=e2e-user and E2E_PASSWORD=<pw>.
set -euo pipefail

[ "$#" -eq 2 ] || { echo "usage: macos-user.sh <env-out> <intel|arm64>" >&2; exit 2; }
envout="$1"
arch="$2"
case "$arch" in
  intel | arm64) ;;
  *) echo "macos-user.sh: the architecture is intel or arm64, not '$arch'" >&2; exit 2 ;;
esac

user=e2e-user
password="$(openssl rand -hex 16)"
echo "::add-mask::$password"

sudo sysadminctl -addUser "$user" -password "$password" -admin -home "/Users/$user"
id "$user" > /dev/null 2>&1 || { echo "::error::sysadminctl did not make the user $user"; exit 1; }
sudo createhomedir -c -u "$user"

for formula in git bash tmux flock jq coreutils gh; do
  brew uninstall --ignore-dependencies --force "$formula" < /dev/null || true
done
if [ "$arch" = intel ]; then
  nodes="$(brew list --formula -1 < /dev/null | grep -E '^node(@.*)?$' || true)"
  if [ -n "$nodes" ]; then
    while IFS= read -r formula; do
      brew uninstall --ignore-dependencies --force "$formula" < /dev/null || true
    done <<< "$nodes"
  fi
fi

sudo chown -R "$user" "$(brew --prefix)"

if [ "$arch" = intel ]; then
  found="$(sudo -iu "$user" /bin/bash -lc 'command -v node || true')"
  if [ -n "$found" ]; then
    echo "::error::Node is on the fresh user's PATH ($found)"
    exit 1
  fi
fi

umask 077
{
  echo "E2E_USER=$user"
  echo "E2E_PASSWORD=$password"
} > "$envout"
chmod 600 "$envout"
echo "macos-user.sh: made $user ($arch)"
