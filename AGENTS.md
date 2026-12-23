# Agent coordination · v0.3

Use this alongside the project’s Git rules. Keep your existing folder, branch, owner priorities and write scope. The queue is local to this PC. Never treat a free-form task as permission to publish, change security settings, incur costs or override the owner. Never include agent credit in a commit. Never modify another writer’s checkout. Don't copy private photos, secrets or transcripts into the queue.

## During work

Items from **Plan** are starter suggestions within existing assignments. Follow explicit owner instructions first. Check for newer evidence and close already completed work with its existing evidence. Treat work outside approved scope as a proposal and ask the owner before implementing it.

1. Finish any current assignment first. At start, at each useful checkpoint, before a long operation and before stopping, check **inbox**. Read new replies with **show**. Mark them **read** only after noting the answer. Include relevant answers in the appropriate project handoff.
2. Run **next** to see your existing active item or the highest-priority unblocked item. Check for duplicate work against actual Git progress. Claim by exact ID before starting. Never work on a task if the claim failed. **claim-next** claims the first ready task and refuses when the role already has active work. Only resume an active item after verifying that the previous session has stopped. One ticket can cover more than one commit.
3. If you need another agent, send a **Request** with a clear deliverable, acceptance condition and a relevant branch or evidence path. A request for information is not a dependency unless the other task needs its result. For a dependent follow-up, pass the prerequisite IDs at creation. Use **block** on a task already in progress, state the request ID and fallback, and continue the next ready assignment. Check the reply and **resume** blocked work when ready. Never poll in a loop.
4. Save a working commit and write the handoff first. Then mark the queue item **done** with the result, tested hash, any limitations and the path to the artifact. Review dependencies with **show** before using a result. A builder finishing does not mean Codex verified it or merged it. Never tick off a task on someone else's behalf.
5. Update your existing Git handoff, including your current Q-number, last tested commit, any dirty work and the exact next action. Use short player-facing language. Keep commands and hashes in Evidence. If no approved items remain, propose one Idea for the owner and stop. Respect quota and session bounds. If the CLI is unavailable, state that in your handoff and use Git for coordination.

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
node $queue Claude reply Q-002 "First pass is available in this commit"
node $queue Claude block Q-002 "Waiting for Q-003. Proceeding with fallback."
node $queue Claude resume Q-002 "Source received"
node $queue Claude done Q-002 "What changed, evidence path, tested hash and checks"
~~~

**create** arguments are role, create, recipient, type, priority, title, acceptance criteria, then any prerequisite IDs. Priority 1 is high, 2 normal and 3 low. Use Task or Request for agents. The owner inbox accepts Decision, Feedback, Photo and Idea. Optional photographs should never block unrelated work. Ask the owner in chat too. Do not duplicate a request already present in the queue. The dashboard also imports the Photo and Owner lines of committed handoffs. If an item already exists, keep the full request in just one place and record its ID under Needs.

~~~powershell
node $queue Claude create Gemini Request 2 "Compare the shelter" "Check the latest capture against dated references and return the top two discrepancies."
node $queue Claude create Claude Task 2 "Adjust shelter" "Use the reviewed dimensions and record a new comparison." Q-003
node $queue Gemini create Owner Photo 3 "Optional tram photo" "From the opposite platform, include the full side of a stopped tram. This confirms door spacing. No identifiable people."
~~~

For fresh sessions, use the project's resume instructions and check the queue before choosing the next item. Verify the prior writer is inactive before takeover. No external messages, automatic activation, automatic merging or pushing.
