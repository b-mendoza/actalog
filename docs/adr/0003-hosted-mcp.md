# Expose a hosted MCP server, not a proxy

Status: Planned

Offer remote access through the hosted Actalog MCP server. Do not put an MCP proxy in the MVP interception path.

Reason: the harness enforces hooks for covered events. An MCP path sees only calls the agent sends through it. Claude Code supports hooks.
