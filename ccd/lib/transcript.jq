# ccd/lib/transcript.jq — the one transcript reader on the ccd side (ARCH-65).
#
# Loaded with `jq -L <dir>` and `include "transcript";` by ccd/ccd and by
# ccd/ccrc-doctor-checks. Entry points: `continued_in($u)` (the successor a
# slurped raw tail window names, or nothing), `last_turn_ts` (the newest real
# turn's epoch seconds in a slurped raw window, or nothing) and
# `limit_banner($mode; $since)` (whether the newest real row is a limit or auth
# banner, as `_transcript_limit_banner` answers it), `agent_end` (how a background agent's transcript tail ends: `finished`,
# `open`, `rate-limit [<resetsAt>]` or `none`, for the restart manifest's program, D-8368); and, for ccd/session-hook.sh's
# roster-card wake arm (R-5a, D-8201), `idle_compaction_open` (whether the newest
# compaction is an idle one with no turn since), and, for the same hook's main-turn Stop reply report (Overlord W1 chat,
# PR B), `turn_reply($w; $k)` (the reply of the turn a raw tail window ends in, after the last reported key, `{entryUuid, text}` or nothing) and
# `reply_report` (its report body, the text cut at a code point), and, for the same hook's child Stop (collaboration G),
# `turn_end_report($w; $k; $id; $stopAt; $max; $since)` (the turn's word, text and tool counts: `turn_end`, `turn_tools`,
# `plumbing_list`). Everything else is a
# helper. A named jq argument (`--arg u`) is not visible inside a module, so
# the uuid travels as a parameter.
#
# WHAT COUNTS AS A MARKER — ONE RULE, THREE READERS (D-4940), TWO SPELLINGS
# (ARCH-65). This module is the rule both bash readers run (`_continued_in_of`
# in ccd/ccd and `_dr_continued_in` in ccd/ccrc-doctor-checks, which cannot
# source each other, so both load this file with `jq -L`); `tailRecordOf`/`continuationInTail`
# (`server/src/transcript/parse.ts`) is the same rule in TypeScript, where the
# rule is written out in full. `server/test/continued-in-parity.test.ts` runs
# all three readers over one table of transcripts. In short: the window's lines are read NEWEST FIRST; a
# top-level `continued-in` record decides (a successor, or none when it is not
# this file's valid marker), a top-level user/assistant record that Claude
# Code's own reader calls a finished turn decides "none", and every other
# line — re-stamped metadata, an interruption notice, a tool result, a
# streamed record with no `stop_reason` yet, a line that does not parse, the
# window's cut first line — is stepped over.
#
# JQ, NOT A BASH PATTERN, AND WHY (review finding F1). The old reader matched
# substrings anywhere on the last line, so a tool call whose INPUT held a
# marker-shaped object, with the record's own top-level `sessionId` late on the
# line, read as a marker: ccd wrote the registry to a session the operator was
# not in while the server, which parses, refused it. Deciding the MARKER exactly
# in bash is possible (it is a flat object); deciding that a nested line's own
# top-level `type` is user or assistant is not, short of a JSON parser. Cost:
# one `jq` beside the one `tail`, and both run only once per quiescence (the
# read budget below), never per tick. A box with no jq follows nothing — no
# output is "no successor" — and `ccrc doctor`'s jq check FAILs that box.
#
# A FINISHED TURN, AS CLAUDE CODE TELLS ONE (`complete`, `prompt`). Its own
# reader (2.1.296) steps over every user/assistant record that is not one: an
# assistant record whose `stop_reason` is not a string or that is an API
# error, and a user record that is meta, a compact summary, a tool result, or
# whose every text is empty, a slash command's echo, a leading tag
# (`<local-command-stdout>`, `<system-reminder>`, …) or an interruption
# notice. Stopping at those as well declined a follow Claude Code makes, and
# those are the records most likely to land after a busy session is forked.
# `jstrim`/`jsws` are JavaScript's `trim()` and `\s`, code point for code
# point, and `tagled`/`cmdname` are its two patterns, so the test is the same
# on the same string. Claude Code turns every newline into a space before
# testing; here that step is folded into the tests instead (both treat a
# newline exactly as a space: whitespace to `jstrim` and `tagled`, and NOT a
# place `cmdname`'s `.` stops — it stops at `\r`, U+2028 and U+2029 only).
# The one place this rule stops where Claude Code might step over is a text
# holding a `<pasted_content id="` literal, which Claude Code unwraps first
# and this program does not.
#
# NO `first`, `limit`, `any`, `all`, `isempty` OR `label` (review of D-4940,
# measured): on jq 1.6 a `try` swallows the `break` those are built on when it
# sits between the label and the break, so `first(… try fromjson …)` emitted
# EVERY deciding line, and the older marker behind a user turn won. Two
# guards now, either of which alone holds on jq 1.6 (both measured): every
# decision is collected into an array and the newest taken from it, so there
# is no break to swallow; and each parse's `try` sits inside its own array
# constructor, so no break could cross it. The parity test pins the first by
# spelling, and runs the table on every jq it finds.
#
# The uuid test is `explode`d character classes, not `test()`: jq's `$` also
# matches before a trailing newline (a successor `"<uuid>\n"` would pass
# `^…$`), and a jq built without Oniguruma has no `test()` at all.
#
# jq and `JSON.parse` agree on every line a JSON serializer writes but two,
# measured on jq 1.6, 1.7.1 and 1.8.2. A LONE SURROGATE ESCAPE (`"\ud83d"`,
# what `JSON.stringify` writes for a string cut mid-emoji) is refused by every
# jq; `unsurrogate` rewrites each surrogate escape into a plain one and parses
# again, which changes no decision this program makes (none reads a character
# that is not ASCII or whitespace). NESTING DEEPER THAN 256 is refused by jq
# before 1.8, and is left as it is: such a line is skipped here while the
# server reads it, so a finished turn nested that deep after a marker is one
# this reader steps over and the server stops at — recorded, not pinned,
# because which jq refuses it is the variable. The surrogate row is in the
# parity table. jq also accepts inputs no serializer writes (`nan`, `NaN`, `Infinity`;
# on 1.6 a leading `+`), where the server skips the line. Duplicate keys: jq,
# `JSON.parse` and Claude Code all keep the LAST.
def jsws: . == 9 or . == 10 or . == 11 or . == 12 or . == 13 or . == 32 or . == 160 or . == 5760
  or (. >= 8192 and . <= 8202) or . == 8232 or . == 8233 or . == 8239 or . == 8287 or . == 12288 or . == 65279;
def jstrim: explode as $c
  | [range(0; $c | length) | select($c[.] | jsws | not)] as $k
  | if $k == [] then "" else $c[$k[0]:$k[-1] + 1] | implode end;
def tagled: explode as $c
  | ($c | length) > 2 and $c[0] == 60 and $c[1] >= 97 and $c[1] <= 122
  and ([range(2; $c | length) | select($c[.] as $x
         | ($x >= 48 and $x <= 57) or ($x >= 65 and $x <= 90) or ($x >= 97 and $x <= 122) or $x == 95 or $x == 45 | not)] as $k
       | $k != [] and ($c[$k[0]] as $x | $x == 62 or ($x | jsws)));
def cmdname: split("<command-name>") as $s
  | [range(1; $s | length) | $s[.:] | join("<command-name>")
     | split("\r")[0] | split("\u2028")[0] | split("\u2029")[0] | select(contains("</command-name>"))] != [];
def prompttext:
  if contains("<pasted_content id=\"") then true
  else jstrim as $n
  | if $n == "" then false
    elif ($n | cmdname) then false
    elif ($n | split("<bash-input>") | length > 1 and (.[1:] | join("<bash-input>") | contains("</bash-input>"))) then true
    elif ($n | startswith("[Request interrupted by user")) and ($n | ltrimstr("[Request interrupted by user") | contains("]")) then false
    elif ($n | tagled) then false
    else true end
  end;
def prompt: .isMeta != true and .isCompactSummary != true and (.message | type) == "object"
  and (.message.content as $x
       | if ($x | type) == "string" then ($x | prompttext)
         elif ($x | type) == "array" then
           [$x[] | select(type == "object" and .type == "tool_result")] == []
           and [$x[] | select(type == "object" and .type == "text" and (.text | type) == "string") | select(.text | prompttext)] != []
         else false end);
def complete: ((has("isApiErrorMessage") | not) or .isApiErrorMessage == false)
  and (.message | type) == "object" and (.message.stop_reason | type) == "string";
def unsurrogate: reduce ("d", "D") as $d (.; reduce ("8", "9", "a", "b", "c", "d", "e", "f", "A", "B", "C", "D", "E", "F") as $h
  (.; split("\\u" + $d + $h) | join("\\uff")));
