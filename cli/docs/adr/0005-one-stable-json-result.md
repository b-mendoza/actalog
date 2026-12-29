# Return one stable JSON result

Status: Current

Return one stable JSON result on writable stdout for `snapshot`, `rollback`, `pg snapshot`, `pg rollback` and usage. Include error codes and structured next actions.

Reason: agents must not need to parse prose to choose the next action.
