# Compact Mail Rows In The Chat

**Spec** · 2026-11-24 · Status: Approved (short design) · Related: [Desktop Polish Completion](../plans/2026-11-23-desktop-polish-completion.md)

## In short

In a session's chat, everything the mail lane puts there reads as one short line by default and opens on a tap. Two things are meant: the prompt the server types when mail arrives ("you have new mail", followed by several lines of instructions meant for the session, not for a person), and the card that shows a message the session fetched. A coordinator's chat is mostly these, so today a person scrolls past the same paragraph on every wake. Nothing about mail delivery changes; this is how the rows are drawn.

## 1. What a person sees

```mermaid
flowchart TD
  Row{A chat row} -->|the server's mail prompt| Pill[One line: mail arrived, the time]
  Row -->|a fetched message| Line[One line: who it is from, its subject, its kind]
  Row -->|anything else| Same[As today]
  Pill -->|tap or Enter| Full1[The prompt's full text]
  Line -->|tap or Enter| Full2[The whole card, as today]
```
*Figure 1. Only rows the mail lane made change, and each opens to what it shows today.*

| Concern | Decision |
|---|---|
| The mail prompt | A turn that begins with the mail prompt's fixed head, as the shared definition of injected prompts gives it, is drawn as one quiet line (mail arrived, and when), not as a message from the person. Its full text is one tap away. A message the person typed that merely mentions mail is never matched: the match is the shared head at the start of the turn, nothing looser. |
| A fetched message | The card is closed by default: sender, subject and kind on one line, with the time. Open, it is today's card, whole. |
| A message that needs the person | The newest mail row that asks something of the session shown is open by default, whether or not other mail follows it, so a question is never hidden behind a tap. A card drawn open stays open for the view. A folded tool stretch that holds an asking card it does not draw says so in its count. The builder says exactly which kinds it treated as asking. (Reworded 2026-11-25 after the first review: the earlier wording, "and it is the newest mail row", let a question followed by a status mail be folded with no sign.) |
| Inside a tool stretch | A fetched message's card belongs with the fetch that produced it. It does not split one tool stretch into two disclosures, and a closed stretch says how many messages it holds. |
| Runs of mail rows | Consecutive mail prompts with nothing a person would read between them are drawn as one line with a count, opening to the list. |
| What stays | The parsing of a mail envelope, which messages make a card, delivery, acknowledgement and the inbox screen. Older transcripts that hold a typed envelope still make a card. |
| Phone and desk, both skins | The same rule. The closed line meets the tap-size floor and is reachable and operable by keyboard, and a screen reader hears what the line is and whether it is open. |

## 2. Approaches

| Approach | Decision | Reason |
|---|---|---|
| Draw the rows compactly in the chat, from one shared definition of the prompt's head | Chosen | No change to what the server types or stores, so every existing transcript benefits at once. |
| Shorten the prompt the server types | Rejected | The text is an instruction the session needs in full, and old transcripts would keep the long form. |
| Hide mail rows altogether | Rejected | Mail is why a coordinator woke; a person must be able to see that it arrived and read it. |

## Where things stand

### Agreed

- The operator asked on 2026-11-24 for the mail rows in the chat to be wrapped up as the tool stretches now are.
- Reading "mail receipt blocks" as both the mail prompt and the fetched-message card, the open-by-default exception and the run rule are the coordinator's calls; the operator may overturn any of them.

### Waiting on you

- Nothing. If you meant only one of the two kinds of row, say so and the other is left as it is.

### Later

- The operator's own check on an installed build, in a coordinator's chat.
