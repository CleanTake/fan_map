import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const CORRIDORS_FILE = resolve(
  process.cwd(),
  "data",
  "open_street_fanshawe_corrs.geojson",
);

export async function GET() {
  try {
    const contents = await readFile(CORRIDORS_FILE, "utf8");
    const corridors = JSON.parse(contents) as GeoJSON.FeatureCollection;

    return Response.json(corridors, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Could not load Fanshawe corridor GeoJSON:", error);
    return Response.json(
      { error: "Fanshawe corridor data could not be loaded." },
      { status: 500 },
    );
  }
}

export const runtime = "nodejs";
