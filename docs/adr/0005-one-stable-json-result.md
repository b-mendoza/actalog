# Return one stable JSON result

Treat agents as first-class callers. For `snapshot`, `rollback`, `pg snapshot`, `pg rollback`, and local usage results, return one stable JSON result with error codes and structured next actions on stdout when stdout is writable. Agents must not need to parse prose to choose the next action.
