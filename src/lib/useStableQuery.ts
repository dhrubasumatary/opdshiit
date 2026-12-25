import { useRef } from "react";
import { useQuery, type OptionalRestArgsOrSkip } from "convex/react";
import type { FunctionReference, FunctionReturnType } from "convex/server";

/**
 * Wraps Convex `useQuery` to retain the last resolved result while args change,
 * eliminating blank flicker and layout collapse on search / date / filter switches.
 */
export function useStableQuery<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgsOrSkip<Query>
): {
  data: FunctionReturnType<Query> | undefined;
  isLoadingInitial: boolean;
  isRefreshing: boolean;
} {
  const skipped = args[0] === "skip";
  const raw = useQuery(query, ...args);
  const lastRef = useRef<FunctionReturnType<Query> | undefined>(undefined);

  if (skipped) {
    lastRef.current = undefined;
    return { data: undefined, isLoadingInitial: false, isRefreshing: false };
  }

  if (raw !== undefined) {
    lastRef.current = raw;
  }

  return {
    data: raw ?? lastRef.current,
    isLoadingInitial: raw === undefined && lastRef.current === undefined,
    isRefreshing: raw === undefined && lastRef.current !== undefined,
  };
}
