import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { IntegrationError } from "../http";
import { extractNextData, parseOleAgenda } from "./ole-parser";
import { estimatedEnd, SPORT_DURATION_MIN, statusBySchedule } from "./schedule";

// Respuesta real de https://www.ole.com.ar/agenda-deportiva (29/11/2026), recortada:
// 6 eventos reales + un ítem sin fecha + un duplicado.
const html = readFileSync(join(__dirname, "__fixtures__", "ole-agenda.html"), "utf8");
const NOW = new Date("2026-11-29T15:00:00.000Z"); // 12:00 en Argentina

const events = parseOleAgenda(html, NOW);
const byId = (id: string) => {
  const e = events.find((x) => x.externalId === id);
  assert.ok(e, `falta el evento ${id}`);
  return e;
};

describe("parseOleAgenda", () => {
  it("saltea ítems sin fecha y duplicados", () => {
    assert.equal(events.length, 6);
    assert.equal(events.filter((e) => e.externalId === "d7zUEL6Lf").length, 1);
    assert.ok(!events.some((e) => e.externalId === "sinFecha01"));
  });

  it("parsea un partido con datos de Opta", () => {
    const e = byId("d7zUEL6Lf");
    assert.equal(e.source, "OLE");
    assert.equal(e.title, "Udinese vs Fiorentina"); // sin el espacio final que trae Olé
    assert.equal(e.sportSlug, "futbol");
    assert.equal(e.sportName, "Fútbol");
    assert.equal(e.competition, "Serie A");
    assert.equal(e.homeName, "Udinese");
    assert.equal(e.awayName, "Fiorentina");
    assert.equal(e.awayExternalId, "125");
    assert.deepEqual(e.channels, [{ slug: "disney-premium", name: "Disney + Premium" }]);
  });

  it("usa la hora UTC de startDate", () => {
    const e = byId("d7zUEL6Lf");
    assert.equal(e.startsAt.toISOString(), "2026-11-29T11:30:00.000Z"); // 08:30 en Argentina
  });

  it("conserva todos los canales en orden", () => {
    assert.deepEqual(
      byId("cAGYZlMqS").channels.map((c) => c.slug),
      ["espn-2", "dgo", "disney-premium"],
    );
    assert.deepEqual(
      byId("Wsk_nLfyc").channels.map((c) => c.slug),
      ["disney-premium", "espn"],
    );
  });

  it("sin Opta, saca los equipos del título (con 'vs.')", () => {
    const e = byId("cAGYZlMqS");
    assert.equal(e.homeName, "Coventry");
    assert.equal(e.awayName, "Ipswich");
    assert.equal(e.homeExternalId, null);
  });

  it("toma el deporte de la sección cuando no hay Opta", () => {
    const voley = byId("c_8Qag92f");
    assert.equal(voley.sportSlug, "voley");
    assert.equal(voley.sportName, "Vóley");
    assert.equal(voley.competition, "Liga de Voleibol Argentina");

    const f1 = byId("IyiGnpSJ3");
    assert.equal(f1.sportSlug, "automovilismo");
    assert.equal(f1.competition, "Fórmula 1");
    assert.equal(f1.homeName, null); // "Gran Premio de Qatar" no es un partido
    assert.equal(f1.awayName, null);
  });

  it("estima el fin según el deporte y calcula el estado con `now`", () => {
    const udinese = byId("d7zUEL6Lf"); // 11:30Z + 120' = 13:30Z → terminado a las 15:00Z
    assert.equal(udinese.endsAt?.toISOString(), "2026-11-29T13:30:00.000Z");
    assert.equal(udinese.status, "FINISHED");

    const voley = byId("c_8Qag92f"); // 14:00Z + 120' → en vivo a las 15:00Z
    assert.equal(voley.status, "LIVE");

    assert.equal(byId("cAGYZlMqS").status, "SCHEDULED");
  });
});

describe("errores de formato", () => {
  it("falla con PARSE si no hay __NEXT_DATA__", () => {
    assert.throws(
      () => parseOleAgenda("<html><body>sin datos</body></html>"),
      (err: unknown) => err instanceof IntegrationError && err.kind === "PARSE",
    );
  });

  it("falla con PARSE si __NEXT_DATA__ no es JSON", () => {
    assert.throws(
      () => extractNextData('<script id="__NEXT_DATA__" type="application/json">{roto</script>'),
      (err: unknown) => err instanceof IntegrationError && err.kind === "PARSE",
    );
  });

  it("falla con PARSE si cambia la estructura y no hay matchConfig.content", () => {
    const otro = '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}}}</script>';
    assert.throws(
      () => parseOleAgenda(otro),
      (err: unknown) => err instanceof IntegrationError && err.kind === "PARSE",
    );
  });
});

describe("statusBySchedule", () => {
  const start = new Date("2026-11-29T20:00:00.000Z");
  const end = estimatedEnd(start, "futbol");

  it("usa la duración configurada por deporte y un valor por defecto", () => {
    assert.equal(end.getTime() - start.getTime(), SPORT_DURATION_MIN.futbol * 60_000);
    assert.equal(estimatedEnd(start, "deporte-desconocido").getTime() - start.getTime(), 150 * 60_000);
  });

  it("respeta los bordes: en vivo justo al empezar, finalizado justo al terminar", () => {
    assert.equal(statusBySchedule(start, end, new Date(start.getTime() - 1)), "SCHEDULED");
    assert.equal(statusBySchedule(start, end, start), "LIVE");
    assert.equal(statusBySchedule(start, end, new Date(end.getTime() - 1)), "LIVE");
    assert.equal(statusBySchedule(start, end, end), "FINISHED");
  });
});
