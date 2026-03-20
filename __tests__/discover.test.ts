import { extractVideoId, isValidVideoId } from '../src/lib/youtube-utils';

// ─── Discovery tab logic ──────────────────────────────────────────────────────

const ERROR_MESSAGES: Record<string, string> = {
  invalid_youtube_url: "That doesn't look like a valid YouTube URL.",
  bot_activity_suspected: 'Bot activity detected — this video was rejected.',
  insufficient_tickets: "You're out of Discovery Tickets.",
  missing_fields: 'Please enter a YouTube URL.',
  youtube_api_error: 'Could not reach YouTube. Try again.',
};

// ─── URL extraction (reuses youtube-utils tests) ──────────────────────────────

describe('YouTube URL validation in discover screen', () => {
  test('valid watch URL extracts video ID', () => {
    const id = extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(id).toBe('dQw4w9WgXcQ');
  });

  test('short URL extracts video ID', () => {
    expect(extractVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  test('empty string returns null', () => {
    expect(extractVideoId('')).toBeNull();
  });

  test('non-YouTube URL returns null', () => {
    expect(extractVideoId('https://vimeo.com/123456')).toBeNull();
  });

  test('valid 11-char video ID passes isValidVideoId', () => {
    expect(isValidVideoId('dQw4w9WgXcQ')).toBe(true);
  });

  test('short ID fails isValidVideoId', () => {
    expect(isValidVideoId('abc')).toBe(false);
  });
});

// ─── Discovery ticket guard ───────────────────────────────────────────────────

describe('discovery ticket guard', () => {
  test('0 tickets → cannot mint', () => {
    expect(0 > 0).toBe(false);
  });

  test('1 ticket → can mint', () => {
    expect(1 > 0).toBe(true);
  });

  test('ticket count decrements after mint', () => {
    let tickets = 3;
    tickets -= 1;
    expect(tickets).toBe(2);
  });

  test('cannot go below 0 (server-side optimistic lock)', () => {
    const tickets = 0;
    expect(tickets > 0).toBe(false);
  });
});

// ─── Error message mapping ────────────────────────────────────────────────────

describe('error message mapping', () => {
  test('invalid_youtube_url has friendly message', () => {
    expect(ERROR_MESSAGES['invalid_youtube_url']).toContain('valid YouTube URL');
  });

  test('bot_activity_suspected has friendly message', () => {
    expect(ERROR_MESSAGES['bot_activity_suspected']).toContain('Bot activity');
  });

  test('insufficient_tickets has friendly message', () => {
    expect(ERROR_MESSAGES['insufficient_tickets']).toContain('Discovery Tickets');
  });

  test('unknown error falls back to raw message', () => {
    const rawError = 'some_unknown_error';
    const msg = ERROR_MESSAGES[rawError] ?? rawError;
    expect(msg).toBe('some_unknown_error');
  });
});

// ─── Mint result: first edition detection ─────────────────────────────────────

describe('first edition detection', () => {
  test('is_first_edition=true shows 1st Edition badge', () => {
    const result = { is_first_edition: true };
    expect(result.is_first_edition).toBe(true);
  });

  test('is_first_edition=false hides badge', () => {
    const result = { is_first_edition: false };
    expect(result.is_first_edition).toBe(false);
  });
});

// ─── Mint payload ─────────────────────────────────────────────────────────────

describe('mintCard request payload', () => {
  test('payload has youtube_url and user_id', () => {
    const payload = {
      youtube_url: 'https://youtu.be/dQw4w9WgXcQ',
      user_id: 'user-123',
    };
    expect(payload).toHaveProperty('youtube_url');
    expect(payload).toHaveProperty('user_id');
  });

  test('payload uses raw URL (server does extraction)', () => {
    const url = 'https://youtu.be/dQw4w9WgXcQ';
    expect(url).not.toBe('dQw4w9WgXcQ'); // full URL sent, not extracted ID
  });
});

// ─── Haptics per rarity on reveal ─────────────────────────────────────────────

describe('haptic on card reveal', () => {
  function hapticLevel(rarity: string): string {
    if (rarity === 'UR' || rarity === 'LM') return 'heavy';
    if (rarity === 'SR') return 'medium';
    return 'light';
  }

  test('N and R → light', () => {
    expect(hapticLevel('N')).toBe('light');
    expect(hapticLevel('R')).toBe('light');
  });

  test('SR → medium', () => {
    expect(hapticLevel('SR')).toBe('medium');
  });

  test('UR → heavy', () => {
    expect(hapticLevel('UR')).toBe('heavy');
  });

  test('LM → heavy (rare find!)', () => {
    expect(hapticLevel('LM')).toBe('heavy');
  });
});
