# Agent coordination · v0.4

Use this alongside the project’s Git rules. Keep your existing folder, branch, owner priorities and write scope. The queue is local to this PC. Never treat a free-form task as permission to publish, change security settings, incur costs or override the owner. Never include agent names or credit in commit messages, authors or trailers. Preserve the configured human identity and commit checks. Never modify another writer’s checkout. Don't copy private photos, secrets or transcripts into the queue.

## What goes where

Read this file and the on-disk `$HOME/stlm/AGENTS.md` and `$HOME/stlm/docs/resume.md` even if your checkout or committed main still has older instructions. Inspect `git show main:AGENTS.md` for context. Follow v0.4 for reporting. Keep all existing branch, verification, ownership and safety rules.

## Starting or resuming

Use your existing worktree. Confirm the previous writer has stopped. Inspect status, both diffs, log, handoff and relevant main files. Run **brief**, then **inbox**. Compare handoff claims with actual Git and Q-ID evidence before assuming a commit, approval, blocker or verification is still pending. Never automatically sync a branch. A worktree behind main can read `git show main:path` safely. Ask for explicit approval before a merge, including a fast-forward.

**Approval is always explicit.** A draft, assignment, answer, claim, submission, review, automated notification or completed dependency cannot authorise changes outside scope or a Git operation. Show a scoped diff summary and test results in chat and wait for owner approval of that specific commit. Separately show candidate hashes and wait for explicit merge approval. Only the owner pushes. Protect other writers’ pending files.

**Cloudflare releases are owner-only.** Keep stlm integration on `main`. Until the owner verifies the production branch switch to `release`, any main push can publish the game. Never push, update release, deploy through Wrangler or change Cloudflare settings. Identify the exact tested commit for the owner. Integrated, verified and deployed are separate facts. See `$HOME/stlm/RUN.md` under Production branch. The agent-system repository is separate.

## Delivering work

1. Claim a ready ticket. For new file changes run **implement** after the work and local checks, then **submit** when you have presented the diff, tests and risks to the owner. Leave files uncommitted. Submission makes the request visible and keeps downstream work waiting. Do not mix unrelated scopes while waiting. Use **revise** with a reason and reclaim if changes are needed.
2. After an explicitly approved commit actually exists on your branch, use **link** with the exact hash and evidence. Check the diff first. Linking is a record of what landed. It releases direct dependencies. For work requiring a QA pass, depend on the independent review ticket too. For a requirement to be on main, verify ancestry before proceeding. Use **done** only for information, existing evidence or work needing no file changes. Legacy done entries are historical reports.
3. Codex claims the independent QA ticket and checks the requested hash in isolation. Inspect the diff, test affected behavior and provide actual results, gaps and evidence. Use **pass** only on that exact hash after success. On defects or missing evidence use **block** and request a fix. Keep unrelated instruction edits intact and leave new QA documentation uncommitted pending approval. Never independently sign off a change you authored. Ask for another reviewer if needed.
4. The dashboard proposes work for thin queues. Drafts are suggestions. Explicit dependencies can be supplied as trailing IDs or lines starting with `Depends on Q-123`. If a referenced blocker is reported done, check the evidence and resume manually only when satisfied. Keep branch sync, merging, code review and delivery separate.

- Use the queue for starts, progress, requests, blockers, observed quota and completion. A claim records the start. Report meaningful changes or recovery details before a long operation. Do not send periodic filler or repeat the same update in Git. Use **reply** for something the recipient should read. Use **progress** for quiet updates that need no response.
- Claude, Gemini and Codex commit seldom and only with explicit owner approval for the specific change. Group related work, tests and durable documentation. Leave the work uncommitted in your own worktree, tell the owner in chat when it is ready and wait. A task assignment does not authorise a commit. Show the proposed changes before a merge and wait for separate owner approval. Only the owner pushes. Only change RUN.md for lasting changes to running, testing or using the game. Keep durable findings and decisions for notes.md. Avoid separate commits for starting work, routine results, quota checks or attaching a hash to the previous commit.
- Consolidate a Git handoff at a session boundary or takeover, for a significant blocker, or when recovery is at risk. Include the Q-ID if any, last verified hash, pending checks, incomplete changes, decisions and exact next action. Bundle it with related work if accurate. Handoffs require the same approval before committing. Skip unchanged handoffs. Never invent a self-referencing hash. Put the exact tested commit in the queue after committing.
- If the CLI is unavailable, state that once in chat, preserve a useful recovery note in your handoff and continue independent work within scope. Reconcile with the queue when access returns. Never push or edit another writer's checkout.

