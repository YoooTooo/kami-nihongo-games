import { describe, expect, it } from "vitest";
import { encodeQrMatrix, formatBitsForLevelM, renderQrSvg, versionInfoBits } from "./qr.js";

describe("QR code encoder", () => {
  it("computes ISO/IEC 18004 format and version BCH bits accurately", () => {
    // ISO/IEC 18004 Annex C (EC Level M = 00)
    expect(formatBitsForLevelM(0)).toBe(0x5412);
    expect(formatBitsForLevelM(1)).toBe(0x5125);
    expect(formatBitsForLevelM(2)).toBe(0x5e7c);
    expect(formatBitsForLevelM(3)).toBe(0x5b4b);
    // ISO/IEC 18004 Annex D (Version information)
    expect(versionInfoBits(7)).toBe(0x07c94);
    expect(versionInfoBits(8)).toBe(0x085bc);
    expect(versionInfoBits(9)).toBe(0x09a99);
    expect(versionInfoBits(10)).toBe(0x0a4d3);
  });

  it("encodes short and full GitHub Pages invite URLs with valid finder and timing patterns", () => {
    const shortQr = encodeQrMatrix("https://kamixnihongo.com/?room=482910");
    expect(shortQr.version).toBe(3);
    expect(shortQr.size).toBe(29);

    const longUrl = "https://yoootooo.github.io/kami-nihongo-games/apps/one-question-one-kill/dist/index.html?room=482910";
    const qr = encodeQrMatrix(longUrl);
    expect(qr.version).toBeGreaterThanOrEqual(6);
    expect(qr.size).toBe(21 + (qr.version - 1) * 4);
    expect(qr.modules.length).toBe(qr.size * qr.size);

    const at = (r: number, c: number) => qr.modules[r * qr.size + c];
    // Top-left 7x7 finder outer border + center 3x3
    expect(at(0, 0)).toBe(1);
    expect(at(0, 6)).toBe(1);
    expect(at(1, 1)).toBe(0);
    expect(at(3, 3)).toBe(1);
    // Always-dark module at (size - 8, 8)
    expect(at(qr.size - 8, 8)).toBe(1);
    // Timing pattern alternates
    expect(at(6, 8)).toBe(1);
    expect(at(6, 9)).toBe(0);
    expect(at(6, 10)).toBe(1);
  });

  it("renders crisp SVG markup with a quiet zone", () => {
    const svg = renderQrSvg("https://kamixnihongo.com/?room=482910", { label: "Invite QR" });
    expect(svg).toContain('viewBox="0 0 37 37"');
    expect(svg).toContain('aria-label="Invite QR"');
    expect(svg).toContain("<path d=");
  });
});
