# Code conventions

These come from the code as it was written by hand in 2021 (up to `ae2830e`). They keep it easy for a person to read.

**Guiding rule:** you should understand a function in one read, without scrolling. If following a rule makes the code harder to read, the guiding rule wins.

## Structure

1. **Layers call downwards:** entry points → controllers, middleware and jobs → services → clients. Only clients know an external API's URLs and parameter names.
2. **Use factory functions, not classes.** `createX()` keeps its state and helpers in its closure and ends by returning its public functions. The only exception is a small `Error` subclass that callers recognise with `instanceof`, such as `SearchPausedError`.
3. **Export three things from a factory module:** its type, a ready-made instance and the factory as default.
4. **Write the contract first.** An explicit type lists what the factory returns. Data shapes use `type`; clients and infrastructure use an `I…` interface.
5. **Pass dependencies to the factory**, with the real ones as defaults, so that tests can pass fakes.
6. **Investigate a file of more than 100 lines.** It may have grown to cover two subjects that read better apart: `slot.ts` finds the free slots at one practice, `appointment.ts` combines all practices. If types take up most of the space, give the module its own folder and move them to a file next to it: `slot/index.ts` and `slot/types.ts`. Neither is required: up to 200 lines is fine when the file covers one subject. Test files can be longer.

```ts
export type UserService = {
  addUser(user: User): Promise<void>;
};

function createUserService({
  redisClient = defaultRedisClient,
}: UserServiceDeps = {}): UserService {
  async function addUser(user: User): Promise<void> {
    const key = `termin-finder:user:${user.id}`;
    await redisClient.setKey<User>(key, user);
  }

  return { addUser };
}

export const userService = createUserService();
export default createUserService;
```

## Functions

7. **Aim for 10 lines or fewer, with one job each.** Count the body, without comments and blank lines. The factory itself doesn't count, only the functions inside it. Split a function by naming a step, not by cutting it at line 10.
8. **Use `function` declarations for named functions** and arrows for callbacks. Declare parameter and return types.
9. **Return early.** No `else`, `switch` or nested ternaries. A guard fits on one line: `if (!url) return;`.
10. **Pass an object when there are many parameters**, and destructure it.

## Data flow

11. **Avoid `let`; prefer `const`.** Needing `let` often means a function is missing. Use it in the exceptional case where it makes the code easier to read.
12. **Avoid changing arrays and objects in place**, for example with `push` or `sort`. Prefer building new ones with `map`, `filter`, `reduce`, `toSorted`, spread and destructuring. As with `let`, a local `push` is fine when it reads better, and so is state that a factory keeps in its closure.
13. **Use `map`, `filter`, `some` and `find`** instead of loops and counters. When async work must run one at a time, use `Array.fromAsync` to collect results, or `for…of` with `await` when there are none.
14. **Use `async`/`await`**, not `.then()`, and `Promise.all` for independent work. Always await or return a promise.
15. **Name intermediate values** instead of nesting calls.

```ts
// Avoid
return pickSlots(await searchFrom(practice, new Date(nextSlot)));

// Prefer
const searchResults = await searchFrom(practice, new Date(nextSlot));
return pickSlots(searchResults);
```

## Naming and comments

16. **Use plain verbs** (`getUsers`, `addUser`, `sendAppointments`), `is…` or `has…` for yes/no, and full words. The noun says what comes back: `searchSlots` returns slots, so a function that returns slots isn't called `searchPractices`.
17. **Keep `get`, `add`, `update` and `del` for data sources**, such as Redis or an API. Use `to…` for a function that only converts its input: `getWatches()` reads from Redis, `toAppointments(slotSearches)` maps. Reading a value an object already holds, such as `getChatId(ctx)`, can stay `get`.
18. **Name variables after their type**, with a word in front that says which ones: a `SlotSearch[]` is `slotSearches`, and the ones that failed are `failedSlotSearches`, not `failed`.
19. **Let names explain what the code does.** Comment only on a _why_ that the code can't show, such as a limit set by Doctolib.

## Kotlin

The health profile service follows the rules above that don't depend on the language: the guiding rule, layers that call downwards (rule 1), short functions with one job (7), early returns (9), named values (15), and naming and comments (16–19). Its tests start the app against a real Postgres in Testcontainers.

Where Kotlin and Spring do things differently:

- **Classes with constructor injection** replace factory functions (rules 2–5). Spring passes the dependencies, and tests replace a bean such as the `Clock`.
- **`val` and immutable data classes** replace rules 11 and 12. Change a data class with `copy`.
- **`when` is fine**, unlike `switch` in rule 9: it's an expression, and the compiler checks that every case of a `sealed` type or enum is covered.
- **Layers follow Spring:** `domain/api` (controllers, DTOs, exceptions), `domain/service`, `domain/repository`, `domain/model`, and `domain/converter` for `toDTO()` and `toEntity()`.
- **kotlinter** formats and lints, so style isn't checked in review.

## Checks

Biome rejects nested ternaries. The other rules are checked in review: Biome's function length rule would count a whole factory as one function.