def tailrec($l; $u):
  ($l | contains("\"type\":\"continued-in\"")) as $m
  | ($l | (contains("\"type\":\"user\"") or contains("\"type\":\"assistant\""))) as $t
  | if ($m or $t) | not then "skip"
    else [$l | try fromjson catch ($l | unsurrogate | try fromjson catch empty)]
    | if . == [] or (.[0] | type) != "object" then "skip"
      else .[0]
      | if $m and .type == "continued-in" and (.continuedInSessionId | type) == "string" then
          .continuedInSessionId as $to
          | if ((has("sessionId") | not) or .sessionId == $u)
               and ($to | length) == 36
               and ([$to | explode[] | select((. == 45 or (. >= 48 and . <= 57) or (. >= 97 and . <= 102)) | not)] == [])
               and $to != $u
            then "+" + $to else "stop" end
        elif $t and .type == "assistant" then (if complete then "stop" else "skip" end)
        elif $t and .type == "user" then (if prompt then "stop" else "skip" end)
        else "skip" end
      end
    end;
def continued_in($u):
  [(split("\n") | reverse[]) as $l | tailrec($l; $u) | select(. != "skip")] | (.[0] // "stop")
  | select(startswith("+")) | .[1:];

# THE NEWEST REAL TURN'S EPOCH SECONDS (D-3102, D-3104; ARCH-65 moved it here
# from an inline python reader). The input is a slurped raw window; each line
# is parsed alone, so a window cut mid-record (`tail` can cut a first line)
# or a half-written last line skips that line and nothing else — the
# tolerance the python reader had (`json.loads` in a try). A lone surrogate
# escape, which jq refuses and `json.loads` accepts, is rewritten and parsed
# again, as the continuation reader does. A turn is a user or assistant row
# that is neither meta nor a compact summary and, for a user row with string
# content, does not start with one of the three command-chatter prefixes
# (`/compact` writes four rows; see `_transcript_last_turn_ts` in ccd/ccd). The
# stamp is cut to its first 19 characters before `strptime`, which sidesteps
# fractional seconds and the zone letter; a row whose stamp is missing, short
# or unparseable is skipped, so a malformed row can only make the answer older.
def chatter: type == "string"
  and (startswith("<local-command-caveat>") or startswith("<command-name>") or startswith("<local-command-stdout>"));
def turn_row: . as $l | try fromjson catch ($l | unsurrogate | try fromjson catch empty);
def turn_ts:
  [turn_row | select(type == "object")
   | select(.type == "user" or .type == "assistant")
   | select(.isCompactSummary != true and .isMeta != true)
   | select((.type == "user" and ((.message | type) == "object") and (.message.content | chatter)) | not)
   | .timestamp | select(type == "string" and length >= 19)
   | .[:19] | try (strptime("%Y-%m-%dT%H:%M:%S") | mktime) catch empty];
def last_turn_ts: split("\n") | map(turn_ts[]) | max // empty;

# IS THE NEWEST REAL ROW A LIMIT BANNER (D-2362, D-2456, D-3522, D-3526; #2367
# moved it here from an inline python reader). `_transcript_limit_banner` in
# ccd/ccd holds the rule in words and the rc contract; this is the reading.
# The input is a slurped raw window plus the one newline bash's `printf '%s\n'`
# ends it with, so the last field `split` makes is that newline's and is
# dropped. Unlike `last_turn_ts`, a line that does not parse, or parses to
# anything but an object, CLEARS the candidate — fail closed, the python
# reader's tolerance: a blank line, a cut line, a BOM before the row
# (`json.loads` refuses one, and jq would read past it). A lone surrogate
# escape is rewritten and parsed again, as everywhere in this module.
#
# The answer is ONE string, printed with `-j`: "1", or "0" or "3", a newline,
# and what the bash function prints. A since is digits or it is none, and with
# none no row is dated at all (`lb_at`), so dated mode prints `-`.
#
# THE TIMESTAMP, AS PYTHON 3.12's `fromisoformat` READ IT, where Claude Code
# writes it: `YYYY-MM-DD`, any one separator, `HH:MM:SS`, an optional `.` or
# `,` fraction (dropped: the since is whole seconds, so the floor compares the
# same), then nothing, `Z`, or an offset `±HH`, `±HHMM`, `±HH:MM`, after at most
# one space. A date that does not round-trip (February 30th, second 60) is
# unreadable, as Python refuses it. Shapes python read and this does not — a
# date alone, no seconds, the basic format, an offset with seconds — are
# unreadable here: that never counts a 401 and never dates a banner, the side
# the rule already takes on an unreadable stamp. A stamp with no zone is UTC
# here, where python read it in the box's local zone.
#
# `resetsAt` prints when it is a finite whole number. Python printed only a
# JSON integer, so a whole number spelled as a float (`1.0`, `1e3`) prints
# here and printed nothing there; JSON.stringify spells neither. NULs are
# dropped from `rateLimitType`: bash's `$(…)` drops them anyway.
def lb_digits: length > 0 and ([explode[] | select(. < 48 or . > 57)] == []);
def lb_nodigits: explode as $c
  | ([range(0; $c | length) | select($c[.] < 48 or $c[.] > 57)] | .[0] // ($c | length)) as $k
  | $c[$k:] | implode;
def lb_offset: if . == "" or . == "Z" then 0
  elif (startswith("+") or startswith("-")) | not then empty
  else (if startswith("-") then -1 else 1 end) as $sign | .[1:] | split(":") as $p
    | (if ($p | length) == 2 and ($p[0] | length) == 2 and ($p[1] | length) == 2 then $p
       elif ($p | length) == 1 and ((.  | length) == 2 or (. | length) == 4) then [.[:2], .[2:]]
       else empty end)
    | select((.[0] | lb_digits) and (.[1] == "" or (.[1] | lb_digits)))
    | [(.[0] | tonumber), (if .[1] == "" then 0 else .[1] | tonumber end)]
    | select(.[0] <= 23 and .[1] <= 59)
    | $sign * (.[0] * 3600 + .[1] * 60)
  end;
def lb_epoch: select(type == "string" and length >= 19)
  | (.[:10] + "T" + .[11:19]) as $h
  | .[19:] | (if startswith(".") or startswith(",") then .[1:] | lb_nodigits else . end)
  | (if startswith(" ") and length > 1 then .[1:] else . end) | lb_offset as $off
  | [$h | try (strptime("%Y-%m-%dT%H:%M:%S") | mktime) catch empty][]
  | select((. | todate) == $h + "Z")
  | . - $off;
def lb_row: . as $l
  | if startswith("﻿") then empty
    else [try fromjson catch ($l | unsurrogate | try fromjson catch empty)][] end
  | select(type == "object");
def lb_at($s): if $s == null then null else [.timestamp | lb_epoch] | .[0] end;
# THE RATE-LIMIT ROW AND ITS RESET, ONE SPELLING FOR TWO READERS (D-8371): `limit_banner` and `agent_end` both test a row with
# `lb_ratelimit` and read its reset with `lb_reset`, so the two cannot disagree on one. `lb_reset` prints a finite whole number
# as digits, else the empty string.
def lb_ratelimit: .type == "assistant" and .isApiErrorMessage == true and .error == "rate_limit";
def lb_reset: (.quotaLimits | if type == "object" then . else {} end).resetsAt
  | if type == "number" and (isinfinite | not) and . == floor then . + 0 | tostring else "" end;
def limit_banner($mode; $since):
  ($mode == "stuck" or $mode == "dated") as $stuck
  | (if $since | lb_digits then $since | tonumber else null end) as $s
  | reduce (split("\n") | .[:-1][]) as $l (null; . as $f
      | [$l | lb_row] as $r
      | if $r == [] then null
        else $r[0] as $row | ($row | lb_at($s)) as $at
        | if ($row.type == "user" or $row.type == "assistant") | not then $f
          elif ($row | lb_ratelimit) then $row
          elif $stuck and $row.type == "assistant" and $row.isApiErrorMessage == true
            and $row.error == "authentication_failed" and $row.apiErrorStatus == 401
            and $s != null and $at != null and $at >= $s then $row
          elif $row.type == "user" and ($row.message | type) == "object" and ($row.message.content | chatter) then $f
          else null end
        end)
  | if . == null then "1"
    else . as $f | ($f | lb_at($s)) as $at
    | if $stuck and $f.error != "authentication_failed" and $s != null and $at != null and $at < $s then "3\n\($at)"
      elif $f.error == "authentication_failed" then "0\n\t\tauthentication_failed"
      else ($f.quotaLimits | if type == "object" then . else {} end) as $q
      | ($f | lb_reset) as $reset
      | ($q.rateLimitType | if type == "string" then [explode[] | select(. != 0)] | implode else "" end) as $kind
      | "0\n\($reset)\t\($kind)" + (if $mode == "dated" then "\t" + ($at | if . == null then "-" else tostring end) else "" end)
      end
    end;

# THE ROSTER CARD'S WAKE (R-5a, D-8201): is the newest compaction in a slurped raw tail window an IDLE one with no
# turn since? `true` or `false`. The box's spelling of `isIdleCompaction(t) && !t.turnAfter` over `readCompactionTail`
# (`server/src/idlenudge.ts`, D-5373), the reading the server's idle-compaction nudge makes; the session hook's wake arm
# reads it on the server's two wake prompts. Another process on another host, so two spellings, held equal by
# `server/test/session-hook-roster-card.test.ts` over one table. Rows are read oldest first and sidechain rows are
# skipped. A boundary (`system`/`compact_boundary`) with a uuid or a timestamp opens a compaction; one with neither
# closes any. Idle: Claude Code's notice after it (an `informational` row whose trimmed text begins with one of
# `idle_notice_prefixes`, `IDLE_COMPACT_NOTICE_PREFIXES` in shared/api.ts), or an `auto` trigger whose turn had
# finished before it (an `end_turn` assistant row, then a `stop_hook_summary` or `turn_duration` row, with no prompt
# after). A turn since: an assistant row, or a user row of tool results only, after it. A user prompt after it does NOT
# count: the wake prompt itself may already be in the file when the hook reads it. jq 1.6 rule above: no `first` or
# `any` around a `try`; each parse's `try` sits inside its own array constructor.
def idle_notice_prefixes: ["Compacted while idle"];
def idle_compaction_open:
  [split("\n")[] | select(length > 0) | [turn_row] | .[] | select(type == "object" and .isSidechain != true)]
  | reduce .[] as $r ({cur: null, e: false, s: false};
      ($r.type) as $t
      | ($r.message | if type == "object" then . else {} end) as $m
      | if $t == "system" and $r.subtype == "compact_boundary" then
          (($r.uuid | select(type == "string" and . != "")) // ($r.timestamp | select(type == "string")) // null) as $k
          | if $k == null then .cur = null
            else .cur = {trigger: ($r.compactMetadata | if type == "object" then .trigger else null end), notice: false,
                         fin: (.e and .s), after: false} | .e = false | .s = false end
        elif $t == "system" then
          (if .cur != null and $r.subtype == "informational" and ($r.content | type) == "string"
              and (($r.content | jstrim) as $x | [idle_notice_prefixes[] | select(. as $p | $x | startswith($p))] | length > 0)
           then .cur.notice = true else . end)
          | (if ($r.subtype | type) == "string" and ($r.subtype == "stop_hook_summary" or $r.subtype == "turn_duration") and .e
             then .s = true else . end)
        elif $t == "assistant" then
          .e = ($m.stop_reason == "end_turn") | .s = false | (if .cur != null then .cur.after = true else . end)
        elif $t == "user" then
          if $r.isCompactSummary == true or $r.isMeta == true then .
          else (if .cur != null and ($m.content | type) == "array" and ($m.content | length) > 0
                   and ([$m.content[] | select(type == "object" and .type == "tool_result")] | length) == ($m.content | length)
                then .cur.after = true else . end)
               | .e = false | .s = false end
        elif $t == "attachment" and ($r.attachment | type) == "object" and $r.attachment.type == "queued_command" then
          .e = false | .s = false
        else . end)
  | .cur
  | if . == null then false else (.notice or (.trigger == "auto" and .fin)) and (.after | not) end;

# HOW A BACKGROUND AGENT'S TRANSCRIPT ENDS (D-8368; the restart manifest's program, `ccd/lib/inflight-manifest.py`, hands it one
# raw tail window per agent). The input is a window of whole lines as a string: the program has already cut a partial first line
# when it read from mid-file. The answer is one word: `finished` (the newest real row is an assistant row that is not an API
# error and whose `stop_reason` is `end_turn`), `rate-limit` or `rate-limit <resetsAt>` (a `lb_ratelimit` row, with `lb_reset`'s
# integer when it has one), `open` (any other newest user or assistant row: a `tool_use` with no result after it, a tool result,
# an API error that is not a rate limit, another `stop_reason`) or `none` (no user or assistant row). NOT `complete`, which
# accepts `tool_use`. Non-user, non-assistant rows and chatter user rows are stepped over. A line that does not parse sets the
# candidate to `open`, FAIL CLOSED as `limit_banner` clears on one, and a later whole row replaces it: a torn final line (a field
# with no terminating newline that is not an object) is evidence the agent was still writing. The newest row left is a `reduce`
# over the lines, never `first` (the jq 1.6 rule above); each parse's `try` sits inside its own array constructor (`lb_row`).
def agent_end:
  split("\n") as $f
  | (if ($f | length) > 0 and $f[-1] == "" then $f[:-1] else $f end) as $ls
  | reduce $ls[] as $l (null; . as $c
      | [$l | lb_row] as $r
      | if $r == [] then "open"
        else $r[0] as $row
        | if ($row.type == "user" or $row.type == "assistant") | not then $c
          elif ($row | lb_ratelimit) then ($row | lb_reset) as $x | if $x == "" then "rate-limit" else "rate-limit " + $x end
          elif $row.type == "user" and ($row.message | type) == "object" and ($row.message.content | chatter) then $c
          elif $row.type == "assistant" and $row.isApiErrorMessage != true and ($row.message | type) == "object"
            and $row.message.stop_reason == "end_turn" then "finished"
          else "open" end
        end)
  | . // "none";

# WHAT A START LOADED (Overlord W1 sandbox, Task 4; the measurement is
# docs/superpowers/plans/2026-11-14-overlord-w1/w1-sandbox/load-path.md). The hook's loads report reads the start
# attachments Claude Code writes before a start's first request. `$h` is the transcript before the start's recorded byte
# offset, `$w` the transcript from it, `$c` the window of the newest reported fresh start of this same transcript when the
# hook may carry from it (a resume whose digest and build equal that start's report, slug resume-carries-its-own-start),
# else "", and `$last` true on the hook's last try. The answer is `{state: "wait"}` until the window holds the first-request
# marker (an `api-request` row of `querySource` `repl_main_thread`) and, after it, the first `prompt_snapshot` that carries
# `tools` or a second marker; on the last try it does not wait for the snapshot. Then `{state: "ready", ...}` with, per
# kind, its list or "unmeasured" (never an empty list for a kind that was not seen):
#   instr      the window's newest `instructions` before the marker: [{type, path}] (the hook hashes each file);
#   hookCmds   the window's SessionStart `hook_success` and `hook_non_blocking_error` commands (the hook hashes each);
#   skills     the newest `skill_listing` names at or before the marker, in the window or, at a resume, before it;
#   agents     `agent_listing_delta` folded from the newest `isInitial` one: added types less removed ones;
#   tools      the first tool-bearing `prompt_snapshot` after the marker: each tool's name (slug
#              tools-read-from-the-prompt-snapshot); toolServers: the servers its tools name.
#   ctx        every string the window's SessionStart `hook_additional_context` rows hold before the marker (W2r PR 2,
#              plan question 4; the hook hashes each, and only the digests leave the box). The start writes them before
#              its first request, so once the marker stands an empty list is a measurement, never carried from another start.
# A shape this build does not know reads that kind "unmeasured".
def sl_rows: split("\n") | map(select(length > 0) | [turn_row] | .[] | select(type == "object" and .isSidechain != true));
def sl_marker: .type == "api-request" and .querySource == "repl_main_thread";
def sl_att($k): select(.type == "attachment" and (.attachment | type) == "object" and .attachment.type == $k) | .attachment;
def sl_every(f): (map(f) | index(false)) == null;
def sl_names: if type == "array" and sl_every(type == "string") then sort | unique else "unmeasured" end;
def sl_hooks: [.[] | (sl_att("hook_success"), sl_att("hook_non_blocking_error")) | select(.hookEvent == "SessionStart") | .command]
  | if length == 0 then "unmeasured" elif sl_every(type == "string") then . else "unmeasured" end;
def sl_ctx: [.[] | sl_att("hook_additional_context") | select(.hookEvent == "SessionStart") | .content]
  | if sl_every(type == "array" and sl_every(type == "string")) then [.[][]] else "unmeasured" end;
def sl_instr: [.[] | sl_att("instructions")] | if length == 0 then "unmeasured" else .[-1].files
  | if type == "array" and sl_every(type == "object" and (.path | type) == "string" and (.type | type) == "string")
    then map({type, path}) else "unmeasured" end end;
# The byte length of `$w` before its first main-thread request marker (the start's window end, relative to the window's
# start): `loadlast` records it, so a resume's carry reads that start's own window only (review 2135 F4).
def sl_end($w): ($w | split("\n")) as $L
  | ([range(0; $L | length) | select([$L[.] | select(length > 0) | turn_row | select(type == "object" and .isSidechain != true and sl_marker)] | length > 0)] | .[0]) as $i
  | [$L[:$i][] | utf8bytelength + 1] | add // 0;
def start_loads($h; $w; $c; $src; $last):
  ($w | sl_rows) as $W | ($h | sl_rows) as $H
  | ([$W | to_entries[] | select(.value | sl_marker) | .key]) as $ms
  | if ($ms | length) == 0 then {state: "wait"} else $ms[0] as $m
  | ([$W[($m + 1):][] | sl_att("prompt_snapshot") | select(.tools != null)] | .[0]) as $snap
  | if $snap == null and ($ms | length) < 2 and ($last | not) then {state: "wait"} else
    ($W[:$m]) as $pre | ($c | sl_rows) as $C | ($H + $pre) as $hist
    | ([$hist[] | sl_att("skill_listing")] | .[-1]) as $sk
    | ([$hist[] | sl_att("agent_listing_delta")]) as $ad
    | ([$ad | to_entries[] | select(.value.isInitial == true) | .key] | .[-1]) as $ai
    | {state: "ready", end: sl_end($w),
       instr: (($pre | sl_instr) as $i | if $i == "unmeasured" and $c != "" then ($C | sl_instr) else $i end),
       hookCmds: (($pre | sl_hooks) as $k | if $k == "unmeasured" and $c != "" then ($C | sl_hooks) else $k end),
       skills: (if $sk == null or ($src != "resume" and ([$pre[] | sl_att("skill_listing")] | length) == 0) then "unmeasured" else $sk.names | sl_names end),
       agents: (if $ai == null then "unmeasured"
                else reduce $ad[$ai:][] as $d ([]; if ($d.addedTypes | type) != "array" then "unmeasured" elif . == "unmeasured" then .
                  else (. + $d.addedTypes) - (if ($d.removedTypes | type) == "array" then $d.removedTypes else [] end) end) | sl_names end),
       tools: (if $snap == null or ($snap.tools | type) != "array" then "unmeasured" else [$snap.tools[] | .name] | sl_names end),
       toolServers: (if $snap == null or ($snap.tools | type) != "array" then "unmeasured" else [$snap.tools[] | .server | select(. != null)] | sl_names end),
       ctx: ($pre | sl_ctx),
       carried: ($c != "" and ((($pre | sl_instr) == "unmeasured") or (($pre | sl_hooks) == "unmeasured")))}
    end end;

# The loads report's two helpers for ccd/session-hook.sh (W1 sandbox, Task 4). `loads_hash_items`: over `start_loads`'s
# ready answer, each instruction file as `F<path>`, each SessionStart hook command as `C<command>` and each printed context
# entry as `X<text>` (W2r PR 2), NUL-terminated, in that order, for the hook to hash (jq has no digest; the hook hashes what
# follows the one-letter tag). `loads_body`: over the hook payload, the report's body, with the digests in `$x` in the same
# order (a digest not of sha256's shape reads its kind "unmeasured"); `carriedFrom` only when the answer carried a kind from
# the earlier start `$cf` names. An answer from before `ctx` existed sends `startContext` "unmeasured".
def loads_hash_items: (.instr | arrays | .[] | "F" + .path + "\u0000"), (.hookCmds | arrays | .[] | "C" + . + "\u0000"),
  (.ctx | arrays | .[] | "X" + . + "\u0000");
def loads_body($o; $x; $id; $rid; $lp; $rc; $ver; $wd; $cf; $at):
  ($o.instr | if type == "array" then length else 0 end) as $n
  | ($o.hookCmds | if type == "array" then length else 0 end) as $k
  | def inws: $wd != "" and (. == $wd or startswith($wd + "/"));
    def bad: test("\\A[0-9a-f]{64}\\z") | not;
  {fromId: $id, fromUuid: (.session_id // "" | tostring), reportId: $rid,
   profileRole: ($lp | split(":")[0] | if . == "" then null else . end),
   profileDigest: ($lp | if contains(":") then split(":")[1] else null end),
   launchRc: (if $rc == "on" or $rc == "off" then $rc else null end), claudeVersion: (if $ver == "" then null else $ver end),
   permissionMode: (.permission_mode | strings // null),
   cwdInWorkspace: (if $wd == "" or (.cwd | type) != "string" then null else (.cwd | inws) end), reportedAt: $at,
   loaded: {instructions: (if $o.instr == "unmeasured" or ($x[:$n] | sl_every(bad | not) | not) then "unmeasured"
              else [range(0; $n) as $i | $o.instr[$i] | {type, name: (.path | split("/") | .[-1]), inWorkspace: (.path | inws), sha256: $x[$i]}] | sort_by(.name) end),
            hooks: (if $o.hookCmds == "unmeasured" or ($x[$n:$n + $k] | sl_every(bad | not) | not) then "unmeasured" else $x[$n:$n + $k] | sort end),
            skills: $o.skills, agents: $o.agents, tools: $o.tools, toolServers: $o.toolServers,
            startContext: (if ($o.ctx | type) != "array" or ($x[$n + $k:] | length) != ($o.ctx | length) or ($x[$n + $k:] | sl_every(bad | not) | not)
              then "unmeasured" else $x[$n + $k:] | sort end)}}
  + (if $cf != "" and $o.carried == true then {carriedFrom: $cf} else {} end);

# THE REPLY OF THE TURN A WINDOW ENDS IN (Overlord W1 chat, PR B; plan w1-chat.md Task 5, slug a-reply-is-a-turns-text). The session hook's main-turn `Stop` arm hands `turn_reply` the last REPLY_READ_MAX_BYTES
# of the transcript, as a string (the parameter is how it travels: a named `--arg` is not visible inside a module), and reports
# what it answers: ONE object `{entryUuid, text}`, or nothing.
#   * The window's first line may be cut: every line is parsed alone (`turn_row`, each parse's `try` inside its own array
#     constructor, the jq 1.6 rule above) and a line that does not parse, or parses to anything but an object, is stepped over.
#     A line with a lone surrogate escape is read through `unsurrogate` as everywhere in this module, which rewrites that
#     line's surrogate escapes (a valid pair on that one line too), so such a row's emoji read as other characters: rare, and
#     the reply is the Overlord's own text, not a decision.
#   * Sidechain rows (`isSidechain == true`) are no part of the main thread's turn: they neither open it nor key it nor
#     add text. Rows that are neither user nor assistant are stepped over, but for an ABSORBED MESSAGE (below).
#   * A REPLY IS ONE TURN'S TEXT (review 4173 F1, call 1952): `$k` is the key of the reply the hook last reported for this session
#     (`$REG/<id>.replykey`, "" when none is kept). When a main-thread row of the window bears it, THE TURN begins right after that
#     row, whatever opened the turn: a background-task notice or a typed command (neither is a prompt) after a reported Stop takes
#     in nothing of the reported reply, and a prompt the model took in the middle of a turn does not move the start, so the turn's
#     earlier text is still reported. The row is found from the end by the same tail recursion. A key the window does not hold
#     (the window has moved past it, or it is another transcript's) or no key falls back to the rule below.
#   * Failing that, THE TURN begins after the newest main-thread user row that is a real prompt, by this module's own `prompt` (the one
#     definition the continuation reader uses: not a tool result, not meta, not a compact summary, not a slash command's
#     echo, a leading tag or an interruption notice). It is found from the end, by a tail recursion that stops at the first
#     hit (no `first`, `limit` or `label`, the jq 1.6 rule above), so a window of large tool results costs one pass.
#     A WINDOW WITH NO PROMPT ANSWERS NOTHING: its assistant rows may be the tail of a turn that began before the window
#     (the cut ate its prompt), and sending them as "the reply" would hand the Overlord's chat half of a reply, or an
#     earlier turn's, under this turn's key. A prompt with no assistant row after it answers nothing, as does a turn with
#     no text.
#   * An API ERROR ROW (`isApiErrorMessage == true`) is Claude Code's own notice, not the Overlord's words, so it is stepped over
#     as `complete` steps over it: its text is no part of the reply and it never keys one. A turn whose assistant rows are all
#     error rows answers nothing.
#   * THE TEXT is the `text` blocks of every main-thread assistant row after the prompt, in order (a plain-string content
#     counts as one), joined by one blank line; a block that is only whitespace (`jsws`) is not text. Thinking, redacted
#     thinking, tool input and tool output (a tool result is a user row) are never in it. One turn is many rows, as Claude
#     Code writes one row per content block, so a turn of text, a tool call and more text is two blocks, not one.
#   * THE KEY, `entryUuid`, is the uuid of the turn's LAST main-thread assistant row that is not an API error row, whether or not that row has text, in
#     the 36-character lower-case shape `continued_in` reads (a row with no such uuid answers nothing, as nothing could key it).
#   * THE ANSWERED IDS (review 4173 F2, call 1953): `answers` are the operator-message ids the turn's own prompt rows name, each line
#     of each main-thread user row from the turn's start that is a real prompt (`prompt`) read by `nudge`, the picked-up arm's one
#     grammar, ascending and without repeats. A tool result is never a prompt, so a message's text the Overlord read through its door
#     names nothing. A line the operator typed or pasted that is shaped like the nudge does name its id: the server verifies each id
#     (this session's, readable) and links only a verified one, so the worst such a line can do is make the reply more private or link
#     it to another of the session's own messages. Past `reply_answers_max` (a copy of REPLY_ANSWERS_MAX) the newest are sent with
#     `answersCut: true`, and the server records that reply off the record.
#   * AN ABSORBED MESSAGE (review 4237 F2): a message Claude Code takes in mid-turn is written as an `attachment` row of type
#     `queued_command` (its text in `prompt`) and never as a user row (server/src/transcript/parse.ts#absorbedPrompt). Such a
#     main-thread row from the turn's start names its message exactly as a prompt row does, by `nudge` on each line of its `prompt`;
#     it neither opens a turn nor ends one, nor adds text. A row of that shape whose `prompt` is not a string names no id this reader
#     can read, so it sends the doubt: `answersCut: true`, and the reply is off the record.
#   * WHAT OPENED THE TURN, `opener` (chat B carries, rule 1): "prompt" only when the turn's opening rows (the main-thread user and
#     absorbed rows after its start, before its first assistant row) end in a real prompt
#     (`prompt`), with nothing before it but prompts and chatter (`tr_chatter`: a compaction summary, a command's echo, or text that
#     leads with a tag other than a task notice, such as a command's stdout or a caveat). Anything else is "other": a task notice, a
#     typed command alone, a meta row with no leading tag (a scheduled wake), an absorbed row, and every turn found by no key (a
#     session's first reply, a key past the window, a transcript a clear replaced), whose bounds are not proven: such a turn starts
#     right after the newest prompt the reader found, so no prompt can stand among its opening rows. The server reads
#     "other" as never more public than the previous reply (`replyLinks`), so a mistake here falls off the record.
#   * THE LAUNCHING TURNS, `carries` (shape B, the coordinator's ruling): a task notice (a user row that is no tool result, or an
#     absorbed row, whose text leads with a `task-notification` tag) names the tool call that launched its task in its
#     `tool-use-id` tag, read from the notice's head only (before any `summary` or `result` tag, where the task's own words may hold
#     such a tag). When that call stands in the window's main thread at or before the turn's start, the turn carries the work of the
#     turn that launched it, and the key of that turn's reply is carried: the last non-error assistant row of the first `end_turn`
#     message at or after the launch, the key this hook built at that turn's Stop. The walk stops at the launching turn's own end: a
#     main-thread prompt row, or an assistant row with a stop reason other than `tool_use` and `end_turn` (a max-tokens, refusal or
#     stop-sequence ending), before the first `end_turn` means that one is a later turn's, so there is no end (review 4320 D1, slug
#     launch-walk-stops-at-the-next-prompt). A notice for a call this turn made is the turn's own work and carries nothing. A notice
#     that names no call, a call the window does not hold, a launching turn with no `end_turn` before this turn's start, a launching
#     row that bears no uuid, or more than `reply_carries_max` (a copy of REPLY_CARRIES_MAX) keys, sends the doubt
#     (`answersCut: true`); past the bound the list is EMPTY, never the first `reply_carries_max` (ruling 2161: a doubt carries no
#     keys). Measured over the 40 newest transcripts on the box that wrote this (the last 4 MiB each): 137 of 144 notices tied, 3
#     named a call outside the window and 4 named none. The server looks each key up among every session's replies.
# `reply_cut($max)` cuts a string to at most `$max` UTF-8 bytes at a code point, never mid-character, and says whether it did;
# `reply_report($w; $k; $id; $turnAt; $at; $max)` is the report's body over a window: `{kind: "reply", entryUuid, turnAt, text,
# truncated, answers, opener, carries}`, `answersCut: true` when the list was cut or a row raised the doubt (absent otherwise), and
# `fromId` and `at`. The hook sends the body as built, so the two record-state fields add no line to it.
# It carries no `fromUuid`: the hook adds the event's own session id at each send (`_hook_reply_send`), so a body spooled before the
# registry's uuid moved is sent under the current one (review 4173 F3). `droppedBefore` is the hook's spool's to add, never this body's.
# THE OPERATOR-MESSAGE NUDGE LINE (moved here from the session hook's `DOOR_NUDGE_JQ` by chat PR B's fix round 1, call 1953, so the
# hook's picked-up arm and the reply's answered ids read ONE grammar; its digit test is spelled without `all`, which this module
# never uses (continued-in-parity.test.ts, D-4940), and answers as the hook's did): a string that is EXACTLY
# `renderOperatorMessageNudge` (server/src/coord/envelope.ts) answers its message id as a number, a canonical positive safe integer;
# anything else answers nothing. session-hook-door-reports.test.ts holds it to the renderer, character by character.
def nudge: "ccrc-mail: you have new mail. Operator message " as $h | ": read it with your messages door." as $t | if startswith($h) and endswith($t) and length > ($h | length) + ($t | length) then .[($h | length):-($t | length)] | select((length <= 15 or (length == 16 and . <= "9007199254740991")) and (explode | [.[] | select(. < 48 or . > 57)] == [] and .[0] != 48)) | tonumber else empty end;
def tr_isuuid: type == "string" and length == 36 and ([explode[] | select((. == 45 or (. >= 48 and . <= 57) or (. >= 97 and . <= 102)) | not)] == []);
def tr_nonblank: explode as $c | def f($i): if $i >= ($c | length) then false elif ($c[$i] | jsws) then f($i + 1) else true end; f(0);
def tr_absorbed: .type == "attachment" and (.attachment | type) == "object" and .attachment.type == "queued_command";
def tr_rows($w): [$w | split("\n")[] | select(length > 0) | [turn_row] | .[]
  | select(type == "object" and .isSidechain != true and (.type == "user" or .type == "assistant" or tr_absorbed))];
def tr_find($rows; $i): if $i < 0 then null elif $rows[$i].type == "user" and ($rows[$i] | prompt) then $i else tr_find($rows; $i - 1) end;
def tr_key($rows; $k; $i): if $k == "" or $i < 0 then null elif $rows[$i].uuid == $k then $i else tr_key($rows; $k; $i - 1) end;
def tr_texts: (.message | if type == "object" then .content else null end) as $c
  | if ($c | type) == "string" then [$c]
    elif ($c | type) == "array" then [$c[] | select(type == "object" and .type == "text" and (.text | type) == "string") | .text]
    else [] end;
def tr_noticeid: jstrim as $n
  | if ($n | startswith("<task-notification")) and (($n | explode)[18] as $c | $c == 62 or ($c | jsws)) then
      ($n | split("<summary>")[0] | split("<result>")[0]) as $h
      | if ($h | contains("<tool-use-id>")) then ($h | split("<tool-use-id>")[1] | split("</tool-use-id>") | if length > 1 then .[0] | jstrim else "" end)
        else "" end
    else null end;
def tr_noresult: (.message | if type == "object" then .content else null end) as $c
  | ($c | type) != "array" or [$c[] | select(type == "object" and .type == "tool_result")] == [];
def tr_notices: if tr_absorbed then [.attachment.prompt | select(type == "string") | tr_noticeid | select(. != null)]
  elif .type == "user" and tr_noresult then [tr_texts[] | tr_noticeid | select(. != null)] else [] end;
def tr_chatter: .type == "user" and tr_noresult and (.isCompactSummary == true
  or ([tr_texts[] | select(tr_nonblank) | jstrim] as $t | $t != [] and [$t[] | select((cmdname or (tagled and tr_noticeid == null)) | not)] == []));
def tr_opening($rows; $i; $o): if $i >= ($rows | length) or $rows[$i].type == "assistant" then $o else tr_opening($rows; $i + 1; $o + [$rows[$i]]) end;
def tr_end($rows; $i): if $i >= ($rows | length) then null
  elif $rows[$i].type == "assistant" and $rows[$i].isApiErrorMessage != true and ($rows[$i].message | type) == "object"
    and $rows[$i].message.stop_reason == "end_turn" then $i
  elif $rows[$i].type == "user" and ($rows[$i] | prompt) then null
  elif $rows[$i].type == "assistant" and $rows[$i].isApiErrorMessage != true and ($rows[$i].message | type) == "object"
    and ($rows[$i].message.stop_reason | . != null and . != "tool_use") then null
  else tr_end($rows; $i + 1) end;
def tr_last($rows; $i; $j): if $i >= ($rows | length) or $rows[$i].type != "assistant" then $j
  elif $rows[$i].isApiErrorMessage == true then tr_last($rows; $i + 1; $j) else tr_last($rows; $i + 1; $i) end;
def tr_launch($rows; $uses; $p): $uses[.] as $i
  | if . == "" or $i == null then {doubt: true}
    elif $i > $p then {}
    else tr_end($rows; $i) as $e
    | if $e == null or $e > $p then {doubt: true}
      else tr_last($rows; $e; $e) as $l
      | if $l > $p or ($rows[$l].uuid | tr_isuuid | not) then {doubt: true} else {key: $rows[$l].uuid} end
      end
    end;
def reply_carries_max: 64;
def tr_turn($w; $k):
  tr_rows($w) as $rows
  | (tr_key($rows; $k; ($rows | length) - 1) // tr_find($rows; ($rows | length) - 1)) as $p
  | if $p == null then empty
    else [$rows[$p + 1:][] | select(.type == "assistant" and .isApiErrorMessage != true)] as $a
    | if ($a | length) == 0 or ($a[-1].uuid | tr_isuuid | not) then empty
      else [$a[] | tr_texts[] | select(tr_nonblank)] as $t
      | if $t == [] then empty
        else tr_opening($rows; $p + 1; []) as $o
        | ([range(0; $rows | length) as $i | $rows[$i] | select(.type == "assistant") | .message
            | select(type == "object") | .content | select(type == "array") | .[]
            | select(type == "object" and .type == "tool_use" and (.id | type) == "string") | {key: .id, value: $i}] | from_entries) as $uses
        | [$rows[$p + 1:][] | tr_notices[] | tr_launch($rows; $uses; $p)] as $l
        | ([$l[] | .key | select(. != null)] | unique) as $c
        | {entryUuid: $a[-1].uuid, text: ($t | join("\n\n")),
              answers: ([$rows[$p:][] | ((select(.type == "user" and prompt) | tr_texts[]),
                (select(tr_absorbed) | .attachment.prompt | select(type == "string"))) | split("\n")[] | nudge] | unique),
              opener: (if ($o | length) > 0 and ($o[-1] | .type == "user" and prompt)
                and [$o[:-1][] | select(((.type == "user" and prompt) or tr_chatter) | not)] == [] then "prompt" else "other" end),
              carries: (if ($c | length) > reply_carries_max then [] else $c end),
              doubt: ([$rows[$p:][] | select(tr_absorbed and ((.attachment.prompt | type) != "string"))] != []
                or [$l[] | select(.doubt == true)] != [] or ($c | length) > reply_carries_max)} end
      end
    end;
def turn_reply($w; $k): tr_turn($w; $k) | {entryUuid, text};
def reply_cut($max): if utf8bytelength <= $max then {text: ., truncated: false}
  else (.[:$max] | explode) as $c
  | [foreach $c[] as $x (0; . + (if $x < 128 then 1 elif $x < 2048 then 2 elif $x < 65536 then 3 else 4 end); .)] as $s
  | {text: ($c[:([$s[] | select(. <= $max)] | length)] | implode), truncated: true} end;
def reply_answers_max: 64;
def reply_report($w; $k; $id; $turnAt; $at; $max):
  tr_turn($w; $k) | (.text | reply_cut($max)) as $c
  | {kind: "reply", entryUuid, turnAt: $turnAt, text: $c.text, truncated: $c.truncated, answers: .answers[-reply_answers_max:], opener, carries}
  + (if (.answers | length) > reply_answers_max or .doubt then {answersCut: true} else {} end) + {fromId: $id, at: $at};

# THE TURN'S END AND ITS TOOL COUNTS (collaboration G; design 2026-12-01 §2.2 and §6.1; plan 2026-12-04 Task 5). The session hook's
# main-thread `Stop` of a CHILD hands `turn_end_report` the last REPLY_READ_MAX_BYTES of the transcript, as `turn_reply` is handed it.
#   * THE TURN is bounded as `tr_turn` bounds it: after the row keyed `$k` (`$REG/<id>.turnendkey`, the key this arm last reported,
#     its own file, not the reply's: the X5 constraint) when the window holds it, else after the newest main-thread real prompt.
#   * THREE WORDS, never folded (`tr_turn` folds the two empty cases into nothing, which is why this is not a flag on it):
#     `start-not-in-tail` when neither row is in the window: nothing was measured, so it carries no counts, never 0;
#     `no-text` when the turn is found and its non-error assistant rows hold no non-blank text; `text` otherwise, the text joined
#     as the reply's is and cut by `reply_cut($max)`.
#   * `entryUuid`, the turn's last non-error assistant row's uuid when it has the 36-character shape, is the hook's next key; it is
#     not part of the body the door takes. On `start-not-in-tail` it is the WINDOW's last such row (`tr_lastkey`, the skip key's
#     rule), so one unproven start is followed by a keyed turn, never by a run of them (the worker's own review after Task 7,
#     recorded under D-9411).
#   * THE COUNTS (`turn_tools`): every `tool_use` block of the turn's main-thread assistant rows is `tools` (work) or `plumb`, by the
#     §6.1 grammar. Only a Bash call can be plumbing (rule 1). Its command is split into segments at `;`, `&&`, `||`, `|`, `|&` and
#     newlines outside quotes (rule 2, `tt_segs`); a segment's head is its first word after leading `NAME=value` words (rule 3); the
#     head names the client when its base name, after any path, is one of `plumbing_list.names`, or when it is a variable an earlier
#     segment of the same command assigned a path with such a base name (rule 4); a plumbing segment is such a head followed by one of
#     `plumbing_list.verbs`, or a segment that only assigns (rule 5); a call is `plumb` only when every segment is (rule 6).
#     THE FORMS §8.1 X2 SETTLED (Collaboration 6.1 A Task 1, D-9392; the fixture `server/test/fixtures/plumbing-grammar/cases.json` is
#     the table, each plumbing row with its work twin), all in the safe direction (the stall clock can only restart too often, never
#     ring a busy worker; whatever the scanner cannot read makes the whole call `tools`), except the open feeder spellings below
#     (review 5146 F2: a brace word or a backslash-newline that bash turns into `-v`), which read a working call as plumbing:
#       * A HEREDOC (`<<W`, `<<-W`, `<<'W'`, `<<"W"`) is plumbing only when the call holds exactly one, its own segment is plumbing,
#         and its body is terminated. The body is the lines AFTER the opener's line up to the first line equal to the delimiter
#         (`<<-` strips leading tabs). The rest of the opener's line is read as segments as before, so `<<EOF && make all` and
#         `<<EOF;make all` are work, and so is every line after the delimiter line that is not plumbing. A quoted delimiter makes the
#         body inert; an unquoted body is inert only when it holds no `$(` and no backtick. A second heredoc, an unterminated body
#         and a delimiter that is not one plain word are work. A body's quotes and parentheses are text (an `it's` or a `(D-1)`).
#       * A HERE-STRING (`<<<word`) is an argument of its segment, judged by the quote rules that stand.
#       * A `printf` or `echo` PIPED INTO THE CLIENT is plumbing when its head is exactly that word (no path, no variable), it has no
#         unquoted `<` or `>` (a redirection writes), no substitution, it is joined by a single `|` (never `|&`), and the next
#         segment is a plumbing client call. Each segment records the separator that ended it and whether it holds a redirection.
#         A word after the head starting with `-v` (review 5125 F8: `printf -v` evaluates a subscript) and a first word after the
#         head that holds a `$` (review 5134 F4: bash expands it before the builtin reads its options) make the feeder work.
#         OPEN (review 5146 F2): a brace word that expands to `-v` and a backslash-newline inside the option word, which bash
#         deletes before printf reads its options, still read as plumbing.
#       * A CLIENT VARIABLE ASSIGNED AGAIN before a substitution in the same segment is work (review 5125 F5, `tt_rebound`), and so is
#         a prefix or assign-only assignment of a name on `tt_envbad`'s list (the shell's and the loader's startup names, HOME, and
#         the HTTP tool's config homes).
#       * AN UNQUOTED `#` AT THE START OF A WORD is work: bash reads the rest of the line as a comment, which this grammar does not
#         model. A `#` in quotes, inside a word (`a#b`) or in an inert heredoc body is text.
#       * A SINGLE `&` is work, whatever follows. A redirection's `&` (`2>&1`, `&>`, `>&2`) is not a single `&`.
#       * A COMMAND SUBSTITUTION is plumbing in exactly one place: an assignment word whose WHOLE value is `$(...)` or `"$(...)"`, in
#         a segment that only assigns, whose text is a plumbing call by these same rules with no substitution of its own (one level).
#         The scanner finds the closing parenthesis with the state it keeps outside (quotes, escapes, a heredoc body opened inside),
#         parses the text into its own segments, and leaves a marker in the word. The text is judged with the client variables the
#         earlier segments of the same command assigned (so the skill's `body=$("$API" mail send ... <<JSON` is plumbing after its
#         `API=` line) and assigns none outward; an assignment whose value is a substitution never names a client variable, so
#         `X=$(ccrc-api whoami)` then `"$X" mail inbox` is work. A substitution anywhere else (an argument, a head, a partial
#         value, two adjacent, a nested one, a backtick, a process substitution `<(`, one it cannot close) is work.
#     A parenthesis, an unterminated quote or escape, and a command longer than `tt_max` characters are work. Section 6.1 settles X2 by
#     editing this grammar and `plumbing_list`, never the hook.
#   * THE TURN'S BUDGET (review 4958 F1): the segment reader's cost grows with the characters it reads, so one turn reads at most
#     `tt_budget` characters of commands in all. The first Bash call that would pass it, and every call after it, is counted as
#     work unread (the safe direction above), and the counts carry `toolsCut: true`: cut, never complete. A call that is not a
#     Bash command of at most `tt_max` characters costs nothing from the budget, being work by rule 1 or the long-command rule.
#   * `plumbing_list` is §6.1's list, exactly: the client's two names (`shared/api.ts#commandNames('api')`) and the verbs. A jq
#     cannot read a TypeScript table, so this is a static copy, and hook-plumbing-list.test.ts pins it against `commandNames('api')`
#     and the client's verb table in both directions (D-9339: a def here, beside its one reader, not a lib file of its own).
#   * Spelled without `first`, `limit`, `any`, `all`, `IN`, `nth` or `label` (the jq 1.6 rule above): membership is `tt_in`, and
#     the segment reader is one `reduce` over the command's code points with a one-character look ahead and behind.
# `turn_end_report($w; $k; $id; $stopAt; $max; $since)` answers two lines (`jq -r`): `<entryUuid|-> <tools|-> <plumb|->`, then the body
# `{kind: "turn-end", word, text?, truncated?, tools?, plumb?, toolsCut?, stopAt, sinceAt?, fromId}` as one JSON line; the hook adds
# `fromUuid` and `at` at the send. A window with no rows at all is `start-not-in-tail`; an empty window answers the same.
# `$since` is the PREVIOUS Stop's stamp (epoch ms) or null (X5a, D-9411): the turn starts at the arm's key, which ignores `$since`
# entirely, else at the newest real prompt, and that fallback prompt counts only when it postdates the previous Stop (its stamp's
# whole second is after `$since`'s; no readable stamp is not proven), else `start-not-in-tail`. A number is also the body's `sinceAt`.
# X5b (D-9412): a turn found by the KEY with no non-error main-thread assistant row after it is a Stop with nothing new, answered as
# the head `- - -` and the body `-` (no report); a turn found by a PROMPT with no assistant row after it stays `no-text`.
# `turn_end_skip_key($w)` answers the uuid of the window's last non-error main-thread assistant row, or `-`: the key the hook keeps
# when its read of a turn fails or passes its deadline, so the span is recorded as skipped and the next Stop reads only what follows.
def plumbing_list: {names: ["ccrc-api", "overlord-api"],
  verbs: ["mail inbox", "mail list", "mail fetch", "mail ack", "mail send", "whoami", "timer set", "timer list", "peers list",
    "runs list", "work-state set", "work-state show", "note add", "note close", "note list"]};
def tt_max: 8192;
def tt_in($a): . as $x | [$a[] | select(. == $x)] != [];
def tt_base: split("/") | .[-1];
def tt_isname: explode as $c | ($c | length) > 0
  and ($c[0] | . == 95 or (. >= 65 and . <= 90) or (. >= 97 and . <= 122))
  and ([$c[1:][] | select((. == 95 or (. >= 48 and . <= 57) or (. >= 65 and . <= 90) or (. >= 97 and . <= 122)) | not)] == []);
def tt_assign: index("=") as $e | $e != null and $e > 0 and (.[:$e] | tt_isname);
# A word whose name part was quoted (`"x"=1`) is a command, not an assignment: it is stored with a leading \u0003, which no name holds.
def tt_ew: if .w == null then . else .ws += [(if .wq and (.w | tt_assign) then "\u0003" + .w else .w end)] | .w = null | .wq = false | .weq = false end;
def tt_es($s): tt_ew | if .ws == [] then . else .segs += [{ws: .ws, sep: $s, red: .red, wr: .wr}] | .ws = [] | .red = false | .wr = false end;
def tt_dterm: . == 32 or . == 9 or . == 10 or . == 13 or . == 59 or . == 38 or . == 124 or . == 60 or . == 62 or . == 40 or . == 41;
def tt_wq: if .weq then . else .wq = true end;
def tt_sp($c; $j): if $c[$j] == 32 or $c[$j] == 9 then tt_sp($c; $j + 1) else $j end;
# The redirections a client call may carry: `>&1`, `>&2`, and `>` of /dev/null (a space may stand before it); any other `>` writes.
def tt_rdok($c; $i): if $c[$i + 1] == 38 then ($c[$i + 2] == 49 or $c[$i + 2] == 50) and ($c[$i + 3] == null or ($c[$i + 3] | tt_dterm))
  else tt_sp($c; $i + 1) as $j | $c[$j:$j + 9] == [47, 100, 101, 118, 47, 110, 117, 108, 108] and ($c[$j + 9] == null or ($c[$j + 9] | tt_dterm)) end;
def tt_pn($c; $j): if $j < ($c | length) and ($c[$j] | . == 95 or (. >= 48 and . <= 57) or (. >= 65 and . <= 90) or (. >= 97 and . <= 122))
  then tt_pn($c; $j + 1) else $j end;
# A parameter expansion that can run code held in a variable: `$[`, `${!`, `${name[`, `${#name[`, `${name@` and `${name:` offsets.
def tt_pe($c; $i): if $c[$i + 1] == 91 then true
  elif $c[$i + 1] != 123 then false
  elif $c[$i + 2] == 33 then true
  else tt_pn($c; (if $c[$i + 2] == 35 then $i + 3 else $i + 2 end)) as $e | $c[$e] as $f
    | $f == 91 or $f == 64 or ($f == 58 and (($c[$e + 1] | . == 45 or . == 61 or . == 43 or . == 63) | not)) end;
# F8: LD_AUDIT, GCONV_PATH and HOME join the list (the loader audits, converts and reads startup files from them). Review 5134
# F9: CURL_HOME and XDG_CONFIG_HOME join it too, since they move the HTTP tool's config file the client reads, as HOME does.
def tt_envbad($ws): [$ws[] | select(tt_assign) | .[:index("=")]
  | select(tt_in(["BASH_ENV", "ENV", "PATH", "LD_PRELOAD", "LD_LIBRARY_PATH", "LD_AUDIT", "GCONV_PATH", "HOME", "CURL_HOME",
      "XDG_CONFIG_HOME", "SHELLOPTS", "PS4", "IFS"]))] != [];
def tt_add($x): .w = ((.w // "") + ([$x] | implode));
def tt_tabs: if startswith("\t") then .[1:] | tt_tabs else . end;
def tt_bend: . as $b | ($b.line | if $b.strip then tt_tabs else . end) == $b.d;
# A substitution's text is parsed by this same machine into its own segments (`.o` keeps the outer state, one level only); the outer
# word gets the marker \u0001<index>\u0002, and a command that holds either character itself is work.
def tt_open: if .nest then .bad = true
  else .o = {q: .q, w: .w, ws: .ws, segs: .segs, red: .red, wr: .wr, wq: .wq, weq: .weq, pend: .pend} | .nest = true
    | .q = 0 | .w = null | .ws = [] | .segs = [] | .red = false | .wr = false | .wq = false | .weq = false | .pend = null | .skip = true end;
def tt_close: if .pend != null then .bad = true
  else tt_es("") | (.subs | length) as $ix | .subs += [{segs: .segs}]
    | .q = .o.q | .w = ((.o.w // "") + "\u0001" + ($ix | tostring) + "\u0002") | .ws = .o.ws | .segs = .o.segs | .red = .o.red
    | .wr = .o.wr | .wq = .o.wq | .weq = .o.weq | .pend = .o.pend | .nest = false | .o = null end;
# F6: an unquoted `$` in a delimiter (`<<$'EOF'`) is refused like a backslash: bash reads it as `EOF`, this reads `$EOF`.
# F8: a CR right after the delimiter is refused: bash keeps it in the delimiter word, so the body ends at another line.
def tt_hdw($x; $nx): .hdw.q as $hq | .hdw.n as $hn
  | (if $hq != 0 then (if $x == $hq then .hdw.q = 0 else .hdw.d += ([$x] | implode) end)
     elif $x == 39 or $x == 34 then .hdw.q = $x | .hdw.quoted = true | .hdw.started = true
     elif $x == 92 then .bad = true
     elif $x == 36 then .bad = true
     elif ($x == 32 or $x == 9) and (.hdw.started | not) then .
     elif $x == 45 and $hn == 0 then .hdw.strip = true
     else .hdw.started = true | .hdw.d += ([$x] | implode) end)
  | .hdw.n += 1
  | if .bad or .hdw.q != 0 or (.hdw.started | not) or ($nx != -1 and ($nx | tt_dterm | not)) then .
    elif .hdw.d == "" or $nx == 13 then .bad = true
    else .pend = .hdw | .hdn += 1 | .hdw = null end;
def tt_segs: explode as $c | ($c | length) as $n
  | reduce range(0; $n) as $i ({q: 0, esc: false, skip: false, w: null, ws: [], segs: [], red: false, wr: false, wq: false, weq: false, pend: null, hdw: null, body: null,
        hdn: 0, nest: false, o: null, subs: [], bad: ([$c[] | select(. == 1 or . == 2 or . == 3)] != [])};
      $c[$i] as $x | (if $i + 1 < $n then $c[$i + 1] else -1 end) as $nx | (if $i + 2 < $n then $c[$i + 2] else -1 end) as $nn
      | (if $i > 0 then $c[$i - 1] else -1 end) as $pv
      | if .bad then .
        elif .skip then .skip = false
        elif .body != null then
          (if $x == 10 then (if (.body | tt_bend) then .body = null else .body.line = "" end)
           elif (.body.quoted | not) and ($x == 96 or ($x == 92 and $nx == 10) or ($x == 36 and ($nx == 40 or tt_pe($c; $i)))) then .bad = true
           else .body.line += ([$x] | implode) end)
        elif .hdw != null then tt_hdw($x; $nx)
        elif .esc then .esc = false | tt_add($x)
        elif .q == 39 then (if $x == 39 then .q = 0 else tt_add($x) end)
        elif .q == 34 then (if $x == 34 then .q = 0 elif $x == 92 then .esc = true
          elif $x == 96 then .bad = true elif $x == 36 and $nx == 40 then tt_open
          elif $x == 36 and tt_pe($c; $i) then .bad = true else tt_add($x) end)
        elif $x == 39 or $x == 34 then tt_wq | .q = $x | .w = (.w // "")
        elif $x == 92 then tt_wq | .esc = true | .w = (.w // "")
        elif $x == 96 or $x == 40 then .bad = true
        elif $x == 41 then (if .nest then tt_close else .bad = true end)
        elif $x == 36 and $nx == 40 then tt_open
        elif $x == 36 and ($nx == 39 or tt_pe($c; $i)) then .bad = true
        elif $x == 61 then .weq = true | tt_add($x)
        elif $x == 60 and $nx == 60 and $nn != 60 and $pv != 60 then
          (if .hdn > 0 then .bad = true
           else .skip = true | .red = true | .hdw = {d: "", quoted: false, strip: false, started: false, q: 0, n: 0} end)
        elif $x == 60 or $x == 62 then .red = true | (if $x == 62 and (tt_rdok($c; $i) | not) then .wr = true else . end) | tt_add($x)
        elif $x == 35 and .w == null then .bad = true
        elif $x == 32 or $x == 9 or $x == 13 then tt_ew
        elif $x == 10 then (if .pend != null then tt_es("\n") | .body = (.pend + {line: ""}) | .pend = null else tt_es("\n") end)
        elif $x == 59 then tt_es(";")
        elif $x == 124 then (if $nx == 124 then tt_es("||") | .skip = true elif $nx == 38 then tt_es("|&") | .skip = true else tt_es("|") end)
        elif $x == 38 then (if $nx == 38 then tt_es("&&") | .skip = true elif $pv == 62 or $pv == 60 or $nx == 62 then tt_add($x) else .bad = true end)
        else tt_add($x) end)
  | (if .body != null and (.body | tt_bend) then .body = null else . end)
  | if .q != 0 or .esc or .nest or .hdw != null or .pend != null or .body != null then .bad = true else tt_es("") end
  | {segs, bad, subs};
def tt_mark: contains("\u0001");
# F5: bash assigns left to right, so a substitution is judged with the client variables as they stood at the segment's start only
# when no word before it rebinds one of them: such a segment is work.
def tt_rebound($ws; $vs): [range(0; $ws | length) as $k | select($ws[$k] | tt_mark) | $ws[:$k][] | select(tt_assign) | .[:index("=")] | select(tt_in($vs))] != [];
def tt_whole: length > 2 and startswith("\u0001") and endswith("\u0002") and ([explode[] | select(. == 1)] | length) == 1;
def tt_head($ws): [range(0; $ws | length) | select(($ws[.] | tt_assign) | not)] | .[0];
def tt_client($s; $vs; $l): $s.ws as $ws | tt_head($ws) as $h
  | if $h == null or $s.wr or tt_envbad($ws) or ([$ws[] | select(tt_mark)] != []) then false
    else $ws[$h] as $hd
    | (if ($hd | index("/")) != null then ($hd | tt_base | tt_in($l.names))
       elif ($hd | startswith("$")) then ($hd | ltrimstr("$") | ltrimstr("{") | rtrimstr("}") | tt_in($vs))
       else ($hd | tt_in($l.names)) end) as $cl
    | ($ws[$h + 1] // "") as $a | ($ws[$h + 2] // "") as $b
    | $cl and (($a | tt_in($l.verbs)) or (($a + " " + $b) | tt_in($l.verbs))) end;
# F8: `printf -v name` evaluates a subscript in `name`, which can run a substitution held in quotes: any word after the head
# that starts with `-v` makes the feeder work. Review 5134 F4: so does a first word after the head that holds a `$`, bare,
# braced or quoted (words are stored with their quotes removed), since bash expands it before the builtin reads its options.
# Still open (review 5146 F2): a brace word and a backslash-newline that bash turns into `-v` pass both tests.
def tt_feeds($s; $nx; $vs; $l): $s.sep == "|" and ($s.red | not) and ([$s.ws[] | select(tt_mark)] == []) and (tt_envbad($s.ws) | not)
  and (tt_head($s.ws) as $h | $h != null and ($s.ws[$h] | tt_in(["printf", "echo"]))
    and ([$s.ws[$h + 1:][] | select(startswith("-v"))] == []) and (($s.ws[$h + 1] // "") | contains("$") | not))
  and ($nx != null and tt_client($nx; $vs; $l));
def tt_call($subs; $vars; $l):
  def tt_subok($vs): index("=") as $e | .[$e + 1:]
    | if tt_whole then $subs[(.[1:length - 1] | tonumber)] | tt_call([]; $vs; $l) else false end;
  . as $t
  | if $t.bad or $t.segs == [] then false
    else (reduce range(0; $t.segs | length) as $i ({vars: $vars, ok: true};
        if (.ok | not) then .
        else .vars as $vs | $t.segs[$i] as $s | $s.ws as $ws | tt_head($ws) as $h
        | if $h == null then
            (if $s.wr or tt_envbad($ws) or tt_rebound($ws; $vs) or [$ws[] | select(tt_mark) | select(tt_subok($vs) | not)] != [] then .ok = false
             else .vars = (reduce $ws[] as $w ($vs; ($w | index("=")) as $e | $w[:$e] as $nm
               | if ($w | tt_mark | not) and ($w[$e + 1:] | tt_base | tt_in($l.names)) then . + [$nm]
                 else map(select(. != $nm)) end)) end)
          elif tt_client($s; $vs; $l) or tt_feeds($s; $t.segs[$i + 1]; $vs; $l) then .
          else .ok = false end
        end)) | .ok
    end;
def tt_plumb($l): tt_call(.subs; []; $l);
def tt_budget: 32768;
def tt_cmd: if .name == "Bash" and (.input | type) == "object" and (.input.command | type) == "string"
    and (.input.command | length) <= tt_max then .input.command else null end;
def turn_tools($rows; $p; $l): reduce ($rows[$p + 1:][] | select(.type == "assistant") | .message | select(type == "object")
    | .content | select(type == "array") | .[] | select(type == "object" and .type == "tool_use") | tt_cmd) as $c
    ({tools: 0, plumb: 0, used: 0, cut: false};
      if $c == null then .tools += 1
      elif .cut or .used + ($c | length) > tt_budget then .tools += 1 | .cut = true
      elif ($c | tt_segs | tt_plumb($l)) then .used += ($c | length) | .plumb += 1
      else .used += ($c | length) | .tools += 1 end)
  | {tools, plumb} + (if .cut then {toolsCut: true} else {} end);
def tr_postdates($row; $since): $row.timestamp | type == "string" and length >= 19
  and ((.[:19] | try (strptime("%Y-%m-%dT%H:%M:%S") | mktime) catch null) as $t | $t != null and $t > ($since / 1000 | floor));
def tr_lastkey($rows): [$rows[] | select(.type == "assistant" and .isApiErrorMessage != true) | .uuid | select(tr_isuuid)]
  | if . == [] then null else .[-1] end;
def turn_end($w; $k; $max; $since):
  tr_rows($w) as $rows
  | tr_key($rows; $k; ($rows | length) - 1) as $kp
  | (if $kp != null then $kp else tr_find($rows; ($rows | length) - 1) as $f
      | if $f == null or ($since | type) != "number" or tr_postdates($rows[$f]; $since) then $f else null end end) as $p
  | if $p == null then {word: "start-not-in-tail"} + (tr_lastkey($rows) | if . == null then {} else {entryUuid: .} end)
    else [$rows[$p + 1:][] | select(.type == "assistant" and .isApiErrorMessage != true)] as $a
    | if $kp != null and $a == [] then {word: "nothing"} else
      [$a[] | tr_texts[] | select(tr_nonblank)] as $t
    | (if ($a | length) > 0 and ($a[-1].uuid | tr_isuuid) then {entryUuid: $a[-1].uuid} else {} end)
      + (if $t == [] then {word: "no-text"} else ($t | join("\n\n") | reply_cut($max)) as $x | {word: "text", text: $x.text, truncated: $x.truncated} end)
      + turn_tools($rows; $p; plumbing_list) end
    end;
def turn_end_report($w; $k; $id; $stopAt; $max; $since):
  turn_end($w; $k; $max; $since) as $e
  | if $e.word == "nothing" then "- - -", "-" else
    "\($e.entryUuid // "-") \($e.tools // "-") \($e.plumb // "-")",
    ({kind: "turn-end", word: $e.word} + ($e | with_entries(select(.key == "text" or .key == "truncated" or .key == "tools" or .key == "plumb"
        or .key == "toolsCut")))
      + {stopAt: $stopAt} + (if ($since | type) == "number" then {sinceAt: $since} else {} end) + {fromId: $id} | tojson) end;
def turn_end_skip_key($w): tr_lastkey(tr_rows($w)) // "-";
