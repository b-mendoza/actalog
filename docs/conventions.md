# Shared conventions

These conventions apply to every service and language. Each service conventions file adds the choices for that service.

## Explicit use cases

Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In tests, call the code under test explicitly in each test.

Do not add a helper that only removes duplication:

```ts
const saveActive = (id: string) => store.save({ id, active: true });

export const addMember = (id: string) => saveActive(id);
export const restoreMember = (id: string) => saveActive(id);
```

Call the operation directly in each use case:

```ts
export const addMember = (id: string) => store.save({ id, active: true });
export const restoreMember = (id: string) => store.save({ id, active: true });
```

## Test the source

Make a test read the behavior from its source. A generated copy or a cache can supply the same behavior. Then the test passes after the source loses it. Remove the other path from the test, or break the source and confirm that the test fails.

Do not read a generated copy. It can keep a setting that the source no longer has:

```ts
test("enables strict mode", async () => {
  const settings = await readFile("generated/settings.json", "utf8");
  expect(JSON.parse(settings)).toHaveProperty("strict", true);
});
```

Read the source that owns the setting:

```ts
test("enables strict mode", async () => {
  const settings = await readFile("settings.json", "utf8");
  expect(JSON.parse(settings)).toHaveProperty("strict", true);
});
```
