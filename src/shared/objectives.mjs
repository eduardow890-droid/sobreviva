const OBJECTIVE_HINT_SECONDS = 90;

function objectiveMap(definition) {
  return new Map((definition.objectives || []).map(objective => [objective.id, objective]));
}

function validObjectiveId(definition, id) {
  return objectiveMap(definition).has(id);
}

function nextObjectiveId(definition, completed) {
  const objectives = objectiveMap(definition);
  const first = definition.objectives?.[0];
  if (!first) return null;
  let current = first;
  const visited = new Set();
  while (current && completed.has(current.id) && !visited.has(current.id)) {
    visited.add(current.id);
    current = objectives.get(current.next) || null;
  }
  return current?.id || null;
}

export function createObjectiveState(definition, saved = {}) {
  const completed = new Set(
    Array.isArray(saved.completed)
      ? saved.completed.filter(id => validObjectiveId(definition, id))
      : [],
  );
  const requestedCurrent = validObjectiveId(definition, saved.currentId) ? saved.currentId : null;
  return {
    currentId: requestedCurrent && !completed.has(requestedCurrent)
      ? requestedCurrent
      : nextObjectiveId(definition, completed),
    completed: [...completed],
    visitedRooms: [...new Set(Array.isArray(saved.visitedRooms)
      ? saved.visitedRooms.filter(room => typeof room === 'string')
      : [])],
    idleSeconds: Math.max(0, Number(saved.idleSeconds) || 0),
    hintDue: !!saved.hintDue,
    chapter1Complete: !!saved.chapter1Complete,
  };
}

export function recordObjectiveRoom(progress, roomId) {
  if (!roomId || progress.visitedRooms.includes(roomId)) return false;
  progress.visitedRooms.push(roomId);
  return true;
}

export function recordObjectiveRoute(progress, navigation, startRoom, destination) {
  if (!startRoom || !destination) return;
  const routes = new Map(Object.keys(navigation.rooms || {}).map(room => [room, []]));
  for (const connection of navigation.connections || []) {
    routes.get(connection.from)?.push(connection.to);
    if (connection.bidirectional) routes.get(connection.to)?.push(connection.from);
  }
  const queue = [[startRoom]];
  const visited = new Set([startRoom]);
  while (queue.length) {
    const path = queue.shift();
    const room = path[path.length - 1];
    if (room === destination) {
      path.forEach(id => recordObjectiveRoom(progress, id));
      return;
    }
    for (const next of routes.get(room) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push([...path, next]);
    }
  }
  recordObjectiveRoom(progress, destination);
}

function conditionMet(condition, facts) {
  if (!condition || typeof condition !== 'object') return false;
  switch (condition.type) {
    case 'all':
      return Array.isArray(condition.conditions)
        && condition.conditions.every(item => conditionMet(item, facts));
    case 'itemObtained':
      return facts.items?.includes(condition.item) || false;
    case 'doorOpened':
      return facts.openDoors?.includes(condition.object) || false;
    case 'terminalRead':
      return facts.readTerminals?.includes(condition.object) || false;
    case 'energy': {
      const levels = { off: 0, emergencia: 1, auxiliar: 2, principal: 3 };
      return (levels[facts.power?.[condition.sector]] ?? -1)
        >= (levels[condition.minimum] ?? Number.POSITIVE_INFINITY);
    }
    case 'roomVisited':
      return facts.visitedRooms?.includes(condition.room) || false;
    case 'flag':
      return facts.flags?.[condition.name] === (condition.value ?? true);
    default:
      return false;
  }
}

export function advanceObjectives(definition, progress, facts, dt = 0) {
  const objectives = objectiveMap(definition);
  const completed = new Set(progress.completed);
  const newlyCompleted = [];
  let current = objectives.get(progress.currentId) || null;

  while (current && conditionMet(current.completeWhen, facts)) {
    if (!completed.has(current.id)) {
      completed.add(current.id);
      newlyCompleted.push(current.id);
    }
    progress.currentId = current.next || null;
    current = objectives.get(progress.currentId) || null;
    progress.idleSeconds = 0;
    progress.hintDue = false;
  }

  progress.completed = [...completed];
  if (!current && definition.objectives?.length
    && completed.has(definition.objectives.at(-1).id)) {
    progress.chapter1Complete = true;
  }

  if (!newlyCompleted.length && current && Number.isFinite(dt) && dt > 0) {
    progress.idleSeconds += dt;
    if (progress.idleSeconds >= OBJECTIVE_HINT_SECONDS) progress.hintDue = true;
  }

  return {
    current,
    newlyCompleted,
    changed: newlyCompleted.length > 0,
    hintDue: progress.hintDue,
    chapter1Complete: progress.chapter1Complete,
  };
}

export function objectiveById(definition, id) {
  return objectiveMap(definition).get(id) || null;
}
