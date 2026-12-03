import { hasRequiredPower } from './orion-systems.mjs';
import { restoreRoomWorld } from './orion-save.mjs';

export function evaluateRouteRequirements(requirements = {}, context = {}) {
  const failures = [];
  if (requirements.power
    && !hasRequiredPower(context.power?.[requirements.power.sector] || 'off', requirements.power.minimum)) {
    failures.push(`Energia ${requirements.power.minimum} necessaria no setor ${requirements.power.sector}.`);
  }
  if (requirements.keyItem && !context.keyItems?.includes(requirements.keyItem)) {
    failures.push(`Item necessario: ${requirements.keyItem}.`);
  }
  if (requirements.flag && !context.flags?.[requirements.flag]) {
    failures.push(`Acesso bloqueado: requisito "${requirements.flag}" nao atendido.`);
  }
  return { allowed: failures.length === 0, message: failures.join(' ') };
}

export function connectedDestinations(navigation, roomId, context = {}) {
  return (navigation.connections || [])
    .filter(connection => connection.from === roomId || (connection.bidirectional && connection.to === roomId))
    .map(connection => {
      const destination = connection.from === roomId ? connection.to : connection.from;
      const access = evaluateRouteRequirements(connection.requirements, context);
      return {
        id: destination,
        name: navigation.rooms[destination]?.name || destination,
        connectionId: connection.id,
        ...access,
      };
    });
}

export function reachableRooms(navigation, start, context = {}) {
  const reached = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    for (const destination of connectedDestinations(navigation, current, context)) {
      if (destination.allowed && !reached.has(destination.id)) {
        reached.add(destination.id);
        queue.push(destination.id);
      }
    }
  }
  return reached;
}
