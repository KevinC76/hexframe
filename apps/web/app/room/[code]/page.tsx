"use client";
import { MapPicker } from "@/components/MapPicker";
import { TacticsCard } from "@/components/cards/TacticsCard";
import { ActionDock, CursorHint, useKeyboardControls, WeaponPicker } from "@/components/hud/Controls";
import { CONTENT, PRESET_SQUADS, presetSquad } from "@hexframe/content";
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
  const titles = new Set(units.map((u) => CONTENT.units[u]!.title));
  const traits = new Set(units.flatMap((u) => CONTENT.units[u]!.traits));
  const eligible = Object.values(CONTENT.tactics).filter(
    (c) => (!c.signatureTitle || titles.has(c.signatureTitle)) && (!c.requiredTrait || traits.has(c.requiredTrait)),
  );

  const addUnit = (id: string) => {
    if (units.length >= scenario.squadSize) return;
    if (units.includes(id) && !CONTENT.units[id]!.massProduced) return;
    setUnits([...units, id]);
  };
  const toggleCard = (id: string) => setDeck(deck.includes(id) ? deck.filter((c) => c !== id) : deck.length < 9 ? [...deck, id] : deck);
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
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm opacity-70">Quick presets:</span>
            {(Object.keys(PRESET_SQUADS) as (keyof typeof PRESET_SQUADS)[]).map((k) => (
              <button
                key={k}
                className="btn"
                onClick={() => {
                  const p = presetSquad(k, lobby.options.squadSize);
                  setUnits(p.unitIds);
                  setDeck(p.deck);
                }}
              >
                {k === "accord" ? "Meridian Accord" : "Ashen Dominion"}
              </button>
            ))}
          </div>
          <section className="panel space-y-2 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-bold">
                Squad ({units.length}/{scenario.squadSize})
              </h2>
              <button className="btn" onClick={() => (setUnits([]), setDeck([]))}>
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {units.map((id, i) => (
                <button key={i} className="btn" onClick={() => setUnits(units.filter((_, j) => j !== i))}>
                  {i + 1}. {CONTENT.units[id]!.name} ✕
                </button>
              ))}
            </div>
            <p className="text-xs opacity-60">Order matters: units sharing a Timeline space act in this order.</p>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              {Object.values(CONTENT.units).map((u) => (
                <button key={u.id} className="panel p-3 text-left text-xs hover:ring-1 hover:ring-white/30" onClick={() => addUnit(u.id)}>
                  <div className="text-sm font-black">{u.name}</div>
                  <div className="opacity-70">
                    {u.title} · {u.factionId === "accord" ? "Meridian Accord" : "Ashen Dominion"}
                    {u.massProduced && " · Mass Produced"}
                  </div>
                  <div className="mt-1">
                    HP {u.hp} · VP {u.vp} · TL {u.startTl}
                  </div>
                  {u.weapons.map((w) => (
                    <div key={w.id} className="opacity-80">
                      ▸ {w.name}: TL{w.tlCost} {w.aoe ? "SP" : `R${w.range}`} S{w.strength}
                    </div>
                  ))}
                </button>
              ))}
            </div>
          </section>
          <section className="panel space-y-2 p-4">
            <h2 className="font-bold">Tactics deck ({deck.length}/9)</h2>
            <div className="flex flex-wrap gap-3">
              {eligible.map((c) => (
                <TacticsCard key={c.id} card={c} size="sm" selected={deck.includes(c.id)} onClick={() => toggleCard(c.id)} />
              ))}
            </div>
          </section>
          <div className="flex items-center gap-3">
            <button className="btn btn-primary px-6 py-2" disabled={errors.length > 0} onClick={submit}>
              Lock in squad
            </button>
            <span className="text-xs text-amber-300">{errors[0] ?? msg}</span>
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
