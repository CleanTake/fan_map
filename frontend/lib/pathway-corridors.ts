import type { Feature, FeatureCollection, Point, Polygon } from "geojson";

type PathwayProperties = {
  Name?: unknown;
  adj_list?: unknown;
};

type CorridorProperties = {
  from: string;
  to: string;
  distanceMeters: number;
};

const METERS_PER_DEGREE = 111_320;
const CORRIDOR_HALF_WIDTH_METERS = 1.35;
const CAP_STEPS = 8;

function adjacentIds(value: unknown): string[] {
  if (value == null || value === "") return [];
  const values = typeof value === "string" ? value.split(",") : [value];
  return values.map((item) => String(item).trim()).filter(Boolean);
}

function distanceMeters(a: [number, number], b: [number, number]): number {
  const radians = Math.PI / 180;
  const [lonA, latA] = a.map((value) => value * radians);
  const [lonB, latB] = b.map((value) => value * radians);
  const deltaLat = latB - latA;
  const deltaLon = lonB - lonA;
  const haversine = Math.sin(deltaLat / 2) ** 2
    + Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(haversine));
}

function capsulePolygon(
  start: [number, number],
  end: [number, number],
  radiusMeters: number,
): [number, number][] {
  const centerLat = (start[1] + end[1]) / 2;
  const metersPerDegreeLon = METERS_PER_DEGREE * Math.cos(centerLat * Math.PI / 180);
  const startX = start[0] * metersPerDegreeLon;
  const startY = start[1] * METERS_PER_DEGREE;
  const endX = end[0] * metersPerDegreeLon;
  const endY = end[1] * METERS_PER_DEGREE;
  const angle = Math.atan2(endY - startY, endX - startX);
  const points: [number, number][] = [];

  // Sweep around the back of the first endpoint and then the front of the second.
  for (let step = 0; step <= CAP_STEPS; step += 1) {
    const theta = angle + Math.PI / 2 + (Math.PI * step) / CAP_STEPS;
    points.push([
      (startX + radiusMeters * Math.cos(theta)) / metersPerDegreeLon,
      (startY + radiusMeters * Math.sin(theta)) / METERS_PER_DEGREE,
    ]);
  }
  for (let step = 0; step <= CAP_STEPS; step += 1) {
    const theta = angle - Math.PI / 2 + (Math.PI * step) / CAP_STEPS;
    points.push([
      (endX + radiusMeters * Math.cos(theta)) / metersPerDegreeLon,
      (endY + radiusMeters * Math.sin(theta)) / METERS_PER_DEGREE,
    ]);
  }
  points.push(points[0]);
  return points;
}

/** Turn point nodes and their adjacency lists into buffered, undirected corridors. */
export function buildPathwayCorridors(
  collection: FeatureCollection<Point, PathwayProperties>,
): FeatureCollection<Polygon, CorridorProperties> {
  const nodes = new Map<string, [number, number]>();
  const adjacency = new Map<string, string[]>();

  for (const feature of collection.features) {
    const id = String(feature.properties?.Name ?? "").trim();
    const coordinates = feature.geometry?.coordinates;
    if (!id || !coordinates || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
      throw new Error("Each pathway node needs a Name and valid Point coordinates.");
    }
    if (nodes.has(id)) throw new Error(`Duplicate pathway node ID: ${id}`);
    nodes.set(id, [coordinates[0], coordinates[1]]);
    adjacency.set(id, adjacentIds(feature.properties?.adj_list));
  }

  const features: Feature<Polygon, CorridorProperties>[] = [];
  const seenEdges = new Set<string>();
  for (const [from, neighbors] of adjacency) {
    for (const to of neighbors) {
      const start = nodes.get(from);
      const end = nodes.get(to);
      if (!end) throw new Error(`Pathway node ${from} refers to unknown node ${to}.`);
      if (!start) continue;

      const edgeKey = [from, to].sort().join("\u0000");
      if (seenEdges.has(edgeKey)) continue;
      seenEdges.add(edgeKey);
      const distance = distanceMeters(start, end);
      if (distance === 0) continue;
      features.push({
        type: "Feature",
        properties: { from, to, distanceMeters: distance },
        geometry: {
          type: "Polygon",
          coordinates: [capsulePolygon(start, end, CORRIDOR_HALF_WIDTH_METERS)],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}
