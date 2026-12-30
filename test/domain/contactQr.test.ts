import { describe, expect, it } from "vitest";
import {
  buildContactQrUrl,
  encodeContactQrPayload,
  parseContactQrInput,
} from "../../src/domain/contactQr.ts";

describe("Contact QR Code encoder/decoder", () => {
  it("round-trips UTF-8 contact name, email, inks, and decks with nicknames via share URL", () => {
    const url = buildContactQrUrl("https://lorecounter-lorcanights.maryh-abad.workers.dev", {
      v: 1,
      name: "João Vítor",
      email: "joao@lorcanights.test",
      inks: ["ruby", "amethyst"],
      decks: [
        {
          name: "Ruby/Amethyst Bounce",
          nickname: "Malévola Turbo",
          inks: ["ruby", "amethyst"],
          isDefault: true,
        },
      ],
    });

    expect(url).toContain("?addContact=");

    const parsed = parseContactQrInput(url);
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("João Vítor");
    expect(parsed?.email).toBe("joao@lorcanights.test");
    expect(parsed?.inks).toEqual(["ruby", "amethyst"]);
    expect(parsed?.decks[0]?.nickname).toBe("Malévola Turbo");
  });

  it("parses raw base64url, relative query strings, and raw JSON payloads, and rejects malformed inputs", () => {
    const encoded = encodeContactQrPayload({
      v: 1,
      name: "Clara",
      inks: ["amber", "steel"],
    });
    expect(parseContactQrInput(encoded)?.name).toBe("Clara");
    expect(parseContactQrInput(`/?addContact=${encoded}`)?.name).toBe("Clara");
    expect(parseContactQrInput(`addContact=${encoded}&foo=bar`)?.name).toBe("Clara");
    expect(parseContactQrInput(JSON.stringify({ v: 1, name: "Beto" }))?.name).toBe("Beto");
    expect(parseContactQrInput("{invalid json")).toBeNull();
    expect(parseContactQrInput(JSON.stringify({ v: 99, name: "" }))).toBeNull();
    expect(parseContactQrInput("not-a-valid-qr")).toBeNull();
    expect(parseContactQrInput("")).toBeNull();
  });
});
