"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPicker } from "@/components/MapPicker";
import { emitAck, saveToken } from "@/lib/socket";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [map, setMap] = useState("three-beacons");

  async function create() {
    setBusy(true);
    const res = await emitAck("room:create", { displayName: name, scenarioId: map });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    saveToken(res.code as string, res.playerToken as string);
    router.push(`/room/${res.code}`);
  }
  async function join() {
    setBusy(true);
    const c = code.trim().toUpperCase();
    const res = await emitAck("room:join", { code: c, displayName: name });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    saveToken(c, res.playerToken as string);
    router.push(`/room/${c}`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 p-6">
      <div className="text-center">
        <h1 className="text-6xl font-black tracking-[0.2em]">HEXFRAME</h1>
        <p className="mt-2 opacity-70">Tactical mech skirmish on a hex battlefield. Two players, one timeline, three battlefields.</p>
      </div>
      <div className="panel w-full max-w-2xl space-y-4 p-6">
        <label className="block text-sm">
          Callsign
          <input
            className="mt-1 w-full rounded-md bg-black/40 px-3 py-2 outline-none ring-1 ring-white/10 focus:ring-blue-400"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Nova"
          />
        </label>
        <div className="text-sm">Battlefield (you can still change it in the lobby)</div>
        <MapPicker value={map} onPick={setMap} />
        <button className="btn btn-primary w-full py-2" disabled={!name.trim() || busy} onClick={create}>
          Create room
        </button>
        <div className="flex gap-2">
          <input
            className="w-full rounded-md bg-black/40 px-3 py-2 font-mono uppercase outline-none ring-1 ring-white/10 focus:ring-blue-400"
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ROOM CODE"
          />
          <button className="btn" disabled={!name.trim() || code.trim().length !== 6 || busy} onClick={join}>
            Join
          </button>
        </div>
        {error && <div className="text-sm text-red-300">{error}</div>}
        <p className="text-xs opacity-50">No account needed. Your seat is remembered in this browser only.</p>
      </div>
      <nav className="flex gap-4 text-sm opacity-80">
        <a className="underline" href="/rules">
          How to play
        </a>
        <a className="underline" href="/codex">
          Unit & card codex
        </a>
      </nav>
    </main>
  );
}
