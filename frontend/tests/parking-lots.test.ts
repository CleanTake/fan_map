import assert from "node:assert/strict";
import { test } from "node:test";
import plan from "../data/navigation/parking-lots.json" with { type: "json" };
import { readPlaceState } from "../lib/places-repository.ts";
import { pixelToCoordinate, referenceRegistration } from "../lib/navigation/reference.ts";
import { distanceMetres } from "../lib/navigation/campus-router.ts";

test("every numbered parking lot on the supplied plan is available in the app, including both Lot 7 sections", async () => {
  assert.equal(plan.imageSha256, referenceRegistration.imageSha256);
  assert.deepEqual([...new Set(plan.lots.map((lot) => lot.number))].sort((a, b) => a - b), Array.from({ length: 11 }, (_, i) => i + 1));
  assert.equal(plan.lots.length, 12);
  assert.equal(new Set(plan.lots.map((lot) => lot.id)).size, plan.lots.length);
  const { places } = await readPlaceState();
  for (let number = 1; number <= 11; number++) {
    const matches = places.filter(({ properties }) => properties.category === "parking" && properties.name === `Parking Lot ${number}`);
    assert.equal(matches.length, 1, `Parking Lot ${number}`);
    assert.ok(matches[0].geometry);
  }
  const west = places.find((place) => place.properties.name === "Parking Lot 7")!;
  const east = places.find((place) => place.properties.name === "Parking P7")!;
  assert.ok(east?.geometry);
  const referenceEast = plan.lots.find((lot) => lot.id === "lot-7-east")!;
  assert.ok(distanceMetres(east.geometry.coordinates, pixelToCoordinate(referenceEast.pixel as [number, number])) < 15);
  assert.ok(distanceMetres(west.geometry!.coordinates, east.geometry!.coordinates) > 50);
});

test("new lot pins await pedestrian access review while Lot 5 retains its existing mapped access", async () => {
  const { places } = await readPlaceState();
  const lot5 = places.find((place) => place.properties.name === "Parking Lot 5")!;
  const pendingParking = places.filter(({ properties }) => properties.category === "parking" && /^Parking (Lot |P)\d+$/.test(properties.name) && properties.id !== lot5.properties.id);
  for (const place of pendingParking) {
    assert.equal(place.properties.navigationStatus, "pending-access-review", place.properties.name);
    assert.equal(place.properties.navigationCoordinates, undefined, "Do not invent a pedestrian exit at the lot centroid");
  }
  assert.equal(lot5.properties.navigationStatus, "mapped-access");
  assert.ok(distanceMetres(lot5.properties.navigationCoordinates!, pixelToCoordinate([118, 252])) < 0.1);
});
