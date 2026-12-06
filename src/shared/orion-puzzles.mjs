function puzzleVariant(puzzle, mode) {
  return puzzle?.[mode] || null;
}

export function activateTimedPuzzle(objects, actor, target, time, mode = 'solo') {
  const puzzle = target?.puzzle;
  if (!puzzle) return { handled: false };
  const variant = puzzleVariant(puzzle, mode);
  if (!variant) {
    return { handled: true, ok: false, message: 'Este mecanismo não responde.' };
  }
  if (puzzle.role === 'first' && puzzle.requiredItem && !actor.keyItems?.includes(puzzle.requiredItem)) {
    return {
      handled: true,
      ok: false,
      message: `${puzzle.requiredItem} necessário para ativar o mecanismo.`,
    };
  }

  const first = objects.find(object => object.puzzle?.id === puzzle.id
    && object.puzzle.role === 'first');
  if (!first) {
    return { handled: true, ok: false, message: 'Alavanca inicial indisponível.' };
  }

  if (puzzle.role === 'first') {
    first.puzzleRuntime = {
      startedAt: time,
      playerId: actor.id,
      expiresAt: time + Math.max(1, Number(variant.windowSeconds) || 20),
    };
    return {
      handled: true,
      ok: true,
      complete: false,
      message: `Janela aberta: acione a segunda alavanca em ${Math.round(first.puzzleRuntime.expiresAt - time)} s.`,
    };
  }

  const runtime = first.puzzleRuntime;
  if (!runtime || time > runtime.expiresAt) {
    delete first.puzzleRuntime;
    return { handled: true, ok: false, message: 'A janela fechou. Acione primeiro a alavanca inicial.' };
  }
  if (variant.distinctPlayers && runtime.playerId === actor.id) {
    return { handled: true, ok: false, message: 'O parceiro precisa acionar a segunda alavanca.' };
  }

  delete first.puzzleRuntime;
  return {
    handled: true,
    ok: true,
    complete: true,
    effects: puzzle.onComplete || {},
    message: 'Sequência confirmada.',
  };
}
