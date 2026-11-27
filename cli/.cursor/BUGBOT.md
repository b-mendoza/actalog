These rules apply to `cli/**`.

Report as a blocking bug.

- **Boundary contracts:** Require each boundary to declare and validate its
  input before domain logic runs. This includes external input. Require contract
  violations and unknown values to return an explicit error.
- **Failed checks:** Keep an exception only where an external API forces it.

Report as a non-blocking bug.

- **Partial call assertions:** Require partial assertions for values with fields
  that the code under test does not control.
