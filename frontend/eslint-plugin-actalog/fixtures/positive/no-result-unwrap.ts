import { okAsync } from "neverthrow";

"x".match(/y/);
const userObject = { match: () => "value" };
userObject.match();
declare const untyped: any;
untyped.unwrapOr("");

export const checkedValue = async () => {
  const result = await okAsync("value");
  if (result.isErr()) {
    throw result.error;
  }
  return result.value;
};
