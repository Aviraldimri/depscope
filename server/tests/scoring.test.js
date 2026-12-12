const { scoreDependency, scoreProject } = require('../src/utils/scoring');

// A fixed "today" so the age rules don't depend on when the tests run.
const NOW = new Date('2026-06-01T00:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(NOW.getTime() - days * DAY_MS);

// Helper: a dependency as parsePackageJson returns it.
function makeDep(declaredRange, type = 'prod') {
  return { name: 'pkg', type, declaredRange, status: 'ok', reason: null };
}

// Helper: registry info for a healthy package whose latest version is 5.2.3.
function makeInfo(overrides = {}) {
  return {
    name: 'pkg',
    latestVersion: '5.2.3',
    versions: ['1.0.0', '2.0.0', '3.0.0', '4.0.0', '5.0.0', '5.2.0', '5.2.2', '5.2.3'],
    lastPublishAt: daysAgo(30),
    deprecated: false,
    deprecationMessage: null,
    ...overrides,
  };
}

// Helper: just the score for a range, using makeInfo with any overrides.
const scoreOf = (range, overrides) => scoreDependency(makeDep(range), makeInfo(overrides), NOW).score;

describe('scoreDependency', () => {
  it('gives 100 to an up-to-date, recently released, pinned dependency', () => {
    const row = scoreDependency(makeDep('^5.2.0'), makeInfo(), NOW);

    expect(row.resolvedVersion).toBe('5.2.3');
    expect(row.updateType).toBe('none');
    expect(row.score).toBe(100);
  });

  it('takes 5 off for a patch update', () => {
    const row = scoreDependency(makeDep('5.2.2'), makeInfo(), NOW);

    expect(row.updateType).toBe('patch');
    expect(row.score).toBe(95);
  });

  it('takes 15 off for a minor update', () => {
    const row = scoreDependency(makeDep('~5.0.0'), makeInfo(), NOW);

    expect(row.updateType).toBe('minor');
    expect(row.score).toBe(85);
  });

  it('takes 40 off for one major version behind', () => {
    const row = scoreDependency(makeDep('^4.0.0'), makeInfo(), NOW);

    expect(row.updateType).toBe('major');
    expect(row.score).toBe(60);
  });

  it('takes another 10 off for each extra major version behind', () => {
    // 2.x -> 5.x is 3 majors behind: 40 + 10 + 10 = 60 off.
    expect(scoreOf('^2.0.0')).toBe(40);
  });

  it('takes 10 off when the last release was over a year ago', () => {
    expect(scoreOf('^5.2.0', { lastPublishAt: daysAgo(400) })).toBe(90);
  });

  it('takes 25 off (not 35) when the last release was over two years ago', () => {
    expect(scoreOf('^5.2.0', { lastPublishAt: daysAgo(800) })).toBe(75);
  });

  it('takes 10 off for the "*" range', () => {
    expect(scoreOf('*')).toBe(90);
  });

  it('takes 10 off for the "latest" range and resolves it to the latest version', () => {
    const row = scoreDependency(makeDep('latest'), makeInfo(), NOW);

    expect(row.resolvedVersion).toBe('5.2.3');
    expect(row.score).toBe(90);
  });

  it('gives 0 to a deprecated package and keeps its message', () => {
    const row = scoreDependency(
      makeDep('^5.2.0'),
      makeInfo({ deprecated: true, deprecationMessage: 'Use other-pkg instead' }),
      NOW
    );

    expect(row.score).toBe(0);
    expect(row.deprecationMessage).toBe('Use other-pkg instead');
  });

  it('never goes below 0', () => {
    // 8 majors behind (-110) and over two years old (-25) would be -35 without the floor.
    const info = makeInfo({ latestVersion: '9.0.0', versions: ['1.0.0', '9.0.0'], lastPublishAt: daysAgo(800) });
    expect(scoreDependency(makeDep('^1.0.0'), info, NOW).score).toBe(0);
  });

  it('returns an error row with no score when no published version matches the range', () => {
    const row = scoreDependency(makeDep('^99.0.0'), makeInfo(), NOW);

    expect(row.resolvedVersion).toBeNull();
    expect(row.updateType).toBe('unknown');
    expect(row.status).toBe('error');
    expect(row.error).toBe('No published version matches this range');
    expect(row.score).toBeNull();
  });

  it('returns the full result row', () => {
    const row = scoreDependency(makeDep('^5.2.0', 'dev'), makeInfo(), NOW);

    expect(row).toEqual({
      name: 'pkg',
      type: 'dev',
      declaredRange: '^5.2.0',
      reason: null,
      resolvedVersion: '5.2.3',
      latestVersion: '5.2.3',
      updateType: 'none',
      lastPublishAt: daysAgo(30),
      deprecated: false,
      deprecationMessage: null,
      score: 100,
      status: 'ok',
      error: null,
    });
  });
});

describe('scoreProject', () => {
  // Helper: a minimal result row.
  const row = (score, type = 'prod', extra = {}) => ({
    type,
    score,
    status: 'ok',
    updateType: 'none',
    deprecated: false,
    lastPublishAt: daysAgo(30),
    ...extra,
  });

  it('counts prod dependencies twice as much as dev dependencies', () => {
    // (100*2 + 40*1) / 3 = 80
    const { score, grade } = scoreProject([row(100, 'prod'), row(40, 'dev')], NOW);

    expect(score).toBe(80);
    expect(grade).toBe('B');
  });

  it('ignores skipped and errored rows', () => {
    const results = [
      row(90),
      { type: 'prod', score: null, status: 'skipped' },
      { type: 'prod', score: null, status: 'error' },
    ];

    expect(scoreProject(results, NOW).score).toBe(90);
  });

  it.each([
    [90, 'A'],
    [89, 'B'],
    [75, 'B'],
    [74, 'C'],
    [60, 'C'],
    [59, 'D'],
    [40, 'D'],
    [39, 'F'],
    [0, 'F'],
  ])('gives score %i the grade %s', (score, grade) => {
    expect(scoreProject([row(score)], NOW).grade).toBe(grade);
  });

  it('returns null score and grade when nothing could be scored', () => {
    const result = scoreProject([{ type: 'prod', score: null, status: 'skipped' }], NOW);

    expect(result.score).toBeNull();
    expect(result.grade).toBeNull();
    expect(result.summary.skipped).toBe(1);
  });

  it('counts every row in the summary', () => {
    const results = [
      row(100),
      row(95, 'prod', { updateType: 'patch' }),
      row(85, 'dev', { updateType: 'minor' }),
      row(60, 'prod', { updateType: 'major', lastPublishAt: daysAgo(400) }),
      row(0, 'prod', { deprecated: true }),
      row(100, 'prod', { updateType: 'unknown' }),
      { type: 'prod', score: null, status: 'skipped' },
      { type: 'dev', score: null, status: 'error' },
    ];

    expect(scoreProject(results, NOW).summary).toEqual({
      total: 8,
      upToDate: 2,
      patch: 1,
      minor: 1,
      major: 1,
      deprecated: 1,
      stale: 1,
      skipped: 1,
      unknown: 2,
    });
  });
});
