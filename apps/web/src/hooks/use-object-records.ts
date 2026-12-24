"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { FilterGroup, SortConfig } from "@crm/shared";

interface AttributeDef {
  id: string;
  slug: string;
  title: string;
  type: string;
  isRequired: boolean;
  isMultiselect: boolean;
  options?: { id: string; title: string; color: string }[];
  statuses?: { id: string; title: string; color: string; isActive: boolean }[];
}

interface ObjectData {
  id: string;
  slug: string;
  singularName: string;
  pluralName: string;
  icon: string;
  attributes: AttributeDef[];
}

interface RecordRow {
  id: string;
  values: Record<string, unknown>;
}

/** Sends a change. Returns the reason when it was not saved. */
async function send(url: string, method: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.error?.message ?? "The change was not saved. Please try again.";
  } catch {
    return "There is no connection. The change was not saved.";
  }
}

const EMPTY_FILTER: FilterGroup = { operator: "and", conditions: [] };

export function useObjectRecords(slug: string) {
  const [object, setObject] = useState<ObjectData | null>(null);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filter & sort state
  const [filter, setFilter] = useState<FilterGroup>(EMPTY_FILTER);
  const [sorts, setSorts] = useState<SortConfig[]>([]);

  // Track whether filter/sort have active values
  const hasFilter = filter.conditions.length > 0;
  const hasSort = sorts.length > 0;

  // Fetch object definition once per slug change
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/v1/objects/${slug}`);
      if (res.ok && !cancelled) {
        const data = await res.json();
        setObject(data.data);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  // Fetch records when slug, filter, or sorts change
  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      let recData: any;
      if (hasFilter || hasSort) {
        const queryRes = await fetch(`/api/v1/objects/${slug}/records/query`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            limit: 200,
            ...(hasFilter ? { filter } : {}),
            ...(hasSort ? { sorts } : {}),
          }),
        });
        if (queryRes.ok) {
          recData = await queryRes.json();
        }
      } else {
        const recRes = await fetch(`/api/v1/objects/${slug}/records?limit=200`);
        if (recRes.ok) {
          recData = await recRes.json();
        }
      }

      if (recData) {
        setRecords(recData.data.records);
        setTotal(recData.data.pagination.total);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, filter, sorts, hasFilter, hasSort]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const updateRecord = useCallback(
    async (recordId: string, attrSlug: string, value: unknown) => {
      setRecords((prev) =>
        prev.map((r) =>
          r.id === recordId
            ? { ...r, values: { ...r.values, [attrSlug]: value } }
            : r
        )
      );

      setError("");
      const problem = await send(`/api/v1/objects/${slug}/records/${recordId}`, "PATCH", { values: { [attrSlug]: value } });
      if (problem) {
        // Not saved, so show what is really stored
        setError(problem);
        fetchRecords();
      }
    },
    [slug, fetchRecords]
  );

  const createRecord = useCallback(
    async (values: Record<string, unknown>) => {
      const problem = await send(`/api/v1/objects/${slug}/records`, "POST", { values });
      if (problem) throw new Error(problem);
      fetchRecords();
    },
    [slug, fetchRecords]
  );

  // Filter helpers
  const removeFilterCondition = useCallback(
    (index: number) => {
      setFilter((prev) => ({
        ...prev,
        conditions: prev.conditions.filter((_, i) => i !== index),
      }));
    },
    []
  );

  const clearFilters = useCallback(() => {
    setFilter(EMPTY_FILTER);
  }, []);

  const clearSorts = useCallback(() => {
    setSorts([]);
  }, []);

  return {
    object,
    records,
    total,
    loading,
    error,
    fetchData: fetchRecords,
    updateRecord,
    createRecord,
    setRecords,
    // Filter/sort
    filter,
    setFilter,
    sorts,
    setSorts,
    hasFilter,
    hasSort,
    removeFilterCondition,
    clearFilters,
    clearSorts,
  };
}
