


def shortest_path(
    feature_collection: dict[str, Any], start: str | int, goal: str | int
) -> dict[str, Any] | None:
    """Return the shortest node path and its distance in meters, or None."""
    graph = build_graph(feature_collection)
    start_id, goal_id = str(start), str(goal)
    if start_id not in graph:
        raise ValueError(f"Unknown start node: {start_id}")
    if goal_id not in graph:
        raise ValueError(f"Unknown goal node: {goal_id}")

    distances = {node_id: math.inf for node_id in graph}
    previous: dict[str, str] = {}
    distances[start_id] = 0.0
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