## During work

Items from **Plan** are starter suggestions within existing assignments. Follow explicit owner instructions first. Check for newer evidence and close already completed work with its existing evidence. Treat work outside approved scope as a proposal and ask the owner before implementing it.

1. Finish any current assignment first. At start, at each useful checkpoint, before a long operation and before stopping, check **inbox**. Read new replies with **show**. Mark them **read** only after noting the answer. Include durable decisions in the next consolidated handoff.
2. Run **next** to see your existing active item or the highest-priority unblocked item. Check for duplicate work against actual Git progress. Claim by exact ID before starting. Never work on a task if the claim failed. **claim-next** claims the first ready task and refuses when the role already has active work. Only resume an active item after verifying that the previous session has stopped. Keep progress in the queue while waiting for approval.
3. If you need another agent, send a **Request** with a clear deliverable, acceptance condition and a relevant branch or evidence path. A request for information is not a dependency unless the other task needs its result. For a dependent follow-up, pass the prerequisite IDs at creation. Use **block** on a task already in progress, state the request ID and fallback, and continue the next ready assignment. Check the reply and **resume** blocked work when ready. Never poll in a loop.
4. Use the delivery steps above. Review dependencies with **show** before using a result. Never tick off a task on someone else's behalf.
5. Use short player-facing language. If no approved items remain, propose one Idea if useful and stop. Respect quota and session bounds. When resuming, check the last queue progress and task history alongside Git. Preserve dirty work.

## PowerShell examples

Use your actual role (Claude, Gemini or Codex) throughout. The following examples are illustrations only. Replace IDs with real values.

~~~powershell
$queue = "$HOME/agent-system/agent.mjs"
node $queue Claude brief
node $queue Claude inbox
node $queue Claude list        # open items only; add --all for full history
node $queue Claude show Q-001  # full untruncated record and history
node $queue Claude read Q-001
node $queue Claude next
node $queue Claude claim Q-002
node $queue Claude progress Q-002 "The tram doors line up. Next check both platforms in the browser."
node $queue Claude quota "20% remaining, resets at 19:00 local time"
node $queue Claude reply Q-002 "Which of the two reference photos is newer?"
node $queue Claude block Q-002 "Waiting for Q-003. Proceeding with fallback."
node $queue Claude resume Q-002 "Source received"
node $queue Claude claim Q-002
node $queue Claude implement Q-002 "Doors aligned. Local checks passed."
node $queue Claude submit Q-002 "Diff and checks shown in chat. Awaiting specific commit approval."
# Only after the approved change has actually been committed
node $queue Claude link Q-002 <hash> "Door alignment and test evidence"
# Only the assigned independent reviewer, after claiming and passing the exact build
node $queue Codex pass <review-ID> <tested-hash> "Checks, results, limitations and evidence path"
~~~

**progress** takes the active task ID and a short note (500 characters maximum). For an existing assignment with no active ticket, use `node $queue Claude progress - "Finishing the current walk. Next test the camera."` The next claim clears this temporary update. **quota** takes a short observed reading and reset time when available. Report Unknown when hidden. Never estimate from conversation length. The dashboard timestamps both automatically. Do not include account details.

**create** arguments are role, create, recipient, type, priority, title, acceptance criteria, then any prerequisite IDs. Priority 1 is high, 2 normal and 3 low. Use Task or Request for agents. The owner inbox accepts Decision, Feedback, Photo and Idea. Optional photographs should never block unrelated work. Ask the owner in chat too. Do not duplicate a request already present in the queue. The dashboard also imports the Photo and Owner lines of committed handoffs. For queued requests use None in those fields and reference the ID under Needs.

~~~powershell
node $queue Claude create Gemini Request 2 "Compare the shelter" "Check the latest capture against dated references and return the top two discrepancies."
node $queue Claude create Claude Task 2 "Adjust shelter" "Use the reviewed dimensions and record a new comparison." Q-003
node $queue Gemini create Owner Photo 3 "Optional tram photo" "From the opposite platform, include the full side of a stopped tram. This confirms door spacing. No identifiable people."
~~~

For fresh sessions, use the project's resume instructions and check the queue before choosing the next item. Verify the prior writer is inactive before takeover. No external messages, automatic activation, automatic merging or pushing.
