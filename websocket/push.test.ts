import { assertEquals } from "@std/assert";
import { createOk, isOk, unwrapOk } from "option-t/plain_result";
import type { Page } from "@cosense/types/rest";
import type { ChangeToPush, DeletePageChange } from "@cosense/types/websocket";
import type { RobustFetch } from "../rest/robustFetch.ts";
import type { ScrapboxSocket } from "./socket.ts";
import { patch } from "./patch.ts";
import { pin } from "./pin.ts";
import { push } from "./push.ts";

type CommitPayload = {
  parentId?: string;
  changes: (ChangeToPush | DeletePageChange)[];
};

type Ack =
  | { data: { commitId: string } }
  | { error: { name: string } };

const makePage = (overrides: Record<string, unknown> = {}): Page =>
  ({
    id: "page-1",
    title: "Example",
    pin: 0,
    persistent: false,
    lines: [{ id: "line-1", text: "Example" }],
    links: [],
    linksLc: [],
    projectLinks: [],
    projectLinksLc: [],
    icons: [],
    iconsLc: [],
    files: [],
    descriptions: [],
    infoboxDefinition: [],
    infoboxResult: [],
    infoboxDisableLinks: [],
    image: null,
    user: null,
    lastUpdateUser: null,
    users: [],
    ...overrides,
  }) as unknown as Page;

const makeFetch = (target: Page): RobustFetch => (input) => {
  const url = input instanceof Request ? input.url : input.toString();
  if (url.includes("/api/pages/v2/")) {
    return Promise.resolve(createOk(Response.json(target)));
  }
  if (url.includes("/api/projects/")) {
    return Promise.resolve(createOk(Response.json({ id: "project-1" })));
  }
  if (url.endsWith("/api/users/me")) {
    return Promise.resolve(createOk(Response.json({ id: "user-1" })));
  }
  throw new Error(`unexpected request: ${url}`);
};

const makeSocket = (acks: Ack[]) => {
  const commits: CommitPayload[] = [];
  const socket = {
    connected: true,
    on: () => {},
    off: () => {},
    emit: (
      _event: string,
      data: CommitPayload,
      callback: (res: Ack) => void,
    ) => {
      commits.push(structuredClone(data));
      callback(acks.shift() ?? { data: { commitId: "ack-commit" } });
    },
  } as unknown as ScrapboxSocket;
  return { socket, commits };
};

const persistentPage = () =>
  makePage({
    persistent: true,
    commitId: "commit-existing",
    charsCount: 7,
    linesCount: 1,
  });

Deno.test("push omits parentId for the initial commit of a non-persistent page", async () => {
  const { socket, commits } = makeSocket([{ data: { commitId: "ack-1" } }]);
  const result = await push(
    "push-initial-omit",
    "Example",
    () => [{ title: "Example" }],
    { fetch: makeFetch(makePage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-1");
  assertEquals(commits.length, 1);
  assertEquals(Object.hasOwn(commits[0], "parentId"), false);
  assertEquals(commits[0].changes, [{ title: "Example" }]);
});

Deno.test("push sends parentId for a persistent page", async () => {
  const { socket, commits } = makeSocket([{ data: { commitId: "ack-2" } }]);
  const result = await push(
    "push-parent-id",
    "Example",
    () => [{ pin: 1 }],
    { fetch: makeFetch(persistentPage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-2");
  assertEquals(commits[0].parentId, "commit-existing");
});

Deno.test("push returns an empty string when cancelled on a non-persistent page", async () => {
  const { socket, commits } = makeSocket([]);
  const result = await push(
    "push-cancel-missing",
    "Example",
    () => [],
    { fetch: makeFetch(makePage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "");
  assertEquals(commits.length, 0);
});

Deno.test("push returns commitId when cancelled on a persistent page", async () => {
  const { socket, commits } = makeSocket([]);
  const result = await push(
    "push-cancel-existing",
    "Example",
    () => [],
    { fetch: makeFetch(persistentPage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "commit-existing");
  assertEquals(commits.length, 0);
});

Deno.test("patch does not send a delete commit for a non-persistent page", async () => {
  const { socket, commits } = makeSocket([]);
  const result = await patch(
    "patch-delete-missing",
    "Example",
    () => [],
    { fetch: makeFetch(makePage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "");
  assertEquals(commits.length, 0);
});

Deno.test("patch sends a delete commit for a persistent page", async () => {
  const { socket, commits } = makeSocket([{
    data: { commitId: "ack-delete" },
  }]);
  const result = await patch(
    "patch-delete-existing",
    "Example",
    () => [],
    { fetch: makeFetch(persistentPage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-delete");
  assertEquals(commits[0].changes, [{ deleted: true }]);
  assertEquals(commits[0].parentId, "commit-existing");
});

Deno.test("patch includes the title when only pinning a non-persistent page", async () => {
  const { socket, commits } = makeSocket([{ data: { commitId: "ack-pin" } }]);
  const result = await patch(
    "patch-pin-missing",
    "Example",
    (lines) => ({ lines, pin: true }),
    { fetch: makeFetch(makePage()), socket },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-pin");
  assertEquals(commits.length, 1);
  const changes = commits[0].changes;
  assertEquals(
    changes.some((change) => "title" in change && change.title === "Example"),
    true,
  );
  assertEquals(changes.some((change) => "pin" in change), true);
});

Deno.test("patch picks a new candidate title on each DuplicateTitleError retry", async () => {
  const { socket, commits } = makeSocket([
    { error: { name: "DuplicateTitleError" } },
    { error: { name: "DuplicateTitleError" } },
    { data: { commitId: "ack-renamed" } },
  ]);
  const result = await patch(
    "patch-duplicate-title",
    "Example",
    () => ["Renamed"],
    { fetch: makeFetch(persistentPage()), socket, maxAttempts: 3 },
  );

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-renamed");
  assertEquals(
    commits.map(({ changes }) => changes.find((change) => "title" in change)),
    [{ title: "Renamed" }, { title: "Renamed_2" }, { title: "Renamed_3" }],
  );
  assertEquals(
    commits.map(({ changes }) => changes.find((change) => "_update" in change)),
    [
      { _update: "line-1", lines: { text: "Renamed" } },
      { _update: "line-1", lines: { text: "Renamed_2" } },
      { _update: "line-1", lines: { text: "Renamed_3" } },
    ],
  );
});

Deno.test("pin with create retries with a new title on DuplicateTitleError", async () => {
  const { socket, commits } = makeSocket([
    { error: { name: "DuplicateTitleError" } },
    { data: { commitId: "ack-pinned" } },
  ]);
  const result = await pin("pin-duplicate-title", "Example", {
    fetch: makeFetch(makePage()),
    socket,
    create: true,
    maxAttempts: 2,
  });

  assertEquals(isOk(result), true);
  assertEquals(unwrapOk(result), "ack-pinned");
  assertEquals(
    commits.map(({ changes }) => changes.find((change) => "title" in change)),
    [{ title: "Example" }, { title: "Example_2" }],
  );
  assertEquals(
    commits.every(({ changes }) => changes.some((change) => "pin" in change)),
    true,
  );
  assertEquals(Object.hasOwn(commits[0], "parentId"), false);
});
