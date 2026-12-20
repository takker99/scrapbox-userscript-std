import type {
  Links1hopResponse,
  Links2hopResponse,
  ProjectId,
  ProjectLinks1hopResponse,
} from "@cosense/types/rest";
import { cookie } from "./auth.ts";
import { parseHTTPError } from "./parseHTTPError.ts";
import { encodeTitleURI } from "../title.ts";
import { type BaseOptions, setDefaults } from "./options.ts";
import type { Result } from "option-t/plain_result";
import { andThenAsyncForResult } from "option-t/plain_result/and_then_async";
import { mapAsyncForResult } from "option-t/plain_result/map_async";
import { mapErrAsyncForResult } from "option-t/plain_result/map_err_async";
import { unwrapOrForMaybe } from "option-t/maybe/unwrap_or";
import { responseIntoResult } from "./responseIntoResult.ts";
import type { FetchError } from "./robustFetch.ts";
import type { PageError } from "./pages.ts";

/** Options for the related pages APIs
 *
 * Query parameters for `/links1hop`, `/links2hop`, and `/projectLinks1hop`.
 *
 * `followRename` is `true` by default. When set to `false`, the parameter is
 * omitted because the API follows renames whenever `followRename` is present,
 * even when its value is `false`.
 */
export interface RelatedPagesOptions extends BaseOptions {
  /** follow rename. Defaults to `true`. @default true */
  followRename?: boolean;

  /** full-text search query */
  search?: string;

  /** search operator. `"or"` returns pages matching any word in `search` */
  op?: "or";

  /** the maximum number of entries per page */
  perPage?: number;

  /** cursor id for the next page */
  nextId?: string;

  /** project ids to search for external links */
  projects?: ProjectId[];
}

export type RelatedPagesError = PageError;

/** Build query parameters shared by the related pages APIs */
const buildSearchParams = (options: RelatedPagesOptions): URLSearchParams => {
  const {
    followRename,
    search,
    op,
    perPage,
    nextId,
    projects,
  } = setDefaults(options);

  const params = new URLSearchParams();
  // The API follows renames whenever this parameter is present, even for
  // `followRename=false`, so omit it entirely when following is disabled.
  if (followRename !== false) params.append("followRename", "true");
  if (search !== undefined) params.append("search", search);
  if (op !== undefined) params.append("op", op);
  if (perPage !== undefined) params.append("perPage", `${perPage}`);
  if (nextId !== undefined) params.append("nextId", nextId);
  for (const id of projects ?? []) params.append("projects", id);
  return params;
};

const buildURL = (
  hostName: string,
  project: string,
  title: string,
  endpoint: string,
  params: URLSearchParams,
): string => {
  const query = params.toString();
  return `https://${hostName}/api/pages/v2/${project}/${
    encodeTitleURI(title)
  }/${endpoint}${query ? `?${query}` : ""}`;
};

const relatedPages_fromResponse = async <T>(
  res: Response,
): Promise<Result<T, RelatedPagesError>> =>
  mapErrAsyncForResult(
    await mapAsyncForResult(
      responseIntoResult(res),
      (res) => res.json() as Promise<T>,
    ),
    async (error) => {
      if (error.response.status === 414) {
        return {
          name: "TooLongURIError",
          message: "project ids may be too much.",
        };
      }

      return unwrapOrForMaybe<RelatedPagesError>(
        await parseHTTPError(error, [
          "NotFoundError",
          "NotLoggedInError",
          "NotMemberError",
        ]),
        error,
      );
    },
  );

/** Interface for {@linkcode getLinks1hop} */
export interface GetLinks1hop {
  /** Constructs a request for the `/api/pages/v2/:project/:title/links1hop` endpoint
   *
   * @param project The project name containing the desired page
   * @param title The page title to retrieve links for (case insensitive)
   * @param options - Additional configuration options
   * @returns A {@linkcode Request} object for fetching related pages
   */
  toRequest: (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ) => Request;

  /** Extracts 1-hop related pages from the API response
   *
   * @param res - The response from the API
   * @returns A {@linkcode Result}<{@linkcode Links1hopResponse}, {@linkcode RelatedPagesError}>
   */
  fromResponse: (
    res: Response,
  ) => Promise<Result<Links1hopResponse, RelatedPagesError>>;

  (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ): Promise<
    Result<Links1hopResponse, RelatedPagesError | FetchError>
  >;
}

const getLinks1hop_toRequest: GetLinks1hop["toRequest"] = (
  project,
  title,
  options,
) => {
  const { sid, hostName } = setDefaults(options ?? {});
  const params = buildSearchParams(options ?? {});

  return new Request(
    buildURL(hostName, project, title, "links1hop", params),
    sid ? { headers: { Cookie: cookie(sid) } } : undefined,
  );
};

const getLinks1hop_fromResponse: GetLinks1hop["fromResponse"] = (res) =>
  relatedPages_fromResponse<Links1hopResponse>(res);

/** Retrieves 1-hop related pages for a specified page
 *
 * @param project The project name containing the desired page
 * @param title The page title to retrieve related pages for (case insensitive)
 * @param options Additional configuration options for the request
 */
