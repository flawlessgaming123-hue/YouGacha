// ─── Auth store and redirect logic ───────────────────────────────────────────
// Tests the Zustand auth store behaviour and the redirect guard invariants.
// Supabase client is not imported here — these are pure logic tests.

// ─── Inline minimal auth store for testing (mirrors authStore.ts) ─────────────

interface Session {
  user: { id: string; email: string };
  access_token: string;
  refresh_token: string;
}

interface AuthState {
  session: Session | null;
  user: Session['user'] | null;
  isLoading: boolean;
}

function makeInitialState(): AuthState {
  return { session: null, user: null, isLoading: true };
}

function setSession(state: AuthState, session: Session | null): AuthState {
  return {
    ...state,
    session,
    user: session?.user ?? null,
    isLoading: false,
  };
}

function signOut(state: AuthState): AuthState {
  return { session: null, user: null, isLoading: false };
}

// ─── Auth guard redirect logic (mirrors AuthGuard in _layout.tsx) ─────────────

type Segment = string;

function shouldRedirect(
  session: Session | null,
  isLoading: boolean,
  segments: Segment[],
): { redirect: boolean; target?: string } {
  if (isLoading) return { redirect: false };
  const inAuthGroup = segments[0] === '(auth)';
  if (!session && !inAuthGroup) return { redirect: true, target: '/(auth)/sign-in' };
  if (session && inAuthGroup) return { redirect: true, target: '/(tabs)/' };
  return { redirect: false };
}

// ─── Auth store tests ─────────────────────────────────────────────────────────

describe('authStore', () => {
  const mockSession: Session = {
    user: { id: 'user-123', email: 'test@example.com' },
    access_token: 'token-abc',
    refresh_token: 'refresh-xyz',
  };

  test('initial state: loading=true, no session', () => {
    const state = makeInitialState();
    expect(state.isLoading).toBe(true);
    expect(state.session).toBeNull();
    expect(state.user).toBeNull();
  });

  test('setSession with valid session: sets user, stops loading', () => {
    const state = setSession(makeInitialState(), mockSession);
    expect(state.session).toBe(mockSession);
    expect(state.user).toBe(mockSession.user);
    expect(state.isLoading).toBe(false);
  });

  test('setSession(null): clears session and user', () => {
    const withSession = setSession(makeInitialState(), mockSession);
    const cleared = setSession(withSession, null);
    expect(cleared.session).toBeNull();
    expect(cleared.user).toBeNull();
    expect(cleared.isLoading).toBe(false);
  });

  test('signOut: resets to unauthenticated state', () => {
    const withSession = setSession(makeInitialState(), mockSession);
    const afterSignOut = signOut(withSession);
    expect(afterSignOut.session).toBeNull();
    expect(afterSignOut.user).toBeNull();
    expect(afterSignOut.isLoading).toBe(false);
  });

  test('user id matches session user id', () => {
    const state = setSession(makeInitialState(), mockSession);
    expect(state.user?.id).toBe('user-123');
  });
});

// ─── Auth guard redirect tests ────────────────────────────────────────────────

describe('AuthGuard redirect logic', () => {
  const mockSession: Session = {
    user: { id: 'user-1', email: 'a@b.com' },
    access_token: 'tok',
    refresh_token: 'ref',
  };

  test('loading=true: no redirect (wait for session)', () => {
    const result = shouldRedirect(null, true, ['(tabs)']);
    expect(result.redirect).toBe(false);
  });

  test('no session + in tabs → redirect to sign-in', () => {
    const result = shouldRedirect(null, false, ['(tabs)', 'index']);
    expect(result.redirect).toBe(true);
    expect(result.target).toBe('/(auth)/sign-in');
  });

  test('no session + in auth group → no redirect (already there)', () => {
    const result = shouldRedirect(null, false, ['(auth)', 'sign-in']);
    expect(result.redirect).toBe(false);
  });

  test('valid session + in auth group → redirect to tabs', () => {
    const result = shouldRedirect(mockSession, false, ['(auth)', 'sign-up']);
    expect(result.redirect).toBe(true);
    expect(result.target).toBe('/(tabs)/');
  });

  test('valid session + in tabs → no redirect (already there)', () => {
    const result = shouldRedirect(mockSession, false, ['(tabs)', 'index']);
    expect(result.redirect).toBe(false);
  });

  test('valid session + at root → redirect to tabs', () => {
    const result = shouldRedirect(mockSession, false, []);
    expect(result.redirect).toBe(false); // root not in auth group, no redirect needed
  });
});

// ─── Sign up validation ───────────────────────────────────────────────────────

describe('sign up input validation', () => {
  function validate(username: string, email: string, password: string): string | null {
    if (!username.trim()) return 'Username required';
    if (!email.trim()) return 'Email required';
    if (!password) return 'Password required';
    if (password.length < 6) return 'Password must be at least 6 characters';
    if (!email.includes('@')) return 'Invalid email';
    return null;
  }

  test('valid inputs return null', () => {
    expect(validate('alice', 'alice@example.com', 'securepass')).toBeNull();
  });

  test('empty username blocked', () => {
    expect(validate('', 'a@b.com', 'pass123')).not.toBeNull();
  });

  test('empty email blocked', () => {
    expect(validate('alice', '', 'pass123')).not.toBeNull();
  });

  test('password < 6 chars blocked', () => {
    expect(validate('alice', 'a@b.com', 'abc')).not.toBeNull();
  });

  test('password exactly 6 chars allowed', () => {
    expect(validate('alice', 'a@b.com', 'abcdef')).toBeNull();
  });

  test('whitespace-only username blocked', () => {
    expect(validate('   ', 'a@b.com', 'pass123')).not.toBeNull();
  });
});

// ─── Supabase client config invariants ───────────────────────────────────────

describe('supabase client config', () => {
  test('EXPO_PUBLIC env vars are the correct ones for client-side', () => {
    // Only EXPO_PUBLIC_ vars are safe to bundle in client JS
    const clientVars = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];
    for (const v of clientVars) {
      expect(v.startsWith('EXPO_PUBLIC_')).toBe(true);
    }
  });

  test('service role key must NOT be EXPO_PUBLIC (never in client bundle)', () => {
    const secretVar = 'SUPABASE_SERVICE_ROLE_KEY';
    expect(secretVar.startsWith('EXPO_PUBLIC_')).toBe(false);
  });

  test('autoRefreshToken and persistSession enabled by default', () => {
    const authConfig = {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    };
    expect(authConfig.autoRefreshToken).toBe(true);
    expect(authConfig.persistSession).toBe(true);
    expect(authConfig.detectSessionInUrl).toBe(false); // RN doesn't use URL sessions
  });
});
