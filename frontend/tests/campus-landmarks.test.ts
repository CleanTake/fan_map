import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import plan from "../data/navigation/campus-landmarks.json" with { type: "json" };
import { readPlaceState } from "../lib/places-repository.ts";
import { coordinateToPixel, pixelToCoordinate, referenceRegistration } from "../lib/navigation/reference.ts";
import { distanceMetres, findCampusRoute } from "../lib/navigation/campus-router.ts";
import type { LocationFeature } from "../lib/place-types.ts";

const replacementIds: Record<string, string> = {
  "campus-student-wellness-centre": "place-cacd656d-7105-4dc6-ae33-b042b6fdff8c",
  "office-of-the-registrar": "place-4bf19f41-4f99-4c5a-8007-56beea401133",
  "campus-entrance-f": "place-d5f29955-ac53-4123-96be-6b0f90b228ef",
  "campus-entrance-m": "place-8ed183cf-cb0e-4fb6-b84c-c9d2965b7fad",
};

function landmarkPlaces(places: LocationFeature[], landmark: typeof plan.landmarks[number]) {
  const existing = places.filter((place) => place.properties.id === landmark.id && place.geometry);
  if (existing.length) return existing;
  if (landmark.category === "building") {
    return places.filter((place) => place.properties.category === "building" && place.properties.buildingCode === landmark.buildingCode);
  }
  const meter = /^campus-meter-(p\d+)/.exec(landmark.id)?.[1];
  if (meter) return places.filter((place) => place.properties.category === "parking" && place.properties.name === `Parking ${meter.toUpperCase()}`);
  return places.filter((place) => place.properties.id === replacementIds[landmark.id]);
}

test("labelled landmarks stay available and retained reference pins keep their source-map positions", async () => {
  assert.equal(plan.imageSha256, referenceRegistration.imageSha256);
  const { places } = await readPlaceState();
  for (const landmark of plan.landmarks) {
    const matches = landmarkPlaces(places, landmark);
    assert.ok(matches.length > 0, landmark.id);
    if (!landmark.id.startsWith("campus-meter-")) assert.equal(matches.length, 1, landmark.id);
    for (const place of matches) {
      assert.ok(place.geometry, landmark.id);
      if (place.properties.id === landmark.id) {
        const pixel = coordinateToPixel(place.geometry.coordinates);
        assert.ok(Math.hypot(pixel[0] - landmark.pixel[0], pixel[1] - landmark.pixel[1]) < 0.001, landmark.id);
      }
      if (landmark.pendingAccess) {
        assert.equal(place.properties.navigationStatus, "pending-access-review", landmark.id);
        assert.equal(place.properties.navigationCoordinates, undefined);
      }
    }
  }
  assert.equal(places.filter((place) => place.properties.name === "Building A").length, 1);
});

test("mapped ground-floor approaches route through the campus graph, including Forwell Hall's filename-based outline", async () => {
  const { places } = await readPlaceState();
  for (const landmark of plan.landmarks.filter((item) => item.navigationPixel)) {
    const [place] = landmarkPlaces(places, landmark);
    assert.ok(place?.properties.navigationCoordinates, landmark.id);
    assert.ok(distanceMetres(place.properties.navigationCoordinates, pixelToCoordinate(landmark.navigationPixel as [number, number])) < 0.1, landmark.id);
    const route = findCampusRoute(place.properties.navigationCoordinates, pixelToCoordinate([565, 418]));
    assert.ok(route, landmark.id);
    assert.equal(route.source, "campus", landmark.id);
    assert.ok(route.distanceMetres > 0);
    assert.ok(route.endpointOffsets!.every((offset) => offset < 2), landmark.id);
  }
});

test("legend-only food and retail stay unmapped and existing service metadata is retained", async () => {
  const launch = JSON.parse(await readFile(new URL("../../data/launch-locations.geojson", import.meta.url), "utf8"));
  const { places } = await readPlaceState();
  for (const canonical of launch.features) {
    if (["food", "retail"].includes(canonical.properties.category)) {
      assert.equal(places.find((place) => place.properties.id === canonical.properties.id)?.geometry, null);
    }
  }
  for (const landmark of plan.landmarks.filter((item) => item.existing)) {
    const canonical = launch.features.find((place: { properties: { id: string } }) => place.properties.id === landmark.id);
    const mapped = places.find((place) => place.properties.id === landmark.id)!;
    for (const key of ["id", "name", "roomCode", "buildingCode", "floor", "status", "hours"] as const) {
      assert.deepEqual(mapped.properties[key], canonical.properties[key], `${landmark.id}: ${key}`);
    }
    assert.equal(canonical.geometry, null, "Keep generated catalog geometry unchanged");
  }
  const parking = places.find((place) => place.properties.id === "campus-parking-office-map-label")!;
  assert.match(parking.properties.description, /E2020/);
  assert.equal(parking.properties.navigationStatus, "pending-access-review");
});
