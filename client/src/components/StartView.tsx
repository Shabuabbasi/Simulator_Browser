"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Person, SiteSummary } from "@/lib/types";

interface Props {
  people: Person[];
  personId: string;
  onOpen: (address: string) => void;
}

/** Shown before anyone has gone anywhere: somewhere to start. */
export function StartView({ people, personId, onOpen }: Props) {
  const [sites, setSites] = useState<SiteSummary[] | null>(null);
  useEffect(() => {
    api.sites().then(setSites).catch(() => setSites([]));
  }, []);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  return (
    <div className="start">
      <h1>{nameOf(personId)} has not been anywhere yet</h1>
      <p>Type an address above, search for a word written on a page, or begin with one of these sites.</p>
      <ul className="start-list">
        {(sites ?? []).map((s) => (
          <li key={s.address}>
            <button type="button" className="start-row" onClick={() => onOpen(s.address)}>
              <span className="start-main">
                <span className="start-title">{s.title}</span>
                <span className="start-address">{s.address}</span>
              </span>
              <span className="start-by">{nameOf(s.authorId)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
