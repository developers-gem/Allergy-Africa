import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { accountApi } from "@/api/services.js";
import { useAuth } from "@/context/AuthContext.jsx";
import { savedKey } from "./constants.js";

/** Ids of the dishes, ingredients or vendors the signed-in member saved. */
export function useSavedIds(type) {
  const { user } = useAuth();
  return useQuery({ queryKey: [...savedKey(type), "ids"], queryFn: () => accountApi.savedIds(type), enabled: Boolean(user), staleTime: 60_000, meta: { private: true } });
}

/** Toggles a saved item and refreshes the saved lists and the dashboard counts. */
export function useToggleSaved(type) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saved }) => (saved ? accountApi.unsave(type, id) : accountApi.save(type, id)),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: savedKey(type) }), qc.invalidateQueries({ queryKey: ["dashboard"] })]),
  });
}

export const useDashboard = () => useQuery({ queryKey: ["dashboard"], queryFn: accountApi.dashboard, meta: { private: true } });
export const useAllergyProfile = () => useQuery({ queryKey: ["allergy-profile"], queryFn: accountApi.allergyProfile, meta: { private: true } });
