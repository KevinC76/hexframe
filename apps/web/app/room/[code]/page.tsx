"use client";
import { MapPicker } from "@/components/MapPicker";
import { cardLock, DeckBuilder, DECK_SIZE } from "@/components/hangar/DeckBuilder";
import { Hangar } from "@/components/hangar/Hangar";
import { ActionDock, CursorHint, useKeyboardControls, WeaponPicker } from "@/components/hud/Controls";
import { CONTENT } from "@hexframe/content";
import { MatchSettings } from "@/components/MatchSettings";
import { MODE_INFO, validateSquad, type GameEvent, type GameState, type MatchOptions, type Side } from "@hexframe/engine";
import dynamic from "next/dynamic";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { ActivePanel, BattleLog, DiceTray, ErrorToast, GameOver, Hand, PendingPrompt, TerrainChip, TimelineTrack, TopBar, TurnBanner } from "@/components/hud/Hud";
import { installDevtools } from "@/lib/devtools";
import { emitAck, getSocket, loadToken } from "@/lib/socket";
import { useGame, type LobbyView } from "@/lib/store";

const Board = dynamic(() => import("@/components/three/Board"), { ssr: false });

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const lobby = useGame((x) => x.lobby);
  const state = useGame((x) => x.state);
  const setUpdate = useGame((x) => x.setUpdate);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();
    const token = loadToken(code);
    if (!token) {
      setProblem("This browser has no seat in this room. Join it from the home page.");
      return;
    }
    const resume = async () => {
      const res = await emitAck("room:resume", { code, playerToken: token });
      if (!res.ok) setProblem(res.error);
    };
    const onUpdate = (u: { lobby: LobbyView; you: Side; state: GameState | null; events: GameEvent[] }) => setUpdate(u);
    socket.on("room:update", onUpdate);
    socket.on("connect", resume);
    if (socket.connected) void resume();
    return () => {
      socket.off("room:update", onUpdate);
      socket.off("connect", resume);
    };
  }, [code, setUpdate]);

  if (problem)
    return (
      <main className="flex min-h-screen items-center justify-center">
        <div className="panel space-y-3 p-6 text-center">
          <div>{problem}</div>
          <a className="btn btn-primary inline-block" href="/">
            Home
          </a>
        </div>
      </main>
    );
  if (!lobby) return <main className="flex min-h-screen items-center justify-center opacity-70">Connecting…</main>;
  if (!state) return <Lobby lobby={lobby} />;
  return <Match state={state} />;
}

