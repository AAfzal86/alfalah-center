// Tests for the NizamOS prayer reader: run with `npm test`.
// Synthetic data only (no network): a widget page built the way NizamOS
// sends it, inside Next.js flight chunks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cdnSeconds, parsePrayerPage } from "./prayer.ts";

const day = (date, times, iqamah) =>
  ["fajr", "dhuhr", "asr", "maghrib", "isha"].map((prayer, i) => ({
    prayer,
    adhanTime: times[i],
    iqamahTime: iqamah?.[i] ?? null,
    adhanAt: `${date}T${times[i].padStart(5, "0")}:00-06:00`,
    iqamahAt: iqamah?.[i] ? `${date}T${iqamah[i].padStart(5, "0")}:00-06:00` : null,
  }));

function widgetPage(payload) {
  const flight = `0:["$","div",null,{"initialPayload":${JSON.stringify(payload)}}]`;
  // NizamOS splits the flight data over several push() calls.
  const half = Math.floor(flight.length / 2);
  const push = (s) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
  return `<html><body>${push(flight.slice(0, half))}${push(flight.slice(half))}</body></html>`;
}

const payload = (iqamahFajr = "7:00") => ({
  organizationName: "Test Mosque",
  timezone: "America/Edmonton",
  localDate: "2026-12-15",
  today: day("2026-12-15", ["6:45", "12:15", "14:00", "16:20", "18:00"], [iqamahFajr, "13:00", "14:30", "16:25", "19:00"]),
  tomorrow: day("2026-12-16", ["6:46", "12:15", "14:00", "16:20", "18:00"], ["7:00", "13:00", "14:30", "16:25", "19:00"]),
  sunriseSunset: {
    today: { sunriseTime: "8:45", sunsetTime: "16:15" },
    tomorrow: { sunriseTime: "8:46", sunsetTime: "16:15" },
  },
  jumuahDate: "2026-12-18",
  jumuah: [{ label: "Jumu'ah", khutbahTime: "13:00", iqamahTime: "13:30" }],
});

// 2026-12-15 20:00 in Edmonton (UTC-6) and 00:05 the next day.
const evening = new Date("2026-12-16T02:00:00Z");
const afterMidnight = new Date("2026-12-16T06:05:00Z");

test("reads today's prayers and Iqamah times exactly as NizamOS sends them", () => {
  const r = parsePrayerPage(widgetPage(payload()), evening, evening.toISOString());
  assert.equal(r.ok, true);
  assert.equal(r.date, "2026-12-15");
  assert.deepEqual(r.today.map((p) => p.adhanTime), ["6:45", "12:15", "14:00", "16:20", "18:00"]);
  assert.deepEqual(r.today.map((p) => p.iqamahTime), ["7:00", "13:00", "14:30", "16:25", "19:00"]);
  assert.equal(r.tomorrowDate, "2026-12-16");
  assert.equal(r.jumuah[0].iqamahTime, "13:30");
});

test("a changed Iqamah time in NizamOS comes through unchanged", () => {
  const r = parsePrayerPage(widgetPage(payload("7:15")), evening, evening.toISOString());
  assert.equal(r.ok && r.today[0].iqamahTime, "7:15");
});

test("a page read before midnight gives the new day's times after midnight", () => {
  const r = parsePrayerPage(widgetPage(payload()), afterMidnight, evening.toISOString());
  assert.equal(r.ok, true);
  assert.equal(r.date, "2026-12-16");
  assert.equal(r.today[0].adhanTime, "6:46");
  assert.equal(r.sunrise, "8:46");
});

test("a page two days old is refused rather than shown", () => {
  const twoDaysLater = new Date("2026-12-17T18:00:00Z");
  const r = parsePrayerPage(widgetPage(payload()), twoDaysLater, evening.toISOString());
  assert.equal(r.ok, false);
});

test("another time zone or a page without data is refused", () => {
  assert.equal(parsePrayerPage(widgetPage({ ...payload(), timezone: "America/Toronto" }), evening, "").ok, false);
  assert.equal(parsePrayerPage("<html>maintenance</html>", evening, "").ok, false);
});

test("the CDN keeps an answer only for what is left of the 10 minutes", () => {
  assert.equal(cdnSeconds(evening.toISOString(), evening), 600);
  assert.equal(cdnSeconds(new Date(evening.getTime() - 240_000).toISOString(), evening), 360);
  assert.equal(cdnSeconds(new Date(evening.getTime() - 600_000).toISOString(), evening), 0);
  assert.equal(cdnSeconds("not a date", evening), 0);
});

test("the CDN never keeps an answer past Edmonton midnight", () => {
  const twoMinutesToMidnight = new Date("2026-12-16T05:58:00Z"); // 23:58 in Edmonton
  assert.equal(cdnSeconds(twoMinutesToMidnight.toISOString(), twoMinutesToMidnight), 120);
  const threeSecondsToMidnight = new Date("2026-12-16T05:59:57Z");
  assert.equal(cdnSeconds(threeSecondsToMidnight.toISOString(), threeSecondsToMidnight), 0);
});
