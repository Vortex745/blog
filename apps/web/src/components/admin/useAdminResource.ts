import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toastManager } from "@blog/ui";

export type StatusBanner = {
  text: string;
  variant: "info" | "success" | "error";
};

export function useAdminListResource<T, K extends string>({
  endpoint,
  queryKey,
  field,
  initialItems,
  onSaveError,
}: {
  endpoint: string;
  queryKey: string;
  field: K;
  initialItems: T[];
  onSaveError?: (message: string) => void;
}) {
  const queryClient = useQueryClient();

  const query = useQuery<T[]>({
    queryKey: [queryKey],
    queryFn: async () => {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || !data.ok || !Array.isArray(data[field])) {
        throw new Error(typeof data.message === "string" ? data.message : "读取数据失败");
      }
      return data[field] as T[];
    },
    initialData: initialItems,
    staleTime: 0,
  });

  function getLatest(): T[] {
    return queryClient.getQueryData<T[]>([queryKey]) ?? query.data ?? [];
  }

  async function save(next: T[]): Promise<T[] | null> {
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ [field]: next }),
      });
      const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok || !result.ok) {
        throw new Error(typeof result.message === "string" ? result.message : "云端同步失败");
      }
      const normalized = Array.isArray(result[field]) ? (result[field] as T[]) : next;
      queryClient.setQueryData([queryKey], normalized);
      await queryClient.invalidateQueries({ queryKey: [queryKey] });
      return normalized;
    } catch (err) {
      const message = err instanceof Error ? err.message : "云端同步失败";
      toastManager.add({ title: `云端同步失败：${message}`, type: "error" });
      onSaveError?.(`云端同步失败：${message}`);
      return null;
    }
  }

  return {
    items: query.data ?? [],
    getLatest,
    save,
  };
}
