import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { communityApi, notificationsApi } from "@/api/services.js";
import { useAuth } from "@/context/AuthContext.jsx";
import { queryKeys } from "@/hooks/queries.js";

export const questionKey = (id) => [...queryKeys.questions, "detail", id];

/** A discussion. Waits for the session to be restored, because it carries per-user fields (canLike, saved, canEdit). */
export function useQuestion(id, filters) {
  const { status } = useAuth();
  return useQuery({
    queryKey: [...questionKey(id), filters],
    queryFn: () => communityApi.get(id, filters).then(({ items, meta }) => ({ question: items, meta })),
    enabled: Boolean(id) && status !== "loading",
    placeholderData: keepPreviousData,
  });
}

export const useCommunityProfile = (id) => useQuery({ queryKey: ["community-profile", id], queryFn: () => communityApi.profile(id), enabled: Boolean(id) });
export const useMemberActivity = (id, filters) =>
  useQuery({ queryKey: ["community-activity", id, filters], queryFn: () => communityApi.activity(id, filters), enabled: Boolean(id), placeholderData: keepPreviousData });

/** Mutation that refreshes the discussion (and the lists) when it succeeds. */
export function useDiscussionMutation(questionId, fn, options = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    ...options,
    onSuccess: async (...args) => {
      await Promise.all([qc.invalidateQueries({ queryKey: questionKey(questionId) }), qc.invalidateQueries({ queryKey: queryKeys.questions })]);
      options.onSuccess?.(...args);
    },
  });
}

/** Unread notification count for the nav badge, refreshed every minute while signed in. */
export function useUnreadNotifications() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["notifications", "unread"], queryFn: notificationsApi.unreadCount, enabled: Boolean(user), refetchInterval: 60_000, meta: { private: true } });
}
