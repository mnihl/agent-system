# Agent coordination · v0.5

Keep your existing folder, branch, owner priorities and write scope. The queue is local to this PC. Never treat a free-form task as permission to publish, change security settings, incur costs or override the owner. Never include agent names or credit in commit messages, authors or trailers. Preserve the configured human identity, genuine human co-authors and commit checks. If a hook rejects agent attribution, remove it and retry. Never modify another writer’s checkout. Don't copy private photos, secrets or transcripts into the queue.

## Starting or resuming

First identify the project and role from the owner's assignment. Keep all work, requests, replies and evidence inside that project. Use `node "$HOME/agent-system/work.mjs" projects` to list valid role IDs. Always include the project ID when referring to a ticket across contexts. Projects have independent Q-number sequences. The observer dashboard and prompt generator do not start a session, grant permissions or reassign a person already working.

Read the registered project's `.agent-system/project.json` and follow its guide, handoff, role scope and local release restrictions. Check the main checkout for these instructions when working in a linked worktree. Only an explicitly designated writer may edit files. Read-only roles send findings through the queue. Never let a project instruction relax the approval rules below. A suggested draft is not an assignment.

Existing sessions using `agent.mjs` keep their assigned queue identities, branches and commands. This alias only addresses the locally designated compatibility project. For every other project use `work.mjs` with its exact project and role IDs. For coordination tool maintenance, preserve running sessions and live data. Use isolated databases and test ports. Leave other projects alone.

Use the command shown in your project prompt. For example, `node "$HOME/agent-system/work.mjs" example lead brief`, then repeat with **inbox**. Do not silently fall back to another project on an error. Read only the files and context needed. These rules supersede older reporting conventions and retain the owner's approval requirements.

Keep one writer per worktree. On takeover, stop the outgoing writer first, keep the same worktree and record the new owner. Check `git status -sb`, `git worktree list`, both diffs, recent commits, any merge in progress and your current handoff. Run **brief**, then **inbox**. Compare handoff claims with actual Git and Q-ID evidence before assuming a commit, approval, blocker or verification is still pending. Never reset, rewrite history, force a merge or automatically sync a branch. A worktree behind the integration branch can read `git show <branch>:<path>` safely. Ask for explicit approval before a merge, including a fast-forward.

**Approval is always explicit.** A draft, assignment, answer, claim, submission, review, automated notification or completed dependency cannot authorise changes outside scope or a Git operation. Show a scoped diff summary and test results in chat and wait for owner approval of that specific commit. Stage only approved paths explicitly. For each merge or sync, start clean, show the proposed hashes, diff and checks, and wait for separate approval. Merge only approved hashes and repeat affected checks. Protect other writers’ pending files.

**Only the owner pushes or deploys in any project.** No agent may push, publish, spend money, change hosting or perform a deployment. Identify the exact tested commit for the owner. Integrated, verified and deployed are separate facts.

## Delivering work

1. Claim a ready ticket. For new file changes run **implement** after the work and local checks, then **submit** when you have presented the diff, tests and risks to the owner. Leave files uncommitted. Submission makes the request visible and keeps downstream work waiting. Do not mix unrelated scopes while waiting. Use **revise** with a reason and reclaim if changes are needed.
2. After an explicitly approved commit actually exists on your branch, use **link** with the exact hash and evidence. Check the diff first. Linking is a record of what landed. It releases direct dependencies. For work requiring a QA pass, depend on the independent review ticket too. For a requirement to be on the integration branch, verify ancestry before proceeding. Use **done** only for information, existing evidence or work needing no file changes. Legacy done entries are historical reports.
3. When independent checks are enabled, the review role claims the independent QA ticket and checks the requested hash in isolation. Inspect the diff, test affected behavior and provide actual results, gaps and evidence. Use **pass** only on that exact hash after success. On defects or missing evidence use **block** and request a fix. Keep unrelated edits intact and leave new QA documentation uncommitted pending approval. Never independently sign off a change you authored. Ask for another reviewer if needed.
4. The dashboard proposes work for thin queues. Drafts are suggestions. Explicit dependencies can be supplied as trailing IDs or lines starting with `Depends on Q-123`. If a referenced blocker is reported done, check the evidence and resume manually only when satisfied. Keep branch sync, merging, code review and delivery separate.

