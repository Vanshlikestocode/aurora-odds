"use client";

import { LocateFixed, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Place } from "./Globe";
import { searchPlaces } from "@/lib/places";

/** Town search (Open-Meteo geocoding) as an accessible combobox, plus "use my location". */
export function PlaceSearch({ onPlace }: { onPlace: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [msg, setMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(q.trim(), ac.signal)
        .then((r) => { setResults(r); setOpen(true); setActive(r.length ? 0 : -1); setMsg(r.length ? null : `No place called “${q.trim()}” found.`); })
        .catch((e) => { if (e.name !== "AbortError") setMsg("Place search is not answering. Try again, or use your location."); });
    }, 250);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q]);

  useEffect(() => {
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  const choose = (p: Place) => { onPlace(p); setQ(""); setResults([]); setOpen(false); setMsg(null); };

  const locate = () => {
    if (!navigator.geolocation) { setMsg("This browser cannot share a location. Type a town instead."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); choose({ name: "Your location", lat: pos.coords.latitude, lon: pos.coords.longitude }); },
      () => { setLocating(false); setMsg("Location was not shared. Type a town instead."); },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  };

  return (
    <div ref={box} className="relative flex w-full flex-col gap-2 sm:w-auto">
      <div className="flex gap-2">
        <label className="glass flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-chip)] px-3 sm:w-72 sm:flex-none">
          <Search aria-hidden className="size-4 shrink-0 text-muted" />
          <span className="sr-only">Search a town</span>
          <input
            role="combobox"
            aria-expanded={open && results.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
            aria-autocomplete="list"
            value={q}
            onChange={(e) => { setQ(e.target.value); if (e.target.value.trim().length < 2) { setResults([]); setOpen(false); } }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === "Enter" && results[active]) { e.preventDefault(); choose(results[active]); }
              else if (e.key === "Escape") setOpen(false);
            }}
            placeholder="Search a town"
            className="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-muted focus:outline-none"
          />
        </label>
        <button
          type="button"
          onClick={locate}
          className="glass flex h-11 shrink-0 items-center gap-2 rounded-[var(--radius-chip)] px-3 text-sm text-fg transition-colors duration-[var(--dur-fast)] hover:border-edge disabled:opacity-60"
          disabled={locating}
        >
          <LocateFixed aria-hidden className="size-4 text-you" />
          <span>{locating ? "Locating…" : "Use my location"}</span>
        </button>
      </div>
      {open && results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute top-12 z-30 w-full overflow-hidden rounded-[var(--radius-chip)] border border-line bg-surface sm:w-72">
          {results.map((r, i) => (
            <li
              key={`${r.lat},${r.lon}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => { e.preventDefault(); choose(r); }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-raised text-fg" : "text-muted"}`}
            >
              {r.name}
            </li>
          ))}
        </ul>
      )}
      <p aria-live="polite" className="text-sm text-you empty:hidden">{msg}</p>
    </div>
  );
}
