# Agent System

Coordinate AI coding agents across Git projects from one local dashboard. See who’s working on what, what’s blocked, and which changes need your approval.

You start each agent in its own session. Agents use the command line to claim tasks, report progress, and ask for help in their project’s shared queue.

## Quick start

Requires **Node.js 24** and **Git**. No package installation or API keys needed.

From this repository, register an existing project and start the dashboard. Replace the path and project ID with yours.

```sh
node register.mjs "../my-app" --init my-app
node server.mjs
```

If the project already has `.agent-system/project.json`, omit `--init my-app`.

1. Open the [dashboard](http://127.0.0.1:5391/) and choose **Assign work**.
2. Open **Agent setup** and paste each role’s prompt into its agent session.
3. Check your inbox for questions and review requests.

Approve each commit, merge, or sync separately in chat. Only you push or deploy.

[Configuration and CLI](docs/configuration.md) · [Agent instructions](AGENTS.md)