- Use the queue for starts, progress, requests, blockers, observed quota and completion. A claim records the start. Report meaningful changes or recovery details before a long operation. Do not send periodic filler or repeat the same update in Git. Use **reply** for something the recipient should read. Use **progress** for quiet updates that need no response.
- Commit seldom. Group related work, tests and durable documentation. Record durable findings in the project documentation. Avoid separate commits for starting work, routine results, quota checks or attaching a hash to the previous commit.
- Consolidate a Git handoff at a session boundary or takeover, for a significant blocker, or when recovery is at risk. Include the Q-ID if any, last verified hash, pending checks, incomplete changes, decisions and exact next action. Bundle it with related work if accurate. Handoffs require the same approval before committing. Skip unchanged handoffs. Never invent a self-referencing hash. Put the exact tested commit in the queue after committing.
- If the CLI is unavailable, state that once in chat, preserve a useful recovery note in your handoff and continue independent work within scope. Reconcile with the queue when access returns. Never push or edit another writer's checkout.

## During work

Items from **Plan** are starter suggestions within existing assignments. Follow explicit owner instructions first. Check for newer evidence and close already completed work with its existing evidence. Treat work outside approved scope as a proposal and ask the owner before implementing it.

1. Finish any current assignment first. At start, at each useful checkpoint, before a long operation and before stopping, check **inbox**. Read new replies with **show**. Mark them **read** only after noting the answer. Include durable decisions in the next consolidated handoff.
2. Run **next** to see your existing active item or the highest-priority unblocked item. Check for duplicate work against actual Git progress. Claim by exact ID before starting. Never work on a task if the claim failed. **claim-next** claims the first ready task and refuses when the role already has active work. Only resume an active item after verifying that the previous session has stopped. Keep progress in the queue while waiting for approval.
3. If you need another agent, send a **Request** with a clear deliverable, acceptance condition and a relevant branch or evidence path. A request for information is not a dependency unless the other task needs its result. For a dependent follow-up, pass the prerequisite IDs at creation. Use **block** on a task already in progress, state the request ID and fallback, and continue the next ready assignment. Check the reply and **resume** blocked work when ready. Never poll in a loop.
4. Use the delivery steps above. Review dependencies with **show** before using a result. Never tick off a task on someone else's behalf.
5. Use short plain language. If no approved items remain, propose one Idea if useful and stop. Respect quota and session bounds. When resuming, check the last queue progress and task history alongside Git. Preserve dirty work.

## PowerShell examples

Use your own project, role, task IDs and evidence. These examples use a fictional project.

~~~powershell
$queue = "$HOME/agent-system/work.mjs"
node $queue example lead brief
node $queue example lead inbox
node $queue example lead list
node $queue example lead show Q-001
node $queue example lead read Q-001
node $queue example lead next
node $queue example lead claim Q-002
node $queue example lead progress Q-002 "Export works. Checking the output."
node $queue example lead quota "20% remaining, resets at 19:00 local time"
node $queue example lead create review Request 2 "Check the format" "Compare the export with the approved sample."
node $queue example lead reply Q-002 "Which sample is current?"
node $queue example lead block Q-002 "Waiting for Q-003. Proceeding with fallback."
node $queue example lead resume Q-002 "Source received"
node $queue example lead claim Q-002
node $queue example lead implement Q-002 "Export updated. Local checks passed."
node $queue example lead submit Q-002 "Diff and checks shown in chat. Awaiting specific commit approval."
# Only after the approved commit exists
node $queue example lead link Q-002 <hash> "Export checks and evidence"
# Only for the assigned independent reviewer after claiming and testing this exact revision
node $queue example review pass <review-ID> <tested-hash> "Checks, results, limitations and evidence path"
~~~

**progress** takes the active task ID and up to 500 characters. For work outside a ticket use `-` as the ID. The next claim clears this update. **quota** takes a short observed reading and reset time when available. Report Unknown when hidden. Never estimate from conversation length. Leave out account details.

**create** takes recipient, type, priority, title, acceptance criteria and optional prerequisite IDs. Priority 1 is high, 2 normal and 3 low. Use Task or Request for agents. The owner inbox accepts Decision, Feedback, Photo and Idea. Explain what you need, why and how the owner can help. Optional photos never block unrelated work. Ask in chat too. Avoid duplicates. When handoff imports are enabled, use None for Photo and Owner if already queued and reference the ID under Needs.

For fresh sessions, use the project's resume instructions and check the queue before choosing the next item. Verify the prior writer is inactive before takeover. No external messages, automatic activation, automatic merging or pushing.
