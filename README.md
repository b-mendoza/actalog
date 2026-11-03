## Demo

Run `go -C cli tool task demo` from the repository root.
The demo builds the CLI and creates a temporary Git repository.
It saves staged and unstaged work, deletes files, and moves HEAD.
It then restores the saved state and checks the result.
A successful run ends with `PASS`. This is a local demo, not the full recovery contract.
