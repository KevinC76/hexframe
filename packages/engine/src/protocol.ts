import { z } from "zod";

/** Zod schemas for every client → server message. Never trust unvalidated input. */
const hex = z.object({ q: z.number().int().min(-50).max(50), r: z.number().int().min(-50).max(50) });
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_\-]+$/);

export const CommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ADVANCE"), to: hex }),
  z.object({ type: z.literal("DASH"), to: hex }),
  z.object({ type: z.literal("ENERGIZE") }),
  z.object({ type: z.literal("RESCUE"), garrisonId: id }),
  z.object({
    type: z.literal("ATTACK"),
    weaponId: id.optional(),
    abilityId: id.optional(),
    cardId: id.optional(),
    targetIds: z.array(id).max(12).optional(),
    aoeRotation: z.number().int().min(0).max(5).optional(),
  }),
  z.object({ type: z.literal("USE_COMMAND"), abilityId: id, moveTo: hex.optional() }),
  z.object({ type: z.literal("PLAY_TACTICS"), cardId: id, moveTo: hex.optional() }),
  z.object({ type: z.literal("RESPOND"), sourceUnitId: id, abilityId: id.optional(), cardId: id.optional() }),
  z.object({ type: z.literal("PASS") }),
  z.object({ type: z.literal("SURRENDER") }),
  z.object({ type: z.literal("FORCED_MOVE"), path: z.array(hex).max(10) }),
  z.object({ type: z.literal("END_ACTIVATION") }),
]);

export const RoomCodeSchema = z.string().regex(/^[A-HJ-NP-Z2-9]{6}$/);
export const PlayerTokenSchema = z.string().uuid();
export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[\p{L}\p{N} _\-]+$/u);

export const SquadSchema = z.object({
  unitIds: z.array(id).min(1).max(5),
  deck: z.array(id).min(1).max(15),
});

export const MatchOptionsSchema = z.object({
  squadSize: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  mode: z.enum(["CONTROL", "PRIORITY", "SALVAGE"]),
  layout: z.enum(["FIXED", "RANDOM"]),
  terrain: z.enum(["FIXED", "RANDOM"]).optional(),
});

export const ClientMessage = {
  createRoom: z.object({ displayName: DisplayNameSchema, scenarioId: id }),
  joinRoom: z.object({ code: RoomCodeSchema, displayName: DisplayNameSchema }),
  resume: z.object({ code: RoomCodeSchema, playerToken: PlayerTokenSchema }),
  setScenario: z.object({ scenarioId: id }),
  setOptions: MatchOptionsSchema,
  submitSquad: SquadSchema,
  command: CommandSchema,
};
