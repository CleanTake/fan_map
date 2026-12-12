"""Build and query a walking graph from point-feature GeoJSON.

Adjacency lists may be numeric IDs or comma-separated strings, as in the
provided map data. Coordinates use GeoJSON order: longitude, latitude.
"""

from __future__ import annotations

import heapq
import math
from typing import Any


EARTH_RADIUS_METERS = 6_371_000


def haversine_meters(point_a: tuple[float, float], point_b: tuple[float, float]) -> float:
    """Return the great-circle distance between (longitude, latitude) points."""
    lon_a, lat_a = map(math.radians, point_a)
    lon_b, lat_b = map(math.radians, point_b)
    delta_lon = lon_b - lon_a
    delta_lat = lat_b - lat_a
    hav = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin(delta_lon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_METERS * math.asin(math.sqrt(hav))

def _adjacent_ids(value: Any) -> list[str]:
    if value is None or value == "":
        return []
    values = value.split(",") if isinstance(value, str) else [value]
    return [str(item).strip() for item in values if str(item).strip()]


def build_graph(feature_collection: dict[str, Any]) -> dict[str, dict[str, float]]:
    """Convert a GeoJSON FeatureCollection into a weighted adjacency mapping.

    Each feature's ``properties.Name`` is its node ID and ``adj_list`` lists
    the nodes it connects to. Missing references and invalid point features
    raise ``ValueError`` with the offending node ID.
    """

    features = feature_collection.get("features")
    if not isinstance(features, list):
        raise ValueError("FeatureCollection must contain a features list")
    
    points: dict[str, tuple[float, float]] = {}
    neighbors: dict[str, list[str]] = {}
    for feature in features:
        properties = feature.get("properties") or {}
        node_id = str(properties.get("Name", "")).strip()
        geometry = feature.get("geometry") or {}
        coordinates = geometry.get("coordinates")
        if not node_id:
            raise ValueError("Every feature must have a non-empty properties.Name")
        if geometry.get("type") != "Point" or not isinstance(coordinates, list) or len(coordinates) < 2:
            raise ValueError(f"Node {node_id} must have Point coordinates")
        try:
            lon, lat = float(coordinates[0]), float(coordinates[1])
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Node {node_id} has invalid coordinates") from exc
        if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
            raise ValueError(f"Node {node_id} coordinates are outside valid bounds")
        if node_id in points:
            raise ValueError(f"Duplicate node ID: {node_id}")
        points[node_id] = (lon, lat)
        neighbors[node_id] = _adjacent_ids(properties.get("adj_list"))

    
    graph = {node_id: {} for node_id in points}
    for node_id, adjacent in neighbors.items():
        for neighbor_id in adjacent:
            if neighbor_id not in points:
                raise ValueError(f"Node {node_id} references unknown neighbor {neighbor_id}")
            distance = haversine_meters(points[node_id], points[neighbor_id])
            graph[node_id][neighbor_id] = distance
            graph[neighbor_id][node_id] = distance
    return graph

def shortest_path(
        feature_collection: dict[str, Any], start: str | int, goal: str | int
) -> dict[str, Any] | None:
    """return the shortest node path and its distance in meters"""
    graph = build_graph(feature_collection)
    start_id, goal_id = str(start), str(goal)
    if start_id not in graph:
        raise ValueError(f"Unknown start node: {start_id}")
    if goal_id not in graph:
        raise ValueError(f"Unknown goal node: {goal_id}")
    

    distances = {node_id: math.inf for node_id in graph }
    previous: dict[str, str] = {}
    distances [start_id] = 0.0
    queue = [(0.0, start_id)]

    while queue:
        distance, node_id = heapq.heappop(queue)
        if distance != distances[node_id]:
            continue
        if node_id == goal_id:
            break

        for neighbor_id, weight in graph[node_id].items():
            candidate = distance + weight
            if candidate < distances[neighbor_id]:
                distances[neighbor_id] = candidate
                previous[neighbor_id] = node_id
                heapq.heappush(queue, (candidate, neighbor_id))
    
    if math.isinf(distances[goal_id]):
        return None

    path = [goal_id]

    while path[-1] != start_id:
        path.append(previous[path[-1]])
    path.reverse()
    return {"path": path, "distance_meters": distances[goal_id]}    


# pause for now working on creating halways using polygons
