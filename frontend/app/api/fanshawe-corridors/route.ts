import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const CORRIDORS_DIR = resolve(process.cwd(), "..", "data", "fanshawe_corridors");
export async function GET() {
  try {
    const corridorFiles = (await readdir(CORRIDORS_DIR))
      .filter((filename) => /\.(geojson|json)$/i.test(filename))
      .sort();
    const collections = await Promise.all(
      corridorFiles.map(async (filename) => {
        const contents = await readFile(resolve(CORRIDORS_DIR, filename), "utf8");
        return JSON.parse(contents) as GeoJSON.FeatureCollection;
      }),
    );

    return Response.json(
      {
        type: "FeatureCollection",
        features: collections.flatMap((collection) =>
          collection.features,
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { error: "Fanshawe corridor data could not be loaded." },
      { status: 500 },
    );
  }
}

export const runtime = "nodejs";
