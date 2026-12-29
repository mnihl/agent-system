# Configuration and CLI

[Agent System](../README.md) · v0.5

## Start and stop the dashboard

Run `node server.mjs` from the repository root. Open the [workspace](http://127.0.0.1:5391/). A fresh installation starts empty. Leave the console running and press Ctrl+C to stop the dashboard. Queue commands work independently.

## Connect a project

Use an existing folder. Replace the sample path and ID with yours. Run one of these commands, depending on whether the project already has a profile.

~~~powershell
# New profile
node register.mjs "C:/Projects/example" --init example
# Existing .agent-system/project.json
node register.mjs "C:/Projects/another"
~~~

1. Review the project's `.agent-system/project.json`. Set the integration branch, description, roles, scopes, optional guide, instructions and suggested tasks. The [starter profile](../templates/project.json) gives one lead write access and one reviewer read-only access. Use lowercase IDs starting with a letter. Keep project IDs and role identities stable after creating tasks.
2. Run `node work.mjs projects` and restart the dashboard after configuration changes. Git inspection needs an existing repository and branch. No worktrees, Git repositories, sessions or assignments are created automatically.
3. Choose **Agent setup**, select the project and copy a prompt into a session. Before switching providers, stop the outgoing writer, check the handoff and preserve the role ID and worktree. One writer per folder.
4. Assign a task, specify dependencies and check the inbox for questions or review requests. Read the [agent instructions](../AGENTS.md) for claims, delivery and approval. Review the diff and checks in chat. Each commit needs explicit owner approval. Each merge or sync needs separate approval. Only the owner pushes or deploys.

## Queue commands

From the repository root, substitute your project and role IDs in these examples.

~~~powershell
node work.mjs projects
node work.mjs example lead brief
node work.mjs example lead inbox
node work.mjs example lead next
node work.mjs example review prompt
~~~

Always include the project ID and role ID. Each queue has its own Q-number sequence. Dependencies stay in one project. Unknown IDs fail closed.

## Local settings and data

- The project owns its profile. Keep secrets and personal paths out of shared profiles. The coordination tool ignores its own local `.agent-system/` folder.
- Only this installation's ignored `data/registry.json` maps project IDs to absolute folders, worktrees and optional local provider overrides. Use a local override when switching providers. The queue identity stays the role ID unless a profile explicitly preserves a historical `actor`.
- Each project has a local `data/projects/<id>/queue.sqlite`. A pre-existing database can keep its original filename under `data/` using the local `filename` field. Never point two installations at the same live queue. Back up profiles, registry, baselines and databases. Use SQLite online backup while running, or stop the dashboard and all writers before copying the whole data folder. A Git clone contains no live queues.
- The owner dashboard combines local data. Run one server on loopback only. Roles are workflow rules. Anyone with local filesystem access to the data can read it. Never forward the service. Only register trusted profiles.

An example local registry entry with overrides follows. Add these fields to the existing entry after registering.

~~~json
[
  {
    "id": "example",
    "folder": "C:/Projects/example",
    "agents": { "review": "Local reviewer" },
    "worktrees": { "review": "C:/Projects/example-review" }
  }
]
~~~

## Worktrees and independent checks

When registering an existing multi-writer profile, append `--worktree lead "C:/Projects/example-lead"` for each writer outside the project root. For a registered project, add local `worktrees` mappings before enabling additional writers. Give each role a relative Markdown `handoff` path and a branch. Add a `watch` section to the project profile to inspect Git worktrees and create review tickets for observed changes. For example, with the starter roles and handoffs configured, use the following settings.

~~~json
{
  "watch": {
    "reviewer": "review",
    "sources": ["lead"],
    "implementers": ["lead"],
    "paths": ["src", "package.json"],
    "label": "Verify changes",
    "ignored": ["README.md"]
  }
}
~~~

The observer checks the latest revision touching watched paths on each source branch and linked implementation commits. A first-run baseline keeps past review candidates and handoff requests as suggestions for manual import. Later changes can generate independent checks and committed Photo or Owner requests. Draft handoffs stay unfiled. Passing a review records evidence for that exact hash. Integration, verification and deployment are separate. A claim shows the last reported work and does not prove a session is still running.

## Single-project compatibility

At most one local registration can set `legacy` to true for existing single-project sessions. Keep that project's original actor names and database binding. The original `agent.mjs <actor> <action>` commands then address only that project. Its [dedicated dashboard](http://127.0.0.1:5390/) shares the queue with the hub. If another service already holds that port, the hub leaves it running and skips duplicate observation. Optional registry fields `baseline` and `visitKey` preserve an existing observer baseline and browser visit marker.

## Maintenance

Run `node --test` for isolated tests. For manual dashboard testing use a separate checkout with disposable data and set both HUB_PORT and COORDINATION_PORT. Port changes alone do not isolate data. The queue engine is in `core/queue.mjs`, profile loading in `core/registry.mjs`, and Git inspection and reporting in `core/workspace.mjs`, `status.mjs` and `planning.mjs`.
