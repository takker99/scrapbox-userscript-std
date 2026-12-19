import { assertEquals } from "@std/assert";
import { isErr, unwrapErr, unwrapOk } from "option-t/plain_result";
import type { PageCommit } from "@cosense/types/websocket";
import { emit } from "./emit.ts";
import type { ScrapboxSocket } from "./socket.ts";

const createFakeSocket = (ack: unknown): ScrapboxSocket =>
  ({
    on: () => {},
    off: () => {},
    emit: (
      _event: string,
      _data: unknown,
      callback: (res: unknown) => void,
    ) => {
      callback(ack);
    },
  }) as unknown as ScrapboxSocket;

const data: PageCommit = {
  kind: "page",
  parentId: "commit-id",
  projectId: "project-id",
  pageId: "page-id",
  userId: "user-id",
  changes: [],
  cursor: null,
  freeze: true,
};

Deno.test("emit()", async (t) => {
  await t.step("returns UnexpectedRequestError for empty ack", async () => {
    const result = await emit(createFakeSocket(undefined), "commit", data);
    assertEquals(isErr(result), true);
    assertEquals(unwrapErr(result), {
      name: "UnexpectedRequestError",
      error: null,
    });
  });

  await t.step(
    "returns UnexpectedRequestError for ack without data or error",
    async () => {
      const result = await emit(createFakeSocket({}), "commit", data);
      assertEquals(isErr(result), true);
      assertEquals(unwrapErr(result), {
        name: "UnexpectedRequestError",
        error: {},
      });
    },
  );

  await t.step(
    "returns UnexpectedRequestError for malformed error ack",
    async () => {
      const result = await emit(
        createFakeSocket({ error: null }),
        "commit",
        data,
      );
      assertEquals(isErr(result), true);
      assertEquals(unwrapErr(result), {
        name: "UnexpectedRequestError",
        error: null,
      });
    },
  );

  await t.step("returns data from valid ack", async () => {
    const result = await emit(
      createFakeSocket({ data: { commitId: "next-commit-id" } }),
      "commit",
      data,
    );
    assertEquals(isErr(result), false);
    assertEquals(unwrapOk(result), { commitId: "next-commit-id" });
  });
});
