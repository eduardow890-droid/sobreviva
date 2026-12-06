export function keyboardCommand(keys, playerIndex = 0) {
  const second = playerIndex === 1;
  const has = key => keys.has(key);
  return {
    x: (has(second ? 'l' : 'd') || (!second && has('arrowright')) ? 1 : 0)
      - (has(second ? 'j' : 'a') || (!second && has('arrowleft')) ? 1 : 0),
    y: (has(second ? 'k' : 's') || (!second && has('arrowdown')) ? 1 : 0)
      - (has(second ? 'i' : 'w') || (!second && has('arrowup')) ? 1 : 0),
    interact: has(second ? 'u' : 'e'),
    attack: has(second ? 'o' : ' '),
    run: has(second ? 'p' : 'shift'),
    crouch: has(second ? 'm' : 'c'),
    flashlight: has(second ? 'n' : 'f'),
    hide: has(second ? 'y' : 'h'),
    throw: has(second ? 't' : 'g'),
  };
}

export function gamepadCommand(pad, deadzone = 0.25) {
  if (!pad) return null;
  const pressed = index => !!pad.buttons[index]?.pressed;
  const axis = index => {
    const value = pad.axes[index] || 0;
    return Math.abs(value) > deadzone ? value : 0;
  };
  return {
    x: axis(0) || (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0),
    y: axis(1) || (pressed(13) ? 1 : 0) - (pressed(12) ? 1 : 0),
    interact: pressed(0),
    crouch: pressed(1),
    attack: pressed(2),
    flashlight: pressed(3),
    run: pressed(7) || pressed(5),
    hide: pressed(4),
    throw: pressed(6),
  };
}

export function mergeCommands(keyboard, pad) {
  if (!pad) return keyboard;
  return {
    x: pad.x || keyboard.x,
    y: pad.y || keyboard.y,
    interact: keyboard.interact || pad.interact,
    attack: keyboard.attack || pad.attack,
    run: keyboard.run || pad.run,
    crouch: keyboard.crouch || pad.crouch,
    flashlight: keyboard.flashlight || pad.flashlight,
    hide: keyboard.hide || pad.hide,
    throw: keyboard.throw || pad.throw,
  };
}

export function gamepadAt(gamepads, index) {
  return Array.from(gamepads || []).filter(pad => pad && pad.connected !== false)[index] || null;
}
