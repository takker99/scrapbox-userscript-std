# Migration Guide: `@cosense/std` 0.32.x → 0.33.0

This guide covers the breaking changes in `@cosense/std` 0.33.0, which follows
`@cosense/types` 0.11.x → 0.12.0 and the v2 page / related pages APIs.

The v2 page JSON no longer embeds related pages, and `Page` is now a non-generic
union for persistent and non-persistent (template) pages.

## Checklist

- [ ] Update `@cosense/types` to `^0.12.0` and refresh the lockfile.
- [ ] Replace `Page<true>`, `Page<false>`, and `Page<boolean>` with `Page`.
- [ ] Replace `PageWithInfoboxDefinition` / `PageWithoutInfoboxDefinition` with
      `Page`, and check `page.infoboxDefinition.length` at runtime when you need
      to distinguish them.
- [ ] Handle `persistent: false` returned with HTTP 200 for a non-existent
      title. This can happen in public projects too. Do not access `commitId`,
      `charsCount`, or `linesCount` without narrowing on
      `page.persistent === true`.
- [ ] Remove accesses to `page.relatedPages` and call `getLinks1hop`,
      `getLinks2hop`, or `getProjectLinks1hop` from `@cosense/std/rest` instead.
- [ ] Remove `RelatedPages` type usage and migrate to `Links1hopResponse` /
      `Links2hopResponse` / `ProjectLinks1hopResponse`.
- [ ] Update `page.user`, `page.lastUpdateUser`, and `page.users` usage for
      `UserRef` (`{ id }` only), and remove `User`-specific page fields such as
      `name`, `displayName`, and `photo`.
- [ ] Search for code that assumes `getPage` contains related pages or that
      successful `getPage` means the page exists.
- [ ] Update WebSocket metadata types if you use them (`PushMetadata` /
      `PatchMetadata` are now `Page`-based).
- [ ] Run formatting, type checking, and tests.

## 1. Update the dependency

```jsonc
// deno.jsonc
{
  "imports": {
    "@cosense/types": "jsr:@cosense/types@^0.12.0"
  }
}
```

If your project pins `@cosense/std`, update it to 0.33.0 as well.

```bash
deno install
deno task check
```

For a project without a `check` task, run:

```bash
deno install
deno check **/*.ts
deno test
```

## 2. `Page` type changes

Before:

```ts
import type {
  Page,
  PageWithInfoboxDefinition,
  PageWithoutInfoboxDefinition,
} from "@cosense/types/rest";

let page: Page<boolean>;
let withInfobox: PageWithInfoboxDefinition; // infoboxDefinition: string[]
let withoutInfobox: PageWithoutInfoboxDefinition; // infoboxDefinition: []
```

After:

```ts
import type { Page } from "@cosense/types/rest";

declare const page: Page; // PersistentPage | NonPersistentPage
const hasInfobox = page.infoboxDefinition.length > 0;
```

`Page` is no longer generic. `PageWithInfoboxDefinition` and
`PageWithoutInfoboxDefinition` are deprecated aliases of `Page`.
`infoboxDefinition` is always `string[]` (an empty array when there is no
infobox), so use its length for runtime discrimination.

### Type changes in `Page`

- `Page` is now `PersistentPage | NonPersistentPage`, discriminated by
  `persistent`.
- `PersistentPage` has `persistent: true`, `commitId: CommitId`,
  `charsCount: number`, and `linesCount: number`.
- `NonPersistentPage` has `persistent: false` and does **not** have `commitId`,
  `charsCount`, or `linesCount`.
- `relatedPages` and `collaborators` are removed.
- `linksLc`, `projectLinksLc`, and `iconsLc` are added (lower-cased link/icon
  arrays).
- `snapshotCount?: number` is optional and may be omitted by some projects.
- `infoboxDefinition: string[]` is always present.
- `user` and `lastUpdateUser` are `UserRef | null`, and `users` is `UserRef[]`.

Before:

```ts
const page = unwrapOk(await getPage(project, title));
console.log(page.user?.name);
console.log(page.lastUpdateUser?.displayName);
console.log(page.users.map((user) => user.name));
console.log(page.commitId, page.charsCount, page.linesCount);
console.log(page.relatedPages.links1hop);
```

