import { CONTENT } from "@hexframe/content";
import type { GameEvent, GameState } from "@hexframe/engine";

export function pieceName(s: GameState | null, id: unknown): string {
  if (typeof id !== "string") return "?";
  const u = s?.units[id];
  if (u) return `${CONTENT.units[u.defId]?.name ?? id} (${u.side})`;
  if (id.startsWith("G")) return `Garrison ${id}`;
  return id;
}

/** Human-readable line for the battle log. */
export function describeEvent(s: GameState | null, e: GameEvent): string | null {
  const n = (id: unknown) => pieceName(s, id);
  switch (e.t) {
    case "GAME_STARTED":
      return `Battle begins — ${e.first} acts first.`;
    case "ROLL_OFF":
      return `Roll-off: RED ${e.red} vs BLUE ${e.blue}.`;
    case "ACTIVATION_STARTED":
      return `▶ ${n(e.unitId)} activates (round ${((Number(e.tick) - 1) % 10) + 1}).`;
    case "DEPLOYED":
      return `${n(e.unitId)} deploys from its Base.`;
    case "DEPLOY_BLOCKED":
      return `${n(e.unitId)} cannot deploy and Energizes in Reserve.`;
    case "MOVED":
      return `${n(e.unitId)} ${String(e.kind).toLowerCase()}s.`;
    case "ENERGIZED":
      return `${n(e.unitId)} Energizes (⚡${e.energy}).`;
    case "RESCUED":
      return `${n(e.unitId)} rescues a Garrison.`;
    case "ATTACK_DECLARED":
      return `${n(e.attackerId)} attacks ${(e.targetIds as string[]).map(n).join(", ")} with ${e.weaponName} (TL ${e.tl}).`;
    case "DICE_ROLLED":
      return `Rolled ${(e.dice as number[]).join(" · ")}.`;
    case "CRITICAL":
      return `Critical hit!`;
    case "DAMAGE":
      return `${n(e.unitId)} takes ${e.amount} damage${Number(e.prevented) ? ` (${e.prevented} blocked by Shields)` : ""}.`;
    case "UNIT_DEFEATED":
      return `💥 ${n(e.unitId)} is defeated!`;
    case "GARRISON_DEFEATED":
      return `💥 A ${e.by === "RED" ? "BLUE" : "RED"} Garrison is destroyed.`;
    case "VP":
      return `+${e.amount} VP to ${e.side} (${e.reason}).`;
    case "STATUS":
      return `${n(e.unitId)} is ${String(e.status).toLowerCase()}ed.`;
    case "COLLECTED":
      return `${n(e.unitId)} collects ${String(e.kind).toLowerCase()}.`;
    case "OBJECTIVE_CAPTURED":
      return `${e.side} captures ${e.objectiveId}.`;
    case "OBJECTIVE_PICKED_UP":
      return `${n(e.unitId)} picks up ${e.objectiveId}.`;
    case "OBJECTIVE_DROPPED":
      return `${n(e.unitId)} drops ${e.objectiveId}.`;
    case "OBJECTIVE_DELIVERED":
      return `📦 ${n(e.unitId)} delivers ${e.objectiveId} to base!`;
    case "OBJECTIVE_NEUTRALISED":
      return `${e.objectiveId} returns to neutral.`;
    case "TACTICS_PLAYED":
      return `${e.side} plays “${CONTENT.tactics[e.cardId as string]?.name}”.`;
    case "RESPONSE_USED":
      return `${e.side} responds with “${e.name}”.`;
    case "COMMAND_USED":
      return `${n(e.unitId)} uses a Command ability.`;
    case "COLLISION":
      return `${n(e.unitId)} collides!`;
    case "FORCED_MOVED":
      return `${n(e.unitId)} is ${String(e.mode).toLowerCase()}ed.`;
    case "PHASE_ENDED":
      return `— Phase ${e.phase} ends —`;
    case "SURRENDERED":
      return `🏳 ${e.side} surrenders.`;
    case "GAME_ENDED":
      return `🏁 ${e.winner} wins!`;
    default:
      return null;
  }
}
