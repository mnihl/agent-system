# Agent coordination · v0.3.1

Use this alongside the project’s Git rules. Keep your existing folder, branch, owner priorities and write scope. The queue is local to this PC. Never treat a free-form task as permission to publish, change security settings, incur costs or override the owner. Never include agent names or credit in commit messages, authors or trailers. Preserve the configured human identity and commit checks. Never modify another writer’s checkout. Don't copy private photos, secrets or transcripts into the queue.

## What goes where

Read `git show main:AGENTS.md` from your game worktree. The v0.3.1 reporting rules replace older instructions to commit status at every milestone. Keep all existing branch, verification, ownership and safety rules.

- Use the queue for starts, progress, requests, blockers, observed quota and completion. A claim records the start. Report meaningful changes or recovery details before a long operation. Do not send periodic filler or repeat the same update in Git. Use **reply** for something the recipient should read. Use **progress** for quiet updates that need no response.
- Claude, Gemini and Codex commit seldom and only with explicit owner approval for the specific change. Group related work, tests and durable documentation. Leave the work uncommitted in your own worktree, tell the owner in chat when it is ready and wait. A task assignment does not authorise a commit. Show the proposed changes before a merge and wait for separate owner approval. Only the owner pushes. Only change RUN.md for lasting changes to running, testing or using the game. Keep durable findings and decisions for notes.md. Avoid separate commits for starting work, routine results, quota checks or attaching a hash to the previous commit.
- Consolidate a Git handoff at a session boundary or takeover, for a significant blocker, or when recovery is at risk. Include the Q-ID if any, last verified hash, pending checks, incomplete changes, decisions and exact next action. Bundle it with related work if accurate. Handoffs require the same approval before committing. Skip unchanged handoffs. Never invent a self-referencing hash. Put the exact tested commit in the queue after committing.
- If the CLI is unavailable, state that once in chat, preserve a useful recovery note in your handoff and continue independent work within scope. Reconcile with the queue when access returns. Never push or edit another writer's checkout.

## During work

Items from **Plan** are starter suggestions within existing assignments. Follow explicit owner instructions first. Check for newer evidence and close already completed work with its existing evidence. Treat work outside approved scope as a proposal and ask the owner before implementing it.

1. Finish any current assignment first. At start, at each useful checkpoint, before a long operation and before stopping, check **inbox**. Read new replies with **show**. Mark them **read** only after noting the answer. Include durable decisions in the next consolidated handoff.
2. Run **next** to see your existing active item or the highest-priority unblocked item. Check for duplicate work against actual Git progress. Claim by exact ID before starting. Never work on a task if the claim failed. **claim-next** claims the first ready task and refuses when the role already has active work. Only resume an active item after verifying that the previous session has stopped. Keep progress in the queue while waiting for approval.
3. If you need another agent, send a **Request** with a clear deliverable, acceptance condition and a relevant branch or evidence path. A request for information is not a dependency unless the other task needs its result. For a dependent follow-up, pass the prerequisite IDs at creation. Use **block** on a task already in progress, state the request ID and fallback, and continue the next ready assignment. Check the reply and **resume** blocked work when ready. Never poll in a loop.
4. Save the deliverable if changed. Mark **done** with the result, actual checks, tested hash where relevant, limitations and evidence path. Existing evidence can close a duplicate without another commit. Review dependencies with **show** before using a result. Codex verifies integration separately. Never tick off a task on someone else's behalf.
5. Use short player-facing language. If no approved items remain, propose one Idea if useful and stop. Respect quota and session bounds. When resuming, check the last queue progress and task history alongside Git. Preserve dirty work.

## PowerShell examples

Use your actual role (Claude, Gemini or Codex) throughout. The following examples are illustrations only. Replace IDs with real values.

~~~powershell
$queue = "$HOME/agent-system/agent.mjs"
node $queue Claude inbox
node $queue Claude list
node $queue Claude show Q-001
node $queue Claude read Q-001
node $queue Claude next
node $queue Claude claim Q-002
node $queue Claude progress Q-002 "The tram doors line up. Next check both platforms in the browser."
node $queue Claude quota "20% remaining, resets at 19:00 local time"
node $queue Claude reply Q-002 "Which of the two reference photos is newer?"
node $queue Claude block Q-002 "Waiting for Q-003. Proceeding with fallback."
node $queue Claude resume Q-002 "Source received"
node $queue Claude claim Q-002
node $queue Claude done Q-002 "What changed, evidence path, tested hash and checks"
~~~

**progress** takes the active task ID and a short note (500 characters maximum). For an existing assignment with no active ticket, use `node $queue Claude progress - "Finishing the current walk. Next test the camera."` The next claim clears this temporary update. **quota** takes a short observed reading and reset time when available. Report Unknown when hidden. Never estimate from conversation length. The dashboard timestamps both automatically. Do not include account details.

**create** arguments are role, create, recipient, type, priority, title, acceptance criteria, then any prerequisite IDs. Priority 1 is high, 2 normal and 3 low. Use Task or Request for agents. The owner inbox accepts Decision, Feedback, Photo and Idea. Optional photographs should never block unrelated work. Ask the owner in chat too. Do not duplicate a request already present in the queue. The dashboard also imports the Photo and Owner lines of committed handoffs. For queued requests use None in those fields and reference the ID under Needs.

~~~powershell
node $queue Claude create Gemini Request 2 "Compare the shelter" "Check the latest capture against dated references and return the top two discrepancies."
node $queue Claude create Claude Task 2 "Adjust shelter" "Use the reviewed dimensions and record a new comparison." Q-003
node $queue Gemini create Owner Photo 3 "Optional tram photo" "From the opposite platform, include the full side of a stopped tram. This confirms door spacing. No identifiable people."
~~~

For fresh sessions, use the project's resume instructions and check the queue before choosing the next item. Verify the prior writer is inactive before takeover. No external messages, automatic activation, automatic merging or pushing.