After:

```ts
const pageRes = await getPage(project, title);
if (isErr(pageRes)) throw new Error(pageRes.err.message);
const page = unwrapOk(pageRes);

// HTTP 200 does not always mean the page exists. The API can return a
// template with persistent: false for a non-existent title.
if (!page.persistent) {
  // Treat as a non-existent page. commitId / charsCount / linesCount are
  // unavailable here.
} else {
  console.log(page.commitId, page.charsCount, page.linesCount);
}

// UserRef only has id. Fetch user details separately if you need a name.
console.log(page.user?.id);
console.log(page.lastUpdateUser?.id);
console.log(page.users.map((user) => user.id));

// Related pages are no longer embedded in the page JSON; see section 3.
```

If you need the infobox only for pages that have one:

```ts
if (page.persistent && page.infoboxDefinition.length > 0) {
  // use page.infoboxDefinition
}
```

## 3. Migrate `page.relatedPages` to the related pages APIs

`getPage` (`/api/pages/v2/:project/:title`) no longer returns `relatedPages`.
The equivalent data is returned by three REST functions exported from
`@cosense/std/rest`:

- `getLinks1hop(project, title, options?)` →
  `Promise<Result<Links1hopResponse, ...>>`
- `getLinks2hop(project, title, options?)` →
  `Promise<Result<Links2hopResponse, ...>>`
- `getProjectLinks1hop(project, title, options?)` →
  `Promise<Result<ProjectLinks1hopResponse, ...>>`

Each function also exposes `.toRequest` and `.fromResponse`, matching `getPage`.
Errors are `NotFoundError`, `NotLoggedInError`, `NotMemberError`,
`TooLongURIError` (414), `HTTPError`, or a fetch error, and are returned as an
`option-t` `Result`.

`RelatedPagesOptions` options are:

- `followRename?: boolean` (defaults to `true`, same as `getPage`; when `false`,
  the `followRename` query parameter is omitted because the API follows renames
  whenever the parameter is present, even when it is `false`)
- `search?: string`
- `op?: "or"`
- `perPage?: number`
- `nextId?: string`
- `projects?: ProjectId[]`
- plus `BaseOptions` (`sid`, `fetch`, `hostName`)

### Before

```ts
import { getPage } from "@cosense/std/rest";
import { unwrapOk } from "option-t/plain_result";

const page = unwrapOk(
  await getPage(project, title, {
    projects: ["other-project"],
  }),
);
const links1hop = page.relatedPages.links1hop;
const links2hop = page.relatedPages.links2hop;
const projectLinks1hop = page.relatedPages.projectLinks1hop;
const hasBackLinksOrIcons = page.relatedPages.hasBackLinksOrIcons;
const hiddenHeadwordsLc = page.relatedPages.hiddenHeadwordsLc;
const fatHeadwordsLc = page.relatedPages.fatHeadwordsLc;
const search = page.relatedPages.search;
const searchBackend = page.relatedPages.searchBackend;
const charsCount = page.relatedPages.charsCount; // { links1hop, links2hop }
```

### After

```ts
import {
  getLinks1hop,
  getLinks2hop,
  getProjectLinks1hop,
} from "@cosense/std/rest";
import type { ProjectId } from "@cosense/types/rest";
import { isErr, unwrapOk } from "option-t/plain_result";

declare const otherProjectId: ProjectId; // project ID, not the project name

const links1hopRes = await getLinks1hop(project, title, {
  search: "query",
  op: "or",
  perPage: 100,
  followRename: true,
});
if (isErr(links1hopRes)) throw new Error(links1hopRes.err.message);
const links1hopData = unwrapOk(links1hopRes);
const links1hop = links1hopData.links1hop;
const hasBackLinksOrIcons = links1hopData.hasBackLinksOrIcons;
const searchBackend = links1hopData.searchBackend;
const charsCount = links1hopData.charsCount; // number (not the old per-hop object)
const nextId = links1hopData.pagination.nextId;

const links2hopRes = await getLinks2hop(project, title, {
  search: "query",
  op: "or",
  perPage: 100,
});
if (isErr(links2hopRes)) throw new Error(links2hopRes.err.message);
const links2hopData = unwrapOk(links2hopRes);
const links2hop = links2hopData.links2hop;
const hiddenHeadwordsLc = links2hopData.hiddenHeadwordsLc;

const projectLinksRes = await getProjectLinks1hop(project, title, {
  projects: [otherProjectId],
});
if (isErr(projectLinksRes)) throw new Error(projectLinksRes.err.message);
const projectLinks1hop = unwrapOk(projectLinksRes).projectLinks1hop;
```

