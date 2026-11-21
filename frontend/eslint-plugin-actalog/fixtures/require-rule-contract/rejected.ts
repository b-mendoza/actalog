export function run(context: { report(options: { message: string }): void }) {
  // eslint-disable-next-line actalog/require-rule-contract -- policy
  context.report({ message: "inline" });
  // eslint-disable-next-line actalog/require-rule-contract -- policy
  context["report"]({ message: "inline string key" });
  // eslint-disable-next-line actalog/require-rule-contract -- policy
  context.report({ ["message"]: "inline computed literal" });
}
const wrapper = { defineRule: () => ({}) };
// eslint-disable-next-line actalog/require-rule-contract -- defaultContract
export default wrapper.defineRule();
