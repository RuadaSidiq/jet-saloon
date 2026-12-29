"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LocateFixed } from "lucide-react";

/** Asks the browser for the visitor's location (only when clicked) and re-runs the search sorted by distance. */
export function NearMeButton() {
  const router = useRouter();
  const sp = useSearchParams();
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");
  const active = sp.has("lat");
  const go = () => {
    if (active) {
      const q = new URLSearchParams(sp); q.delete("lat"); q.delete("lng"); q.delete("page");
      router.push(`/search?${q}`); return;
    }
    if (!("geolocation" in navigator)) { setState("denied"); return; }
    setState("busy");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const q = new URLSearchParams(sp);
        // ~1 km precision is enough for sorting and avoids sending an exact position
        q.set("lat", pos.coords.latitude.toFixed(2)); q.set("lng", pos.coords.longitude.toFixed(2)); q.delete("page");
        setState("idle"); router.push(`/search?${q}`);
      },
      () => setState("denied"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={go} className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition ${active ? "border-brand bg-brand text-white" : "border-white/80 bg-white/70 text-ink hover:text-brand"}`}>
        <LocateFixed className="size-4" /> {state === "busy" ? "Finding you…" : active ? "Near me ✓" : "Near me"}
      </button>
      {state === "denied" && <span className="text-xs text-muted">Location unavailable — allow location access or choose a city.</span>}
    </span>
  );
}