### Old `RelatedPages` fields → new locations

| Old `page.relatedPages` field          | New location                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `links1hop`                            | `Links1hopResponse.links1hop` from `getLinks1hop`                                                                             |
| `links2hop`                            | `Links2hopResponse.links2hop` from `getLinks2hop`                                                                             |
| `projectLinks1hop`                     | `ProjectLinks1hopResponse.projectLinks1hop` from `getProjectLinks1hop`                                                        |
| `hasBackLinksOrIcons`                  | `Links1hopResponse.hasBackLinksOrIcons`                                                                                       |
| `hiddenHeadwordsLc`                    | `Links2hopResponse.hiddenHeadwordsLc`                                                                                         |
| `fatHeadwordsLc`                       | Removed; no direct equivalent in the new API                                                                                  |
| `search`                               | Pass as the `search` (and `op`) option; each `RelatedPage` may also have `search?: SearchQuery`                               |
| `searchBackend`                        | `searchBackend` on the response (`Links2hopResponse` / `ProjectLinks1hopResponse` make it optional)                           |
| `charsCount: { links1hop, links2hop }` | Removed as an object; `Links1hopResponse.charsCount` is a single number                                                       |
| —                                      | `synonyms` on `Links1hopResponse` (`Links2hopResponse` makes it optional); not present on the old `relatedPages`              |
| —                                      | `kcsControlTagsLc` on `Links1hopResponse`; not present on the old `relatedPages`                                              |
| —                                      | Pagination is available as `response.pagination` (`perPage`, `total`, `hasNext`, `nextId`, `totalLimit`, `totalExceedsLimit`) |

`Links1hopResponse.charsCount` was observed to be the sum of the returned 1-hop
pages' `charsCount`, not the source page's `charsCount`. Do not replace the old
per-hop values with it without checking what your code expects.

There is intentionally no compatibility wrapper that rebuilds `relatedPages` on
`getPage`. Call the related pages APIs explicitly and handle pagination with
`pagination.nextId` / `pagination.hasNext`.

```ts
let nextId: string | undefined;
do {
  const res = await getLinks1hop(project, title, {
    perPage: 100,
    nextId,
  });
  if (isErr(res)) throw new Error(res.err.message);
  const data = unwrapOk(res);
  for (const page of data.links1hop) {
    console.log(page.id, page.title);
  }
  nextId = data.pagination.hasNext
    ? data.pagination.nextId ?? undefined
    : undefined;
} while (nextId);
```

### Related page type changes

- `RelatedPages` is removed.
- `RelatedPage.lastAccessed` is removed. `RelatedPage` still includes `accessed`
  (and `created` / `updated`), but note that `accessed` is the page's
  last-access timestamp rather than the old API-caller-specific `lastAccessed`
  field.
- `RelatedPagesQueryParams` is available from `@cosense/types/rest`;
  `@cosense/std/rest` provides `RelatedPagesOptions` (adding `BaseOptions`).
- `Link1HopPage` and `Link2HopPage` are aliases of `RelatedPage`;
  `ProjectRelatedPage` is used for external project links.
- `RelatedPage.descriptions` is now optional (`descriptions?: string[]`).
- `RelatedPage` adds `user` / `lastUpdateUser` (`UserRef | null`) and `users`
  (`UserRef[]`).

## 4. `getPage` behavior on non-persistent pages

Both the REST `getPage` and the unstable API `getPage` now return `Page` and use
`/api/pages/v2/:project/:title`.

