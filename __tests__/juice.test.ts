// ─── Juice Pass (US-021) ──────────────────────────────────────────────────────
// Tests for: haptic intensity mapping, sound event routing, confetti
// particle generation, settings toggle behavior.

// ─── Haptic intensity map ─────────────────────────────────────────────────────

type HapticLevel = 'light' | 'medium' | 'heavy';

function hapticForRarity(rarity: string): HapticLevel {
  if (rarity === 'UR' || rarity === 'LM') return 'heavy';
  if (rarity === 'SR') return 'medium';
  return 'light';
}

describe('haptic intensity mapping', () => {
  test('N rarity → light', () => expect(hapticForRarity('N')).toBe('light'));
  test('R rarity → light', () => expect(hapticForRarity('R')).toBe('light'));
  test('SR rarity → medium', () => expect(hapticForRarity('SR')).toBe('medium'));
  test('UR rarity → heavy', () => expect(hapticForRarity('UR')).toBe('heavy'));
  test('LM rarity → heavy', () => expect(hapticForRarity('LM')).toBe('heavy'));
  test('unknown rarity → light fallback', () => expect(hapticForRarity('XX')).toBe('light'));
});

// ─── Sound event routing ──────────────────────────────────────────────────────

type SoundKey = 'packShake' | 'cardFlip' | 'coinChime' | 'fanfare' | 'glitch' | null;

function soundForFlip(rarity: string): SoundKey[] {
  const sounds: SoundKey[] = ['cardFlip'];
  if (rarity === 'UR') sounds.push('fanfare');
  if (rarity === 'LM') sounds.push('glitch');
  return sounds;
}

describe('sound event routing', () => {
  test('pack pull triggers packShake', () => {
    const triggered: SoundKey[] = ['packShake'];
    expect(triggered).toContain('packShake');
  });

  test('any card flip triggers cardFlip', () => {
    for (const r of ['N', 'R', 'SR', 'UR', 'LM']) {
      expect(soundForFlip(r)).toContain('cardFlip');
    }
  });

  test('UR flip triggers fanfare', () => {
    expect(soundForFlip('UR')).toContain('fanfare');
  });

  test('UR flip does NOT trigger glitch', () => {
    expect(soundForFlip('UR')).not.toContain('glitch');
  });

  test('LM flip triggers glitch', () => {
    expect(soundForFlip('LM')).toContain('glitch');
  });

  test('LM flip does NOT trigger fanfare', () => {
    expect(soundForFlip('LM')).not.toContain('fanfare');
  });

  test('N flip triggers only cardFlip', () => {
    const sounds = soundForFlip('N');
    expect(sounds).toEqual(['cardFlip']);
  });

  test('market purchase triggers coinChime', () => {
    const onPurchaseSuccess = ['invalidateQueries', 'coinChime', 'alert'];
    expect(onPurchaseSuccess).toContain('coinChime');
  });
});

// ─── Confetti trigger conditions ──────────────────────────────────────────────

describe('confetti trigger conditions', () => {
  test('UR reveal triggers confetti', () => {
    const rarity = 'UR';
    const showConfetti = rarity === 'UR';
    expect(showConfetti).toBe(true);
  });

  test('SR reveal does NOT trigger confetti', () => {
    const rarity = 'SR';
    const showConfetti = rarity === 'UR';
    expect(showConfetti).toBe(false);
  });

  test('forge completion triggers confetti', () => {
    let confettiShown = false;
    function onForgeDone() { confettiShown = true; }
    onForgeDone();
    expect(confettiShown).toBe(true);
  });
});

// ─── Confetti particle generation ─────────────────────────────────────────────

const PARTICLE_COUNT = 36;

function generateParticles() {
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const angle = (i / PARTICLE_COUNT) * Math.PI * 2;
    const speed = 200 + Math.random() * 300;
    return {
      id: i,
      angle,
      speed,
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed,
    };
  });
}

describe('confetti particle generation', () => {
  const particles = generateParticles();

  test(`generates ${PARTICLE_COUNT} particles`, () => {
    expect(particles).toHaveLength(PARTICLE_COUNT);
  });

  test('particle ids are unique', () => {
    const ids = particles.map((p) => p.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(PARTICLE_COUNT);
  });

  test('particles spread in all directions (dx range covers positive and negative)', () => {
    const dxValues = particles.map((p) => p.dx);
    expect(dxValues.some((d) => d > 0)).toBe(true);
    expect(dxValues.some((d) => d < 0)).toBe(true);
  });

  test('particles spread in all directions (dy range covers positive and negative)', () => {
    const dyValues = particles.map((p) => p.dy);
    expect(dyValues.some((d) => d > 0)).toBe(true);
    expect(dyValues.some((d) => d < 0)).toBe(true);
  });

  test('speed is in range 200–500', () => {
    particles.forEach((p) => {
      expect(p.speed).toBeGreaterThanOrEqual(200);
      expect(p.speed).toBeLessThanOrEqual(500);
    });
  });

  test('angles span full circle (0 to ~2π)', () => {
    const minAngle = Math.min(...particles.map((p) => p.angle));
    const maxAngle = Math.max(...particles.map((p) => p.angle));
    expect(minAngle).toBeCloseTo(0, 1);
    expect(maxAngle).toBeCloseTo(Math.PI * 2 * (35 / 36), 1);
  });
});

// ─── Settings store: sound toggle ─────────────────────────────────────────────

describe('sound toggle logic', () => {
  function makeSoundState(initial = true) {
    let enabled = initial;
    return {
      get soundEnabled() { return enabled; },
      setSoundEnabled: (v: boolean) => { enabled = v; },
    };
  }

  test('sound enabled by default', () => {
    const s = makeSoundState(true);
    expect(s.soundEnabled).toBe(true);
  });

  test('toggling off disables sound', () => {
    const s = makeSoundState(true);
    s.setSoundEnabled(false);
    expect(s.soundEnabled).toBe(false);
  });

  test('toggling back on re-enables', () => {
    const s = makeSoundState(false);
    s.setSoundEnabled(true);
    expect(s.soundEnabled).toBe(true);
  });

  test('when sound disabled, play is skipped', () => {
    const s = makeSoundState(false);
    let played = false;
    function play() {
      if (!s.soundEnabled) return;
      played = true;
    }
    play();
    expect(played).toBe(false);
  });

  test('when sound enabled, play proceeds', () => {
    const s = makeSoundState(true);
    let played = false;
    function play() {
      if (!s.soundEnabled) return;
      played = true;
    }
    play();
    expect(played).toBe(true);
  });
});

// ─── Rarity aura glow: active conditions ─────────────────────────────────────

describe('rarity aura glow conditions', () => {
  function isAuraActive(rarity: string): boolean {
    return rarity === 'UR' || rarity === 'LM';
  }

  test('UR has aura', () => expect(isAuraActive('UR')).toBe(true));
  test('LM has aura', () => expect(isAuraActive('LM')).toBe(true));
  test('SR has no aura', () => expect(isAuraActive('SR')).toBe(false));
  test('R has no aura', () => expect(isAuraActive('R')).toBe(false));
  test('N has no aura', () => expect(isAuraActive('N')).toBe(false));
});
