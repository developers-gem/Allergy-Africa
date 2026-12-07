import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { vendorDashboardApi } from "@/api/services.js";

export const ownVendorKey = (id) => ["vendor-dashboard", id];
export const useOwnVendor = (id) => useQuery({ queryKey: ownVendorKey(id), queryFn: () => vendorDashboardApi.get(id), meta: { private: true } });
export const useMyVendors = () => useQuery({ queryKey: ["vendor-dashboard"], queryFn: vendorDashboardApi.mine, meta: { private: true } });

/** Mutation that refreshes the listing (and the directory) when it succeeds. */
export function useVendorMutation(id, fn, options = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    ...options,
    onSuccess: (data, vars) => {
      qc.invalidateQueries({ queryKey: ["vendor-dashboard"] });
      qc.invalidateQueries({ queryKey: ["vendors"] });
      qc.invalidateQueries({ queryKey: ownVendorKey(id) });
      options.onSuccess?.(data, vars);
    },
  });
}
