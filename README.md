# Agent System v0.4

Local queue and owner dashboard for the three stlm worktrees. Uses Node 24, Git and built-in SQLite. No package install, API keys or subscription access needed.

## Start

From this directory run `node server.mjs`, then open http://127.0.0.1:5390/. Keep the console running. Ctrl+C stops the web server. The CLI works even while the server is stopped. Run `node --test` for the queue and workflow tests.

## What changed in v0.4

The dashboard follows local stlm `main` for integration and QA. It does not read Cloudflare deployment status. Until the owner confirms the switch to `release`, treat any stlm main push as a production deployment. After the switch the owner advances `release` to an independently tested commit. See `$HOME/stlm/RUN.md` for setup and publishing. No change to the agent-system remote or working branches is needed.

- **Since your last visit** compares task events and the main game revision with your previous successful dashboard load in this browser. The first visit establishes a baseline. Reloading starts another visit. Use History for older events.
- **Independent QA** creates a single local Codex ticket per observed game commit on main or build/walk. It checks the latest revision touching game paths, including worker and configuration files, and linked implementation commits. Intermediate commits made while offline may be covered by the latest review. Existing reviews are preserved. A pass records a human or agent report for that exact hash. The dashboard never starts the game.
- **Delivery** distinguishes implemented work, submissions awaiting your decision, linked commits, main ancestry and independent checks. Inspect the evidence on a ticket, including closed items. The system never infers your permission. Review the proposed diff in chat and approve each commit explicitly. Approve merges separately. Only you push.
- **Your inbox** separates decisions, submissions, feedback and photos. Earlier handoff imports may be flagged when a newer handoff replaces the text or a clean checkout contradicts an old approval request. Review these guesses. Archive individual imports without answering, then restore them from Archived if needed. No bulk dismissal. Legacy done items keep their original meaning.
- **Backlog** ranks eligible work and flags dependencies and outdated handoff claims. A thin queue shows editable project-specific suggestions up to two ready or proposed assignments per role. Opening a draft does not assign it. Check current evidence and scope before submitting. Only automatic QA generates new work without a person selecting a draft.

The default main checkout is the sibling stlm folder. Git locates build/walk and research/route. The existing http://127.0.0.1:5376/ dashboard still serves local previews and screenshot comparisons. Start that separately with `node tools/dashboard/server.mjs` from stlm if offline.

## Use

For upgrades, restart the dashboard once and refresh the browser. The existing database and task IDs are preserved. Copy the updated **Agent setup** prompt once per session, including previously connected sessions. An idle chat does not reload instructions automatically. The prompt reads the current game rules from main without a branch sync.

Agent cards show queue activity and the time of the latest reported quota when available. **Report & commits** retains the Git recovery summary. Routine task progress appears in the queue, task history and History without sending inbox alerts. Replies and decisions remain visible until read. To check work outside a ticket, agents can post a temporary update that clears on their next claim. [Agent instructions](AGENTS.md) cover reporting, recovery and commit boundaries.

Select **Agent setup** to copy the three short introductions. Give each existing session its prompt once and repeat for fresh sessions. Agents must have local read access to this folder and write access to data/. Approval or a wider workspace may be required by the client. The setup prompts are manual and don't start anything.

The initial entries from **Plan** are suggested follow-ups to existing work. They carry no new feature approval. Current owner instructions and the project board take precedence. Review them under **Work queue**. You can change priority, reply, or cancel with a reason. For a chain of tasks cancel the last dependent first. The shared queue handles assignments and replies. The game’s TASKS.md remains the record of reviewed integration.

Assign work once in the dashboard. Select any prerequisites before submitting. Read the queue to see the next eligible assignment, then open a row for its conversation, priority and blockers. Owner responses appear in the sender's CLI inbox. Completing a request lets dependent items become ready. A manually blocked task needs an explicit resume. Reply to an existing thread to clarify something. Answer and close an owner item to record your decision. Owner inbox items remain until answered or cancelled. Unread agent replies can be marked read. History shows the latest 100 events. Each item retains its entire thread.

The dashboard checks local git reports every 20 seconds and the queue every 10 seconds. Reports are checkpoint statements, never a live agent heartbeat or an authoritative quota counter. The queue imports committed owner requests once per exact text. A changed request may need manual reconciliation. Draft reports are visible but do not file requests. Replies persist even after the original text changes. A Git commit never completes an item automatically.

Data lives in data/stlm.sqlite and its companion files, excluded from Git. Stop the service and CLI writers before copying the whole data folder for backup. No changes are made to game files. Treat this as a trusted single-user local tool. Roles are workflow labels, not authenticated user accounts. Only run one server and one worker per role. Do not forward or expose the service.
