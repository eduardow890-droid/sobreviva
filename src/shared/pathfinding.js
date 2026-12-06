import { circleOverlapsRect } from './orion-simulation.mjs';

const DIRECTIONS = [
  [1, 0, 10], [0, 1, 10], [-1, 0, 10], [0, -1, 10],
  [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14],
];

function obstaclesFor(map) {
  return [
    ...(map.collisions || []),
    ...(map.objects || [])
      .filter(object => object.solid && !(object.type === 'door' && object.state === 'open'))
      .map(({ x, y, w, h }) => ({ x, y, w, h })),
  ];
}

function isWalkable(point, obstacles, radius, map) {
  if (point.x < radius + 1 || point.y < radius + 1
    || point.x > map.width - radius - 1 || point.y > map.height - radius - 1) return false;
  return obstacles.every(rect => !circleOverlapsRect(point.x, point.y, radius, rect));
}

function key(x, y) {
  return `${x},${y}`;
}

function heuristic(x, y, gx, gy) {
  const dx = Math.abs(gx - x);
  const dy = Math.abs(gy - y);
  return 10 * (dx + dy) + (14 - 20) * Math.min(dx, dy);
}

class MinHeap {
  values = [];

  push(value) {
    this.values.push(value);
    let index = this.values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.values[parent].score <= value.score) break;
      this.values[index] = this.values[parent];
      index = parent;
    }
    this.values[index] = value;
  }

  pop() {
    const first = this.values[0];
    const last = this.values.pop();
    if (this.values.length && last) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= this.values.length) break;
        const child = right < this.values.length
          && this.values[right].score < this.values[left].score ? right : left;
        if (this.values[child].score >= last.score) break;
        this.values[index] = this.values[child];
        index = child;
      }
      this.values[index] = last;
    }
    return first;
  }

  get length() {
    return this.values.length;
  }
}

function nearestWalkableNode(point, map, obstacles, radius, gridSize, maxRadius = 8) {
  const originX = Math.round(point.x / gridSize);
  const originY = Math.round(point.y / gridSize);
  for (let radiusInCells = 0; radiusInCells <= maxRadius; radiusInCells += 1) {
    for (let dy = -radiusInCells; dy <= radiusInCells; dy += 1) {
      for (let dx = -radiusInCells; dx <= radiusInCells; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radiusInCells) continue;
        const node = { x: (originX + dx) * gridSize + gridSize / 2, y: (originY + dy) * gridSize + gridSize / 2 };
        if (isWalkable(node, obstacles, radius, map)) return node;
      }
    }
  }
  return null;
}

export function findPath(map, start, goal, {
  gridSize = 16,
  radius = 12,
  maxVisited = 12000,
} = {}) {
  if (!map || !start || !goal || !Number.isFinite(map.width) || !Number.isFinite(map.height)) return null;
  const obstacles = obstaclesFor(map);
  const origin = nearestWalkableNode(start, map, obstacles, radius, gridSize);
  const destination = nearestWalkableNode(goal, map, obstacles, radius, gridSize);
  if (!origin || !destination) return null;

  const open = new MinHeap();
  const originKey = key(origin.x, origin.y);
  const destinationKey = key(destination.x, destination.y);
  const costs = new Map([[originKey, 0]]);
  const previous = new Map();
  const nodes = new Map([[originKey, origin]]);
  const closed = new Set();
  open.push({ ...origin, score: heuristic(origin.x, origin.y, destination.x, destination.y) });
  let visited = 0;

  while (open.length && visited < maxVisited) {
    const current = open.pop();
    const currentKey = key(current.x, current.y);
    if (closed.has(currentKey)) continue;
    if (currentKey === destinationKey) {
      const path = [];
      let cursor = destinationKey;
      while (cursor !== originKey) {
        path.push(nodes.get(cursor));
        cursor = previous.get(cursor);
        if (!cursor) return null;
      }
      path.reverse();
      return path;
    }
    closed.add(currentKey);
    visited += 1;
    for (const [dx, dy, stepCost] of DIRECTIONS) {
      const next = { x: current.x + dx * gridSize, y: current.y + dy * gridSize };
      const nextKey = key(next.x, next.y);
      if (closed.has(nextKey) || !isWalkable(next, obstacles, radius, map)) continue;
      if (dx && dy) {
        const cornerX = { x: current.x + dx * gridSize, y: current.y };
        const cornerY = { x: current.x, y: current.y + dy * gridSize };
        if (!isWalkable(cornerX, obstacles, radius, map)
          || !isWalkable(cornerY, obstacles, radius, map)) continue;
      }
      const nextCost = costs.get(currentKey) + stepCost;
      if (nextCost >= (costs.get(nextKey) ?? Infinity)) continue;
      costs.set(nextKey, nextCost);
      previous.set(nextKey, currentKey);
      nodes.set(nextKey, next);
      open.push({
        ...next,
        score: nextCost + heuristic(next.x, next.y, destination.x, destination.y),
      });
    }
  }
  return null;
}
