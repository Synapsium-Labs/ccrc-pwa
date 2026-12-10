# ccd/lib/ccrc-install-defaults.sh — install's commented defaults (effortless install wave 6, defaults-1). Functions only:
# sourcing it runs nothing. ccd/ccrc sources it from its own tree, beside ccd/lib/private-node.sh; nothing places it anywhere
# else, and ccd never loads it, which is what the `ccrc-` prefix says to the lint and growth censuses (ccd/lib/ccrc-*.sh is
# no part of ccd's program).
#
# THE RULING (2026-12-07): every setting ccrc reads is created by install with its default, so nothing depends on a file a
# person has to create by hand. For `~/.ccrc/ccrc.env` that is this renderer: a FRESH box's file carries, under the live lines
# `_inst_env` writes, every key `deploy/ccrc.env.example` documents, commented, with the paragraph that names its default.
# ONE SOURCE: the example, which ccrc-settings-census.test.ts already holds to the code (every setting has a `KEY=` or
# `# KEY=` line whose block names the default its literal knob call uses). Nothing here keeps a second list of keys.
#
# COMMENTED, SO IT CHANGES NOTHING. Every line it prints is blank or begins with `#`, and every reader of ccrc.env skips such a
# line: systemd's `EnvironmentFile=` (the server), the launchd job's bash (macOS), `_ccrc_knob`'s scan, `_box_env_value`, the
# byte-wise model `_box_env_unit_whole` and the history store's secret reader. So a fresh box reads every default, exactly as
# a box with the five-line file did; settings-defaults-census.test.ts measures that through `ccrc settings` and doctor.
# No value is ever written: the example's own assignment lines are empty but for three non-secret keys, and they print
# commented too, so a token-carrying key never carries a value here.
#
# ASCII ONLY. The example's prose holds dashes, arrows and rules outside ASCII; the byte-wise model refuses a file whose
# comments hold a high byte once any value spans lines (`_box_env_unit_whole`'s `cmtline`), so each is written as ASCII and
# any other high byte as `?`. The example's first paragraph speaks of the repository copy (`deploy/ccrc.env`, deploy.sh),
# which is not this file, so it is left out.

# `_inst_env_defaults <example>` — the template's body on stdout; rc 1 (nothing printed) when the example cannot be read.
_inst_env_defaults() {
  local ex="$1" line head=1 LC_ALL=C
  { [ -f "$ex" ] && [ -r "$ex" ]; } || return 1
  printf '\n%s\n%s\n\n' "# Every other setting, commented, with the paragraph that names its default (deploy/ccrc.env.example in the" \
    "# shipped tree). A commented line changes nothing; to set one, remove its '# ' and give it a value."
  while IFS= read -r line || [ -n "$line" ]; do
    if [ "$head" -eq 1 ]; then [ -n "$line" ] || head=0; continue; fi
    line="${line//$'\xe2\x80\x94'/-}"; line="${line//$'\xe2\x94\x80'/-}"; line="${line//$'\xe2\x80\xa6'/...}"
    line="${line//$'\xe2\x86\x92'/->}"; line="${line//$'\xe2\x80\xba'/>}"; line="${line//$'\xe2\x9a\xa0'/!}"
    line="${line//[!$'\001'-$'\177']/?}"; line="${line%$'\r'}"
    case "$line" in ''|'#'*) printf '%s\n' "$line" ;; *) printf '# %s\n' "$line" ;; esac
  done < "$ex"
}
