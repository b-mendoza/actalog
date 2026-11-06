const webServer = "webServer";
export const identifier = { webServer: "identifier" };
export const literal = { webServer: "literal" };
export const computedLiteral = { ["webServer"]: "computed literal" };
export const computedIdentifier = { [webServer]: "computed identifier" };
const { webServer: configured } = identifier;
export { configured };
