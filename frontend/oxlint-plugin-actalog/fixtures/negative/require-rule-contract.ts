export function run(context: { report(options: { message: string }): void }) {
  context.report({ message: "inline" });
  context["report"]({ message: "inline string key" });
  context.report({ ["message"]: "inline computed literal" });
}
const wrapper = { defineRule: () => ({}) };
export default wrapper.defineRule();
