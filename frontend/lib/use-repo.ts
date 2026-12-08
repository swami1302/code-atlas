import { useQuery } from "@tanstack/react-query";
import { getRepo, isIndexing } from "@/lib/api";
import { QUERY_GET_REPO } from "@/lib/query.constant";

/** One repo's status. While it is being indexed, asks again every 3 seconds. */
export function useRepo(owner: string, name: string) {
  return useQuery({
    queryKey: [QUERY_GET_REPO, owner, name],
    queryFn: () => getRepo(owner, name),
    refetchInterval: (query) =>
      query.state.data && isIndexing(query.state.data) ? 3000 : false,
  });
}
