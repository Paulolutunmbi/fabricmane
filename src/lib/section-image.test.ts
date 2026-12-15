import { test } from "node:test";
import assert from "node:assert/strict";
import { lagosDay, pickSectionImage, previousDay, secondsToLagosMidnight } from "./section-image";
import { eligibleSectionIds } from "./section-eligible";

const ids = ["FB-000101", "FB-000102", "FB-000103", "FB-000104", "FB-000105"];

test("same day gives the same pick", () => {
  assert.equal(pickSectionImage(ids, "lace", "2026-12-15"), pickSectionImage([...ids].reverse(), "lace", "2026-12-15"));
});

test("the next day gives a different pick (every day for a year, sections of 2 to 5)", () => {
  for (let n = 2; n <= ids.length; n++) {
    let day = "2027-12-31";
    for (let i = 0; i < 365; i++) {
      const prev = previousDay(day);
      assert.notEqual(pickSectionImage(ids.slice(0, n), "wax", day), pickSectionImage(ids.slice(0, n), "wax", prev), `${n} on ${day}`);
      day = prev;
    }
  }
});

test("a section with one image keeps it", () => {
  assert.equal(pickSectionImage(["FB-000001"], "silk", "2026-12-15"), "FB-000001");
});

test("an empty section has no pick (hidden)", () => {
  assert.equal(pickSectionImage([], "silk", "2026-12-15"), null);
  assert.equal(pickSectionImage(eligibleSectionIds([{ fabricId: "FB-000009", hasPerson: true, image: "x" }]), "silk", "2026-12-15"), null);
});

test("person-flagged, unpublished or imageless fabrics are never chosen", () => {
  const rows = [
    { fabricId: "FB-000001", hasPerson: true, image: "a" },
    { fabricId: "FB-000002", status: "draft", image: "b" },
    { fabricId: "FB-000003", image: "" },
    { fabricId: "FB-000004", image: "d" },
    { fabricId: "FB-000005", image: "e" },
  ];
  const eligible = eligibleSectionIds(rows);
  assert.deepEqual(eligible.sort(), ["FB-000004", "FB-000005"]);
  let day = "2026-12-15";
  for (let i = 0; i < 60; i++, day = previousDay(day)) assert.ok(["FB-000004", "FB-000005"].includes(pickSectionImage(eligible, "lace", day)!));
});

test("Lagos date changes at midnight Lagos time (23:00 UTC)", () => {
  assert.equal(lagosDay(new Date("2026-12-15T22:59:59Z")), "2026-12-15");
  assert.equal(lagosDay(new Date("2026-12-15T23:00:00Z")), "2026-12-16");
  assert.equal(secondsToLagosMidnight(new Date("2026-12-15T22:00:00Z")), 3600);
  assert.equal(previousDay("2027-01-01"), "2026-12-31");
});
