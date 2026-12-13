import type { LocationFeature } from "./place-types.ts";

export type FloorScope = { building: string; floor: number | null };

export const campusFloorScope: FloorScope = { building: "", floor: null };

export function readRoomCode(value: string) {
  const match = /^([A-Z]{1,3})[ -]?([1-9][0-9]{2,3}(?:-[0-9]{1,2})?)$/.exec(value.trim().toUpperCase());
  if (!match) return null;
  const [, building, number] = match;
  return { code: building + number, building, floor: Number(number[0]) };
}

export function includeRoomFloors(places: LocationFeature[]): LocationFeature[] {
  const buildingCodes = new Set(places.map((place) => place.properties.buildingCode));
  return places.map((place) => {
    const { buildingCode, category, floor, name, roomCode } = place.properties;
    const room = readRoomCode(roomCode ?? (category === "room" ? name : ""));
    if (!room || (buildingCode ? buildingCode !== room.building : !buildingCodes.has(room.building))) return place;
    if (buildingCode && floor != null && roomCode) return place;
    return {
      ...place,
      properties: { ...place.properties, buildingCode: room.building, floor: floor ?? room.floor, roomCode: roomCode ?? room.code },
    };
  });
}

export function getFloorInventory(places: LocationFeature[]) {
  const buildings = new Map<string, { name: string; floors: number[] }>();
  for (const { properties: { buildingCode, category, floor, name } } of places) {
    if (!buildingCode) continue;
    const building = buildings.get(buildingCode) ?? { name: `Building ${buildingCode}`, floors: [] };
    if (category === "building") building.name = name;
    if (floor != null && !building.floors.includes(floor)) building.floors.push(floor);
    buildings.set(buildingCode, building);
  }
  for (const building of buildings.values()) building.floors.sort((a, b) => a - b);
  return buildings;
}

export function matchesFloorScope(place: LocationFeature, scope: FloorScope) {
  const { buildingCode, floor } = place.properties;
  return (!scope.building || buildingCode === scope.building) && (scope.floor === null || floor === scope.floor);
}