function Lobby({ lobby }: { lobby: LobbyView }) {
  const you = useGame((x) => x.you)!;
  const scenario = { ...CONTENT.scenarios[lobby.scenarioId]!, squadSize: lobby.options.squadSize };
  const locked = lobby.squadsReady.RED || lobby.squadsReady.BLUE;
  const [units, setUnits] = useState<string[]>([]);
  const [deck, setDeck] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const submitted = lobby.squadsReady[you];
  const errors = useMemo(() => validateSquad(CONTENT, scenario, { unitIds: units, deck }), [units, deck, scenario]);
  // Changing the squad drops cards it no longer allows (signature / trait cards).
  const updateUnits = (next: string[]) => {
    setUnits(next);
    setDeck(deck.filter((id) => !cardLock(CONTENT.tactics[id]!, next)));
  };
  const pickMap = async (scenarioId: string) => {
    if (scenarioId === lobby.scenarioId) return;
    const res = await emitAck("room:setScenario", { scenarioId });
    setMsg(res.ok ? null : res.error);
  };
  // Latest options including clicks the server hasn't echoed back yet.
  const optionsRef = useRef(lobby.options);
  useEffect(() => {
    optionsRef.current = lobby.options;
  }, [lobby.options]);
  const setOptions = async (patch: Partial<MatchOptions>) => {
    const options = { ...optionsRef.current, ...patch };
    optionsRef.current = options;
    const res = await emitAck("room:setOptions", options);
    setMsg(res.ok ? null : res.error);
    if (res.ok && units.length > options.squadSize) setUnits(units.slice(0, options.squadSize));
  };
  const submit = async () => {
    const res = await emitAck("squad:submit", { unitIds: units, deck });
    setMsg(res.ok ? null : res.error);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="panel flex flex-wrap items-center gap-6 p-4">
        <div>
          <div className="text-xs uppercase opacity-60">Room code — share it with your opponent</div>
          <div className="font-mono text-4xl font-black tracking-[0.3em]">{lobby.code}</div>
        </div>
        {(["RED", "BLUE"] as const).map((side) => (
          <div key={side} className={side === "RED" ? "text-[var(--red)]" : "text-[var(--blue)]"}>
            <div className="text-xs uppercase opacity-70">{side}</div>
            <div className="font-bold">
              {lobby.seats[side]?.name ?? "waiting…"} {side === you && "(you)"}
            </div>
            <div className="text-xs opacity-70">{lobby.squadsReady[side] ? "squad ready ✓" : "building squad"}</div>
          </div>
        ))}
      </div>

      <div className="panel space-y-2 p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">Battlefield: {scenario.name}</h2>
          <span className="text-xs opacity-60">
            {you === "RED"
              ? lobby.squadsReady.RED || lobby.squadsReady.BLUE
                ? "Map locked: a squad is ready."
                : "You created this room: pick the map."
              : "The room creator picks the map."}
          </span>
        </div>
        <MapPicker
          compact
          value={lobby.scenarioId}
          onPick={you === "RED" && !lobby.squadsReady.RED && !lobby.squadsReady.BLUE ? pickMap : undefined}
        />
        <p className="text-xs opacity-70">{scenario.description}</p>
      </div>

      <div className="panel space-y-2 p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">
            Match: {lobby.options.squadSize}v{lobby.options.squadSize} · {MODE_INFO[lobby.options.mode].label}
          </h2>
          <span className="text-xs opacity-60">
            {you === "RED" ? (locked ? "Settings locked: a squad is ready." : "You set the rules for this match.") : "The room creator sets the rules."}
          </span>
        </div>
        <MatchSettings value={lobby.options} onChange={you === "RED" && !locked ? setOptions : undefined} />
      </div>

      {submitted ? (
        <div className="panel p-6 text-center">Squad locked in. Waiting for the opponent…</div>
      ) : (
        <>
          <Hangar units={units} setUnits={updateUnits} setDeck={setDeck} size={scenario.squadSize} />
          <DeckBuilder units={units} deck={deck} setDeck={setDeck} />
          <div className="panel sticky bottom-3 z-10 flex items-center gap-3 p-3 shadow-2xl">
            <div className="text-sm">
              <b>{units.length}</b>/{scenario.squadSize} units · <b>{deck.length}</b>/{DECK_SIZE} cards
            </div>
            <span className={`text-xs ${errors.length ? "text-amber-300" : "text-emerald-300"}`}>{msg ?? errors[0] ?? "Ready to deploy."}</span>
            <button className="btn btn-primary ml-auto px-6 py-2" disabled={errors.length > 0} onClick={submit}>
              Lock in squad
            </button>
          </div>
        </>
      )}
    </main>
  );
}

function Match({ state }: { state: GameState }) {
  useKeyboardControls();
  useEffect(() => installDevtools(), []);
  return (
    <main className="fixed inset-0 overflow-clip">
      <div className="absolute inset-0">
        <Board />
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-2 overflow-clip p-3 [&>*]:pointer-events-auto">
        <TopBar />
        <div className="flex items-start gap-2">
          <TimelineTrack />
          <TurnBanner />
          <TerrainChip />
          <ErrorToast />
        </div>
        <div className="flex flex-1 items-start justify-between gap-2 overflow-hidden [&>*]:pointer-events-auto" style={{ pointerEvents: "none" }}>
          <div className="space-y-2">
            <DiceTray />
            <PendingPrompt />
          </div>
          <div className="max-h-full space-y-2 overflow-y-auto">
            <ActivePanel />
          </div>
        </div>
        <ActionDock />
        <Hand />
      </div>
      <div className="absolute bottom-3 right-3 z-20">
        <BattleLog />
      </div>
      <WeaponPicker />
      <CursorHint />
      <GameOver s={state} />
    </main>
  );
}
