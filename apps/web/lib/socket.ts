"use client";
import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(process.env.NEXT_PUBLIC_SERVER_URL ?? "http://localhost:4000", {
      transports: ["websocket"],
      autoConnect: true,
    });
  }
  return socket;
}

export type AckResult = { ok: true; [k: string]: unknown } | { ok: false; error: string };

export function emitAck(event: string, payload: unknown): Promise<AckResult> {
  return new Promise((resolve) => {
    getSocket()
      .timeout(8000)
      .emit(event, payload, (err: Error | null, res: AckResult) => {
        resolve(err ? { ok: false, error: "Server did not respond." } : res);
      });
  });
}

const tokenKey = (code: string) => `hexframe:${code}`;
export const saveToken = (code: string, token: string) => localStorage.setItem(tokenKey(code), token);
export const loadToken = (code: string) => localStorage.getItem(tokenKey(code));
