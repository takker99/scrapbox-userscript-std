import { assertEquals } from "@std/assert";
import {
  getLinks1hop,
  getLinks2hop,
  getProjectLinks1hop,
  type RelatedPagesQuery,
} from "./relatedPages.ts";

const project = "takker";
const title = "テストページ";

const baseUrl =
  "https://scrapbox.io/api/pages/v2/takker/%E3%83%86%E3%82%B9%E3%83%88%E3%83%9A%E3%83%BC%E3%82%B8";

Deno.test("related pages API requests", async (t) => {
  await t.step("getLinks1hop", () => {
    const defaultRequest = getLinks1hop.toRequest(project, title);
    assertEquals(
      defaultRequest.url,
      `${baseUrl}/links1hop?followRename=true`,
    );
    assertEquals(defaultRequest.headers.get("Cookie"), null);

    const options: RelatedPagesQuery = {
      followRename: false,
      search: "hello world",
      op: "or",
      perPage: 10,
      nextId: "abc",
      projects: ["project-1", "project-2"],
      sid: "session-id",
    };
    const request = getLinks1hop.toRequest(project, title, options);
    assertEquals(
      request.url,
      `${baseUrl}/links1hop?followRename=false&search=hello+world&op=or&perPage=10&nextId=abc&projects=project-1&projects=project-2`,
    );
    assertEquals(request.headers.get("Cookie"), "connect.sid=session-id");
  });

  await t.step("getLinks2hop", () => {
    const defaultRequest = getLinks2hop.toRequest(project, title);
    assertEquals(
      defaultRequest.url,
      `${baseUrl}/links2hop?followRename=true`,
    );

    const options: RelatedPagesQuery = {
      followRename: false,
      search: "hello world",
      op: "or",
      perPage: 10,
      nextId: "abc",
    };
    const request = getLinks2hop.toRequest(project, title, options);
    assertEquals(
      request.url,
      `${baseUrl}/links2hop?followRename=false&search=hello+world&op=or&perPage=10&nextId=abc`,
    );
  });

  await t.step("getProjectLinks1hop", () => {
    const defaultRequest = getProjectLinks1hop.toRequest(project, title);
    assertEquals(
      defaultRequest.url,
      `${baseUrl}/projectLinks1hop?followRename=true`,
    );

    const options: RelatedPagesQuery = {
      followRename: false,
      projects: ["project-1", "project-2"],
      sid: "session-id",
    };
    const request = getProjectLinks1hop.toRequest(project, title, options);
    assertEquals(
      request.url,
      `${baseUrl}/projectLinks1hop?followRename=false&projects=project-1&projects=project-2`,
    );
    assertEquals(request.headers.get("Cookie"), "connect.sid=session-id");
  });
});
