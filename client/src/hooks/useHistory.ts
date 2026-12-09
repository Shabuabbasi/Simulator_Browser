"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Visit } from "@/lib/types";

/**
 * A person's history, newest first, loaded a page at a time. Reloads from the
 * top whenever `refreshKey` changes while the panel is open.
 */
export function useHistory(personId: string | null, enabled: boolean, refreshKey: string) {
  const [items, setItems] = useState<Visit[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = useRef(0);
  const lastPerson = useRef<string | null>(null);

  useEffect(() => {
    if (lastPerson.current !== personId) {
      lastPerson.current = personId;
      token.current++;
      setItems([]);
      setCursor(null);
    }
    if (!personId || !enabled) return;
    const mine = ++token.current;
    setLoading(true);
    setError(null);
    api
      .history(personId)
      .then((page) => {
        if (mine !== token.current) return;
        setItems(page.items);
        setCursor(page.nextCursor);
      })
      .catch((e: unknown) => {
        if (mine === token.current) setError(e instanceof Error ? e.message : "Could not load history");
      })
      .finally(() => {
        if (mine === token.current) setLoading(false);
      });
  }, [personId, enabled, refreshKey]);

  const loadMore = useCallback(() => {
    if (!personId || !cursor || loading) return;
    const mine = ++token.current;
    setLoading(true);
    api
      .history(personId, cursor)
      .then((page) => {
        if (mine !== token.current) return;
        setItems((prev) => [...prev, ...page.items]);
        setCursor(page.nextCursor);
      })
      .catch((e: unknown) => {
        if (mine === token.current) setError(e instanceof Error ? e.message : "Could not load history");
      })
      .finally(() => {
        if (mine === token.current) setLoading(false);
      });
  }, [personId, cursor, loading]);

  return { items, loading, error, hasMore: cursor !== null, loadMore };
}

