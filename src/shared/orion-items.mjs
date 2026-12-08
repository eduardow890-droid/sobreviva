const DEFAULT_ART_ALIASES = Object.freeze({
  lanterna_apagada: 'lanterna',
  lanterna_ligada: 'lanterna',
});

const DEFAULT_ICON_INDEX = Object.freeze({
  lanterna: 0,
  cartao_nivel_1: 1,
  cartao_nivel_2: 2,
  fusivel: 3,
  ferramenta: 4,
  taco: 5,
  faca: 6,
  barra_ferro: 7,
  frigideira: 8,
  punho: 9,
});

const DEFAULT_HAND_FRAME_COUNTS = Object.freeze({
  idle: 4, walk: 6, run: 6, crouch: 4, attack: 6, pickup: 5, push: 6, open: 5,
});

export function fallbackPlayerHandPose(animation, direction, frame) {
  const count = DEFAULT_HAND_FRAME_COUNTS[animation];
  if (!count || !Number.isInteger(frame) || frame < 0 || frame >= count) return null;
  const sine = Math.sin((frame / count) * Math.PI * 2);
  const round = Math.round;
  let dy = 0;
  let tx = 0;
  let leftArm = [0, 0];
  let rightArm = [0, 0];
  let angle = 0;

  if (animation === 'idle') {
    dy = [0, 1, 1, 0][frame];
    rightArm = [0, dy];
    angle = -65;
  } else if (animation === 'walk') {
    leftArm = [round(-sine * 3), round(-sine * 2)];
    rightArm = [round(sine * 3), round(sine * 2)];
    dy = Math.abs(sine) > 0.8 ? 0 : 1;
    angle = -65 + sine * 8;
  } else if (animation === 'run') {
    leftArm = [round(-sine * 4), round(-sine * 4)];
    rightArm = [round(sine * 4), round(sine * 4)];
    dy = round(Math.abs(sine) * 2);
    tx = 1;
    angle = -50 + sine * 10;
  } else if (animation === 'crouch') {
    dy = [2, 5, 7, 7][frame];
    leftArm = [1, -1];
    rightArm = [1, -1];
    angle = -40;
  } else if (animation === 'attack') {
    const arms = [[-2, -6], [-4, -9], [4, -3], [6, 2], [3, 1], [0, 0]][frame];
    leftArm = arms;
    rightArm = arms;
    dy = [0, 0, 1, 2, 1, 0][frame];
    tx = [0, -2, 2, 4, 2, 0][frame];
    angle = [-100, -150, -30, 45, 20, -65][frame];
  } else if (animation === 'pickup') {
    dy = [0, 3, 6, 6, 2][frame];
    leftArm = [[0, 0], [2, 0], [4, 1], [4, 1], [1, -3]][frame];
    tx = [0, 1, 2, 2, 0][frame];
  } else if (animation === 'push') {
    leftArm = [8, -8 + round(sine)];
    rightArm = [8, -7 - round(sine)];
    dy = 1;
    tx = 2;
  } else {
    const arm = [[2, -3], [7, -6], [7, -6], [4, -3], [0, 0]][frame];
    leftArm = arm;
    rightArm = [Math.max(0, arm[0] - 2), arm[1] + 1];
    tx = [0, 1, 1, -1, 0][frame];
  }

  let x = direction === 'left' || direction === 'right'
    ? 16 + tx + leftArm[0]
    : 22;
  const armY = direction === 'left' || direction === 'right' ? leftArm[1] : rightArm[1];
  const y = 27 + dy + armY;
  if (direction === 'left') x = 31 - x;
  return {
    hand: { x, y },
    angle,
    visible: !['pickup', 'push', 'open'].includes(animation),
    layer: direction === 'up' ? 'back' : 'front',
    flip: direction === 'left',
    sx: direction === 'up' || direction === 'down' ? 0.35 : 1,
  };
}

