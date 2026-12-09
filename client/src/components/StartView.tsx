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
  const name = people.find((p) => p.id === personId)?.name ?? personId;
  return (
    <div className="start">
      <p className="eyebrow">New window</p>
      <h1>{name} has not been anywhere yet</h1>
      <p>Type an address above, search for something written on a page, or begin with one of these.</p>
      <ul className="start-list">
        {(sites ?? []).map((s) => (
          <li key={s.address}>
            <button type="button" className="link" onClick={() => onOpen(s.address)}>
              {s.title}
            </button>
            <span className="start-address">{s.address}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
