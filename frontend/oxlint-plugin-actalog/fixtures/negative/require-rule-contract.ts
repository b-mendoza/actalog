export function run(context: {
  report(options: { message: string } | { extra: { message: string } }): void;
}) {
  context.report({ message: "inline" });
  context["report"]({ message: "inline string key" });
  const message = "message";
  const report = "report";
  context[report]({ [message]: "inline computed identifier" });
  context.report({ ["message"]: "inline computed literal" });
  context.report({ extra: { message: "nested allowed" } });
}
export class Reporter {
  #report(options: { message: string }) {
    return options;
  }
  call(context: Reporter) {
    return context.#report({ message: "private name" });
  }
}
export default {};
