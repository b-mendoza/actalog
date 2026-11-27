# Return one stable JSON result

Treat agents as first-class callers. For each local recovery command, return one stable JSON result with error codes and structured next actions. Examples of these commands are `snapshot`, `rollback`, `pg snapshot`, and `pg rollback`. Write the result to stdout when stdout is writable. Apply this rule to local usage results also. Agents must not need to parse prose to choose the next action.
