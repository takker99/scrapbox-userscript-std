import { assertEquals } from "@std/assert";
import { getPage } from "../../../rest/pages.ts";
import { makeGetPageRequest } from "./title.ts";

const project = "takker";
const title = "テストページ";

const baseUrl =
  "https://scrapbox.io/api/pages/v2/takker/%E3%83%86%E3%82%B9%E3%83%88%E3%83%9A%E3%83%BC%E3%82%B8";

Deno.test("makeGetPageRequest", async (t) => {
  await t.step("matches the REST API request", () => {
    const restRequest = getPage.toRequest(project, title);
    const apiRequest = makeGetPageRequest(project, title);

    assertEquals(apiRequest.url, restRequest.url);
    assertEquals(apiRequest.url, `${baseUrl}?followRename=true`);
    assertEquals(
      apiRequest.headers.get("Cookie"),
      restRequest.headers.get("Cookie"),
    );
    assertEquals(apiRequest.headers.get("Cookie"), null);
  });

  await t.step("followRename: false", () => {
    const options = { followRename: false };
    const restRequest = getPage.toRequest(project, title, options);
    const apiRequest = makeGetPageRequest(project, title, options);

    assertEquals(apiRequest.url, restRequest.url);
    assertEquals(apiRequest.url, `${baseUrl}?followRename=false`);
  });

  await t.step("projects", () => {
    const options = { projects: ["project-1", "project-2"] };
    const restRequest = getPage.toRequest(project, title, options);
    const apiRequest = makeGetPageRequest(project, title, options);

    assertEquals(apiRequest.url, restRequest.url);
    assertEquals(
      apiRequest.url,
      `${baseUrl}?followRename=true&projects=project-1&projects=project-2`,
    );
  });

  await t.step("sid", () => {
    const options = { sid: "session-id" };
    const restRequest = getPage.toRequest(project, title, options);
    const apiRequest = makeGetPageRequest(project, title, options);

    assertEquals(apiRequest.url, restRequest.url);
    assertEquals(
      apiRequest.headers.get("Cookie"),
      restRequest.headers.get("Cookie"),
    );
    assertEquals(apiRequest.headers.get("Cookie"), "connect.sid=session-id");
  });
});
