import fs from 'fs';
import path from 'path';

const MIGRATION_DIR = path.join(__dirname, '..', 'supabase', 'migrations');

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATION_DIR, filename), 'utf-8');
}

describe('001_initial_schema.sql', () => {
  let sql: string;

  beforeAll(() => {
    sql = readMigration('001_initial_schema.sql');
  });

  const requiredTables = [
    'users',
    'cards_pool',
    'user_collection',
    'marketplace_listings',
    'p2p_trades',
    'global_thresholds',
  ];

  test.each(requiredTables)('creates table: %s', (table) => {
    expect(sql).toMatch(new RegExp(`CREATE TABLE ${table}\\s*\\(`, 'i'));
  });

  test('users table has required columns', () => {
    const usersBlock = sql.match(/CREATE TABLE users[\s\S]+?(?=CREATE TABLE)/)?.[0] ?? '';
    expect(usersBlock).toMatch(/elo_rating/);
    expect(usersBlock).toMatch(/daily_packs/);
    expect(usersBlock).toMatch(/discovery_tickets/);
    expect(usersBlock).toMatch(/coins/);
    expect(usersBlock).toMatch(/last_seen_at/);
  });

  test('cards_pool table has required columns', () => {
    const block = sql.match(/CREATE TABLE cards_pool[\s\S]+?(?=CREATE TABLE)/)?.[0] ?? '';
    expect(block).toMatch(/video_id.*PRIMARY KEY/);
    expect(block).toMatch(/thumbnail_url/);
    expect(block).toMatch(/view_count/);
    expect(block).toMatch(/calculated_atk/);
    expect(block).toMatch(/calculated_def/);
    expect(block).toMatch(/rarity_tier/);
    expect(block).toMatch(/category_id/);
    expect(block).toMatch(/upload_date/);
    expect(block).toMatch(/last_updated_at/);
  });

  test('user_collection has is_first_edition and is_foil', () => {
    const block =
      sql.match(/CREATE TABLE user_collection[\s\S]+?(?=CREATE TABLE)/)?.[0] ?? '';
    expect(block).toMatch(/is_first_edition.*BOOLEAN/i);
    expect(block).toMatch(/is_foil.*BOOLEAN/i);
  });

  test('marketplace_listings has UNIQUE constraint on collection_id', () => {
    const block =
      sql.match(/CREATE TABLE marketplace_listings[\s\S]+?(?=CREATE TABLE)/)?.[0] ?? '';
    expect(block).toMatch(/UNIQUE\s*\(collection_id\)/i);
  });

  test('p2p_trades has no_self_trade constraint', () => {
    const block = sql.match(/CREATE TABLE p2p_trades[\s\S]+?(?=CREATE TABLE)/)?.[0] ?? '';
    expect(block).toMatch(/no_self_trade/i);
    expect(block).toMatch(/proposer_id.*<>.*recipient_id/i);
  });

  test('global_thresholds is seeded with N, R, SR, UR', () => {
    expect(sql).toMatch(/'N'/);
    expect(sql).toMatch(/'R'/);
    expect(sql).toMatch(/'SR'/);
    expect(sql).toMatch(/'UR'/);
    expect(sql).toMatch(/INSERT INTO global_thresholds/i);
  });

  const requiredIndexes = [
    'idx_user_collection_user_id',
    'idx_user_collection_video_id',
    'idx_user_collection_user_video',
    'idx_cards_pool_rarity',
    'idx_listings_created_at',
    'idx_p2p_proposer_id',
    'idx_p2p_recipient_id',
  ];

  test.each(requiredIndexes)('has index: %s', (idx) => {
    expect(sql).toMatch(new RegExp(idx, 'i'));
  });

  test('RLS is enabled on all tables', () => {
    requiredTables.forEach((table) => {
      expect(sql).toMatch(
        new RegExp(`ALTER TABLE ${table}\\s+ENABLE ROW LEVEL SECURITY`, 'i'),
      );
    });
  });

  test('auth trigger created for new user signup', () => {
    expect(sql).toMatch(/handle_new_user/i);
    expect(sql).toMatch(/trg_on_auth_user_created/i);
    expect(sql).toMatch(/AFTER INSERT ON auth\.users/i);
  });
});

describe('002_rpcs.sql', () => {
  let sql: string;

  beforeAll(() => {
    sql = readMigration('002_rpcs.sql');
  });

  test('purchase_listing function exists', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION purchase_listing/i);
  });

  test('purchase_listing uses FOR UPDATE NOWAIT', () => {
    const fn =
      sql.match(/FUNCTION purchase_listing[\s\S]+?(?=CREATE OR REPLACE FUNCTION)/)?.[0] ??
      '';
    expect(fn).toMatch(/FOR UPDATE NOWAIT/i);
  });

  test('purchase_listing handles lock_not_available exception', () => {
    const fn =
      sql.match(/FUNCTION purchase_listing[\s\S]+?(?=CREATE OR REPLACE FUNCTION)/)?.[0] ??
      '';
    expect(fn).toMatch(/lock_not_available/i);
  });

  test('accept_trade function exists with ownership verification', () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION accept_trade/i);
    const fn =
      sql.match(/FUNCTION accept_trade[\s\S]+?(?=CREATE OR REPLACE FUNCTION)/)?.[0] ?? '';
    expect(fn).toMatch(/no_longer_owned/i);
  });

  test('burn_card reward scales by rarity tier', () => {
    const fn =
      sql.match(/FUNCTION burn_card[\s\S]+?(?=CREATE OR REPLACE FUNCTION)/)?.[0] ?? '';
    expect(fn).toMatch(/'N'/);
    expect(fn).toMatch(/'SR'/);
    expect(fn).toMatch(/'UR'/);
  });

  test('forge_foil requires exactly 5 cards', () => {
    const fn = sql.match(/FUNCTION forge_foil[\s\S]+?(?=GRANT|$)/)?.[0] ?? '';
    expect(fn).toMatch(/exactly_5_cards_required/i);
  });

  test('forge_foil rejects foil input cards', () => {
    const fn = sql.match(/FUNCTION forge_foil[\s\S]+?(?=GRANT|$)/)?.[0] ?? '';
    expect(fn).toMatch(/cannot_forge_foil_cards/i);
  });

  test('RPCs are granted to authenticated role', () => {
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION purchase_listing.*TO authenticated/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION accept_trade.*TO authenticated/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION burn_card.*TO authenticated/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION forge_foil.*TO authenticated/i);
  });
});
