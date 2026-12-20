import { assertEquals } from "@std/assert";
import { parseHTTPError } from "./parseHTTPError.ts";
import type { HTTPError } from "./responseIntoResult.ts";

const createHTTPError = (body: unknown, status = 401): HTTPError => ({
  name: "HTTPError",
  message: `${status} Unauthorized`,
  response: new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  }),
});

Deno.test("parseHTTPError()", async (t) => {
  await t.step("parses NotLoggedInError details", async () => {
    const error = await parseHTTPError(
      createHTTPError({
        name: "NotLoggedInError",
        message: "You are not logged in",
        details: {
          project: "takker",
          loginStrategies: ["google", "github"],
        },
      }),
      ["NotLoggedInError"],
    );
    assertEquals(error, {
      name: "NotLoggedInError",
      message: "You are not logged in",
      details: {
        project: "takker",
        loginStrategies: ["google", "github"],
      },
    });
  });
});
