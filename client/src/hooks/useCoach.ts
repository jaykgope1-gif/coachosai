import { trpc } from "@/lib/trpc";
import { useCallback } from "react";

export type CoachSession = {
  id: number;
  email: string;
  name: string;
  isAdmin: boolean;
};

/**
 * Reads the signed session cookie through `auth.me`. No development bypass:
 * the logged-out state is real until the server accepts the session.
 */
export function useCoach() {
  const utils = trpc.useUtils();
  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.setData(undefined, null);
    },
  });

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } finally {
      utils.auth.me.setData(undefined, null);
      window.location.assign("/login");
    }
  }, [logoutMutation, utils]);

  return {
    coach: (meQuery.data ?? null) as CoachSession | null,
    loading: meQuery.isLoading,
    error: meQuery.error ?? null,
    logout,
    refresh: () => meQuery.refetch(),
  };
}
