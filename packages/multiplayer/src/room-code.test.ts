import { describe, expect, it } from "vitest";
import { buildInviteUrl, formatRoomCode, isValidRoomCode, parseInviteRoomCode, sanitizeRoomCode } from "./room-code.js";

describe("room code helpers", () => {
  it("accepts both 6-digit numeric codes and legacy 8-char alphanumeric codes", () => {
    expect(isValidRoomCode("482910")).toBe(true);
    expect(isValidRoomCode("000123")).toBe(true);
    expect(isValidRoomCode("ABCD2345")).toBe(true);
    expect(isValidRoomCode("12345")).toBe(false);
    expect(isValidRoomCode("ABCD0123")).toBe(false);
  });

  it("sanitizes pasted spaces, hyphens, and full invite URLs", () => {
    expect(sanitizeRoomCode("482-910")).toBe("482910");
    expect(sanitizeRoomCode(" 482 910 ")).toBe("482910");
    expect(sanitizeRoomCode("ab cd 2345")).toBe("ABCD2345");
    expect(sanitizeRoomCode("https://yoootooo.github.io/kami-nihongo-games/?room=482910")).toBe("482910");
  });

  it("formats room codes for easy reading", () => {
    expect(formatRoomCode("482910")).toBe("482 910");
    expect(formatRoomCode("ABCD2345")).toBe("ABCD 2345");
  });

  it("builds and parses invite URLs", () => {
    const invite = buildInviteUrl("482910", "https://yoootooo.github.io/kami-nihongo-games/#top");
    expect(invite).toBe("https://yoootooo.github.io/kami-nihongo-games/?room=482910");
    expect(parseInviteRoomCode("?room=482910")).toBe("482910");
    expect(parseInviteRoomCode("?room=ABCD2345")).toBe("ABCD2345");
    expect(parseInviteRoomCode("?room=invalid")).toBe("");
  });
});