- A non-existent title may return `NotFoundError` (404), or HTTP 200 with
  `persistent: false`. Both responses were observed in public projects, so
  project visibility alone does not determine which one you get.
- HTTP 200 with `persistent: false` is `NonPersistentPage` (a template), and its
  `id` and user fields may be placeholders.
- `NonPersistentPage` has no `commitId`, `charsCount`, or `linesCount`.

Always check `page.persistent` before treating a 200 response as an existing
page. For example:

```ts
const res = await getPage(project, title);
if (isErr(res)) {
  // 404 NotFoundError or another error
} else {
  const page = unwrapOk(res);
  if (page.persistent) {
    // Existing page: page.commitId, page.charsCount, page.linesCount exist.
  } else {
    // Template page: treat as non-existent.
  }
}
```

## 5. Common type-error fixes

- `page.user?.name`, `page.user?.displayName`, `page.user?.photo`: `page.user`
  is now `UserRef | null` and only has `id`. Use `page.user?.id`, or fetch user
  information separately if display fields are required. The same applies to
  `lastUpdateUser` and each element of `users`.
- `const page: Page<true> = ...` / `Page<false>` / `Page<boolean>`: use `Page`.
  To distinguish infobox presence, check `page.infoboxDefinition.length > 0` or
  `=== 0`.
- `PageWithInfoboxDefinition` / `PageWithoutInfoboxDefinition`: replace with
  `Page`. They are deprecated aliases; `infoboxDefinition` is always present as
  `string[]`.
- `page.relatedPages.links1hop` / `links2hop` / `projectLinks1hop`: replace with
  `getLinks1hop` / `getLinks2hop` / `getProjectLinks1hop`. Because these are
  async API calls, move the reads out of synchronous helper functions and
  propagate errors explicitly.
- `page.relatedPages.hasBackLinksOrIcons`: use
  `Links1hopResponse.hasBackLinksOrIcons`.
- `page.relatedPages.hiddenHeadwordsLc`: use
  `Links2hopResponse.hiddenHeadwordsLc`.
- `page.relatedPages.fatHeadwordsLc`: no direct replacement; compute from
  `links` / `linksLc` if still needed.
- `page.relatedPages.search`: pass `search` (and `op: "or"` if needed) to
  `getLinks1hop` / `getLinks2hop`; per-page `search` is optional on
  `RelatedPage`.
- `page.relatedPages.charsCount.links1hop`: the object is removed;
  `Links1hopResponse.charsCount` is a single number (observed as the sum of the
  returned 1-hop pages' `charsCount`, not the source page's count).
- `page.collaborators`: removed. Use `page.users` / `page.user` for available
  editor references (there is no exact replacement for the old creator-excluded
  list).
- `RelatedPages`: replace with `Links1hopResponse`, `Links2hopResponse`, or
  `ProjectLinks1hopResponse` as appropriate.
- `relatedPage.lastAccessed`: removed. Use `relatedPage.accessed` only if the
  page's last-access time is the intended value.
- Lower-cased links/icons: `page.links`, `page.projectLinks`, and `page.icons`
  now have `linksLc`, `projectLinksLc`, and `iconsLc` companions; prefer those
  instead of calling a lower-casing helper manually.
- WebSocket metadata consumers: `PushMetadata` and `PatchMetadata` extend `Page`
  (a union) rather than `Page<boolean>`. `pull()` can now return a
  non-persistent page, so narrow on `metadata.persistent` before using
  `metadata.commitId`. When pushing to a non-persistent template, the WebSocket
  layer omits `PageCommit.parentId` for the initial commit, matching the
  official client (the server rejects an empty string).

## 6. Verification

Run from your project root:

```bash
deno install
deno fmt --check
deno lint
deno check --remote **/*.ts
deno test --allow-read=./ --allow-env --doc --parallel --shuffle --no-check
```

In `@cosense/std` itself, the equivalent command is:

```bash
deno task check
```

Search for remaining old usages before finishing:

```bash
grep -rnE 'Page<|PageWithInfoboxDefinition|PageWithoutInfoboxDefinition|relatedPages|RelatedPages|collaborators|lastAccessed' --include='*.ts' .
```