export function playerHandFrame(hands, animation, direction, frame) {
  const calibrated = hands?.anims?.[animation]?.[direction]?.[frame];
  if (calibrated && Number.isFinite(Number(calibrated.x)) && Number.isFinite(Number(calibrated.y))) {
    return {
      hand: { x: Number(calibrated.x), y: Number(calibrated.y) },
      angle: Number(calibrated.angle),
      visible: calibrated.visible !== false,
      layer: calibrated.layer || 'front',
      flip: !!calibrated.flip,
      sx: Number.isFinite(Number(calibrated.sx)) ? Number(calibrated.sx) : 1,
    };
  }
  const exported = hands?.animations?.[animation]?.[direction]?.[frame];
  if (exported?.hand && Number.isFinite(Number(exported.hand.x))
    && Number.isFinite(Number(exported.hand.y))) {
    return {
      hand: { x: Number(exported.hand.x), y: Number(exported.hand.y) },
      angle: Number(exported.angle),
      visible: exported.visible !== false,
      layer: exported.layer || 'front',
      flip: exported.flip === undefined ? direction === 'left' : !!exported.flip,
      sx: Number.isFinite(Number(exported.sx))
        ? Number(exported.sx)
        : direction === 'up' || direction === 'down' ? 0.35 : 1,
    };
  }
  return fallbackPlayerHandPose(animation, direction, frame);
}

export function itemArtEntry(registry, itemId) {
  const assetId = registry?.aliases?.[itemId] || DEFAULT_ART_ALIASES[itemId] || itemId;
  const items = registry?.items || registry?.itens || registry;
  return items?.[itemId] || items?.[assetId] || null;
}

export function itemArtRect(registry, itemId, kind = 'held') {
  const entry = itemArtEntry(registry, itemId);
  if (!entry) return null;
  const resolvedId = registry?.aliases?.[itemId] || DEFAULT_ART_ALIASES[itemId] || itemId;
  let value = kind === 'icon'
    ? entry.icon ?? entry.icone ?? entry.iconIndex ?? DEFAULT_ICON_INDEX[resolvedId]
    : entry.held ?? entry.empunhado ?? entry.sprite ?? entry.frame ?? entry.position ?? entry;
  if (kind === 'held' && value && !Number.isFinite(Number(value.x))) {
    const variant = itemId === 'lanterna_ligada' ? 'ligada' : 'apagada';
    value = value[variant] || value.ligada || value.apagada;
  }
  if (Number.isInteger(value) && kind === 'icon') {
    const sheet = registry.iconSheet || registry.icones || {};
    const columns = Math.max(1, Number(sheet.columns) || 5);
    const width = Math.max(1, Number(sheet.frameWidth) || 16);
    const height = Math.max(1, Number(sheet.frameHeight) || 16);
    return {
      x: (value % columns) * width,
      y: Math.floor(value / columns) * height,
      w: width,
      h: height,
    };
  }
  if (!value || typeof value !== 'object') return null;
  const rect = {
    x: Number(value.x),
    y: Number(value.y),
    w: Number(value.w ?? value.width),
    h: Number(value.h ?? value.height),
  };
  return [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)
    && rect.w > 0 && rect.h > 0 ? rect : null;
}

export function selectHeldItemId(actor, definitions) {
  const weaponId = actor?.equippedWeapon;
  if (weaponId && weaponId !== 'punho' && actor?.inventory?.includes(weaponId)
    && definitions?.[weaponId]?.weapon) return weaponId;
  if (actor?.equippedTool === 'ferramenta' && actor.keyItems?.includes('ferramenta')) {
    return 'ferramenta';
  }
  if (actor?.flashlight?.has) {
    return actor.flashlight.on ? 'lanterna_ligada' : 'lanterna_apagada';
  }
  return 'punho';
}

export function equipHeldItem(actor, itemId, definitions) {
  if (itemId === 'punho') {
    return {
      ok: true,
      actor: { ...actor, equippedWeapon: 'punho', equippedTool: null },
      message: 'Mãos livres.',
    };
  }
  if (definitions?.[itemId]?.weapon && actor?.inventory?.includes(itemId)) {
    return {
      ok: true,
      actor: { ...actor, equippedWeapon: itemId, equippedTool: null },
      message: `${definitions[itemId].name || itemId} equipado.`,
    };
  }
  if (itemId === 'ferramenta' && actor?.keyItems?.includes(itemId)) {
    if (actor.equippedWeapon && actor.equippedWeapon !== 'punho') {
      return {
        ok: false,
        actor,
        message: 'Guarde a arma antes de equipar a ferramenta.',
      };
    }
    return {
      ok: true,
      actor: { ...actor, equippedTool: itemId },
      message: 'Ferramenta equipada.',
    };
  }
  return { ok: false, actor, message: 'Este item não pode ser equipado.' };
}
