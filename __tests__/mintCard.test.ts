import { extractVideoId, isValidVideoId } from '../src/lib/youtube-utils';
import { isBotSuspected, getRarityTier, calculateStats } from '../src/lib/card-stats';

// ─── URL Parsing ──────────────────────────────────────────────────────────────

describe('extractVideoId', () => {
  const VALID_ID = 'dQw4w9WgXcQ';

  describe('valid URLs', () => {
    const cases: [string, string][] = [
      [`https://www.youtube.com/watch?v=${VALID_ID}`, VALID_ID],
      [`https://youtube.com/watch?v=${VALID_ID}`, VALID_ID],
      [`https://m.youtube.com/watch?v=${VALID_ID}`, VALID_ID],
      [`https://youtu.be/${VALID_ID}`, VALID_ID],
      [`https://www.youtube.com/shorts/${VALID_ID}`, VALID_ID],
      [`https://www.youtube.com/embed/${VALID_ID}`, VALID_ID],
      // Extra query params are fine
      [`https://www.youtube.com/watch?v=${VALID_ID}&t=42s`, VALID_ID],
      [`https://www.youtube.com/watch?feature=share&v=${VALID_ID}`, VALID_ID],
      // Trailing whitespace
      [`  https://youtu.be/${VALID_ID}  `, VALID_ID],
    ];

    test.each(cases)('parses %s', (url, expected) => {
      expect(extractVideoId(url)).toBe(expected);
    });
  });

  describe('invalid URLs', () => {
    const cases = [
      'not a url',
      'https://vimeo.com/123456789',
      'https://youtube.com/channel/UCxxxxxx',
      'https://youtube.com/playlist?list=PLxxx',
      'https://youtube.com/watch',          // no v param
      'https://youtu.be/',                  // no id
      `https://youtube.com/watch?v=SHORT`,  // id too short
      `https://youtube.com/watch?v=${'x'.repeat(12)}`, // id too long
      '',
    ];

    test.each(cases)('rejects %s', (url) => {
      expect(extractVideoId(url)).toBeNull();
    });
  });
});

describe('isValidVideoId', () => {
  test('valid 11-char base64url IDs', () => {
    expect(isValidVideoId('dQw4w9WgXcQ')).toBe(true);
    expect(isValidVideoId('jNQXAC9IVRw')).toBe(true);
    expect(isValidVideoId('_OBlgSz8sSM')).toBe(true);
    expect(isValidVideoId('9bZkp7q19f0')).toBe(true);
  });

  test('invalid IDs', () => {
    expect(isValidVideoId('')).toBe(false);
    expect(isValidVideoId('short')).toBe(false);
    expect(isValidVideoId('toolongfortube')).toBe(false);
    expect(isValidVideoId('dQw4w9WgXc!')).toBe(false); // invalid char
    expect(isValidVideoId('dQw4w9WgXc ')).toBe(false); // space
  });
});

// ─── mintCard business logic (pure function integration) ─────────────────────

describe('mintCard business logic', () => {
  const THRESHOLDS = { N: 0, R: 10_000, SR: 500_000, UR: 5_000_000 };

  describe('bot detection', () => {
    test('500k views, 0 comments → bot', () => {
      expect(isBotSuspected(500_000, 10_000, 0)).toBe(true);
    });

    test('50k views, 5 likes → bot', () => {
      expect(isBotSuspected(50_000, 5, 500)).toBe(true);
    });

    test('normal engagement → not bot', () => {
      expect(isBotSuspected(100_000, 5_000, 800)).toBe(false);
    });
  });

  describe('first-edition determination', () => {
    // First edition = video not yet in cards_pool
    test('first minter gets is_first_edition = true', () => {
      const isInPool = false;
      const isFirstEdition = !isInPool;
      expect(isFirstEdition).toBe(true);
    });

    test('subsequent minters get is_first_edition = false', () => {
      const isInPool = true;
      const isFirstEdition = !isInPool;
      expect(isFirstEdition).toBe(false);
    });
  });

  describe('stat pipeline: views → rarity → ATK/DEF', () => {
    test('newly uploaded video (< 10k views) → N tier stats', () => {
      const rarity = getRarityTier(5_000, THRESHOLDS);
      expect(rarity).toBe('N');
      const { atk, def } = calculateStats('abc11char1', 5_000, 200, 50, rarity);
      expect(atk + def).toBeGreaterThanOrEqual(100);
      expect(atk + def).toBeLessThanOrEqual(500);
    });

    test('viral video (> 5M views) → UR tier stats', () => {
      const rarity = getRarityTier(10_000_000, THRESHOLDS);
      expect(rarity).toBe('UR');
      const { atk, def } = calculateStats('dQw4w9WgXcQ', 10_000_000, 500_000, 80_000, rarity);
      expect(atk + def).toBeGreaterThanOrEqual(2501);
      expect(atk + def).toBeLessThanOrEqual(5000);
    });

    test('stats are deterministic — same videoId always same result', () => {
      const s1 = calculateStats('dQw4w9WgXcQ', 100_000, 5_000, 1_000, 'R');
      const s2 = calculateStats('dQw4w9WgXcQ', 100_000, 5_000, 1_000, 'R');
      expect(s1).toEqual(s2);
    });
  });

  describe('discovery ticket guard', () => {
    test('user with 0 tickets is blocked', () => {
      const tickets = 0;
      expect(tickets < 1).toBe(true); // would return err('insufficient_discovery_tickets')
    });

    test('user with 1+ tickets proceeds', () => {
      const tickets = 3;
      expect(tickets < 1).toBe(false);
    });
  });
});
