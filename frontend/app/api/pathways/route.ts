import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { FeatureCollection, Point } from "geojson";
import { buildPathwayCorridors } from "@/lib/pathway-corridors";

type PathwayProperties = { Name?: unknown; adj_list?: unknown };

export async function GET() {
  try {
    const file = resolve(process.cwd(), "..", "data", "pathway", "nodes_adj.geojson");
    const source = JSON.parse(await readFile(file, "utf8")) as FeatureCollection<Point, PathwayProperties>;
    const corridors = buildPathwayCorridors(source);
    return Response.json(corridors, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not build pathway corridors:", error);
    return Response.json(
      { error: "Campus pathways could not be loaded." },
      { status: 500 },
    );
  }
}

export const runtime = "nodejs";