export const getLinks1hop: GetLinks1hop = /* @__PURE__ */ (() => {
  const fn: GetLinks1hop = async (project, title, options) =>
    andThenAsyncForResult<
      Response,
      Links1hopResponse,
      RelatedPagesError | FetchError
    >(
      await setDefaults(options ?? {}).fetch(
        getLinks1hop_toRequest(project, title, options),
      ),
      (input) => getLinks1hop_fromResponse(input),
    );

  fn.toRequest = getLinks1hop_toRequest;
  fn.fromResponse = getLinks1hop_fromResponse;

  return fn;
})();

/** Interface for {@linkcode getLinks2hop} */
export interface GetLinks2hop {
  /** Constructs a request for the `/api/pages/v2/:project/:title/links2hop` endpoint
   *
   * @param project The project name containing the desired page
   * @param title The page title to retrieve links for (case insensitive)
   * @param options - Additional configuration options
   * @returns A {@linkcode Request} object for fetching related pages
   */
  toRequest: (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ) => Request;

  /** Extracts 2-hop related pages from the API response
   *
   * @param res - The response from the API
   * @returns A {@linkcode Result}<{@linkcode Links2hopResponse}, {@linkcode RelatedPagesError}>
   */
  fromResponse: (
    res: Response,
  ) => Promise<Result<Links2hopResponse, RelatedPagesError>>;

  (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ): Promise<
    Result<Links2hopResponse, RelatedPagesError | FetchError>
  >;
}

const getLinks2hop_toRequest: GetLinks2hop["toRequest"] = (
  project,
  title,
  options,
) => {
  const { sid, hostName } = setDefaults(options ?? {});
  const params = buildSearchParams(options ?? {});

  return new Request(
    buildURL(hostName, project, title, "links2hop", params),
    sid ? { headers: { Cookie: cookie(sid) } } : undefined,
  );
};

const getLinks2hop_fromResponse: GetLinks2hop["fromResponse"] = (res) =>
  relatedPages_fromResponse<Links2hopResponse>(res);

/** Retrieves 2-hop related pages for a specified page
 *
 * @param project The project name containing the desired page
 * @param title The page title to retrieve related pages for (case insensitive)
 * @param options Additional configuration options for the request
 */
export const getLinks2hop: GetLinks2hop = /* @__PURE__ */ (() => {
  const fn: GetLinks2hop = async (project, title, options) =>
    andThenAsyncForResult<
      Response,
      Links2hopResponse,
      RelatedPagesError | FetchError
    >(
      await setDefaults(options ?? {}).fetch(
        getLinks2hop_toRequest(project, title, options),
      ),
      (input) => getLinks2hop_fromResponse(input),
    );

  fn.toRequest = getLinks2hop_toRequest;
  fn.fromResponse = getLinks2hop_fromResponse;

  return fn;
})();

/** Interface for {@linkcode getProjectLinks1hop} */
export interface GetProjectLinks1hop {
  /** Constructs a request for the `/api/pages/v2/:project/:title/projectLinks1hop` endpoint
   *
   * @param project The project name containing the desired page
   * @param title The page title to retrieve external project links for (case insensitive)
   * @param options - Additional configuration options
   * @returns A {@linkcode Request} object for fetching external project links
   */
  toRequest: (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ) => Request;

  /** Extracts external project links from the API response
   *
   * @param res - The response from the API
   * @returns A {@linkcode Result}<{@linkcode ProjectLinks1hopResponse}, {@linkcode RelatedPagesError}>
   */
  fromResponse: (
    res: Response,
  ) => Promise<Result<ProjectLinks1hopResponse, RelatedPagesError>>;

  (
    project: string,
    title: string,
    options?: RelatedPagesOptions,
  ): Promise<
    Result<ProjectLinks1hopResponse, RelatedPagesError | FetchError>
  >;
}

const getProjectLinks1hop_toRequest: GetProjectLinks1hop["toRequest"] = (
  project,
  title,
  options,
) => {
  const { sid, hostName } = setDefaults(options ?? {});
  const params = buildSearchParams(options ?? {});

  return new Request(
    buildURL(hostName, project, title, "projectLinks1hop", params),
    sid ? { headers: { Cookie: cookie(sid) } } : undefined,
  );
};

const getProjectLinks1hop_fromResponse: GetProjectLinks1hop["fromResponse"] = (
  res,
) => relatedPages_fromResponse<ProjectLinks1hopResponse>(res);

/** Retrieves external project links for a specified page
 *
 * @param project The project name containing the desired page
 * @param title The page title to retrieve external project links for (case insensitive)
 * @param options Additional configuration options for the request
 */
export const getProjectLinks1hop: GetProjectLinks1hop = /* @__PURE__ */ (() => {
  const fn: GetProjectLinks1hop = async (project, title, options) =>
    andThenAsyncForResult<
      Response,
      ProjectLinks1hopResponse,
      RelatedPagesError | FetchError
    >(
      await setDefaults(options ?? {}).fetch(
        getProjectLinks1hop_toRequest(project, title, options),
      ),
      (input) => getProjectLinks1hop_fromResponse(input),
    );

  fn.toRequest = getProjectLinks1hop_toRequest;
  fn.fromResponse = getProjectLinks1hop_fromResponse;

  return fn;
})();
