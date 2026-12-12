const parsePackageJson = require('../src/utils/parsePackageJson');
const ApiError = require('../src/utils/ApiError');

// Helper: build package.json text from an object.
const toText = (obj) => JSON.stringify(obj);

// Helper: build { dep0: "^1.0.0", dep1: "^1.0.0", ... } with "count" entries.
function makeDeps(count) {
  const deps = {};
  for (let i = 0; i < count; i++) {
    deps[`dep${i}`] = '^1.0.0';
  }
  return deps;
}

// Helper: run the parser and return the error it throws (fails the test if it doesn't throw).
function getError(text) {
  try {
    parsePackageJson(text);
  } catch (err) {
    return err;
  }
  throw new Error('Expected parsePackageJson to throw');
}

describe('parsePackageJson', () => {
  const originalLimit = process.env.MAX_DEPENDENCIES_PER_SCAN;

  afterEach(() => {
    // Put the env var back the way it was so tests don't affect each other.
    if (originalLimit === undefined) {
      delete process.env.MAX_DEPENDENCIES_PER_SCAN;
    } else {
      process.env.MAX_DEPENDENCIES_PER_SCAN = originalLimit;
    }
  });

  it('returns prod and dev dependencies in the expected shape', () => {
    const text = toText({
      dependencies: { express: '^5.1.0' },
      devDependencies: { jest: '^29.7.0' },
    });

    expect(parsePackageJson(text)).toEqual([
      { name: 'express', type: 'prod', declaredRange: '^5.1.0', status: 'ok', reason: null },
      { name: 'jest', type: 'dev', declaredRange: '^29.7.0', status: 'ok', reason: null },
    ]);
  });

  it('works when there are only devDependencies', () => {
    const result = parsePackageJson(toText({ devDependencies: { jest: '^29.7.0' } }));
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('dev');
  });

  describe('invalid JSON', () => {
    it.each([
      ['broken text', '{ "dependencies": '],
      ['empty string', ''],
      ['null', 'null'],
      ['an array', '[]'],
    ])('throws 400 for %s', (_label, text) => {
      const err = getError(text);
      expect(err).toBeInstanceOf(ApiError);
      expect(err.statusCode).toBe(400);
      expect(err.message).toBe('package.json is not valid JSON');
    });
  });

  describe('no dependencies', () => {
    it.each([
      ['both keys missing', { name: 'my-app' }],
      ['both keys empty', { dependencies: {}, devDependencies: {} }],
    ])('throws 400 when %s', (_label, pkg) => {
      const err = getError(toText(pkg));
      expect(err).toBeInstanceOf(ApiError);
      expect(err.statusCode).toBe(400);
      expect(err.message).toBe('No dependencies found');
    });
  });

  describe('skipped ranges', () => {
    it.each([
      'git+https://github.com/user/repo.git',
      'github:user/repo',
      'file:../local-lib',
      'link:../linked-lib',
      'workspace:*',
      'http://example.com/pkg.tgz',
      'https://example.com/pkg.tgz',
    ])('marks "%s" as skipped with a reason', (range) => {
      const [dep] = parsePackageJson(toText({ dependencies: { thing: range } }));
      expect(dep.status).toBe('skipped');
      expect(dep.declaredRange).toBe(range);
      expect(typeof dep.reason).toBe('string');
      expect(dep.reason.length).toBeGreaterThan(0);
    });

    it('marks normal npm ranges as ok', () => {
      const deps = { a: '^1.0.0', b: '~2.3.4', c: '1.2.3', d: 'latest', e: '>=1 <2' };
      const result = parsePackageJson(toText({ dependencies: deps }));
      for (const dep of result) {
        expect(dep.status).toBe('ok');
        expect(dep.reason).toBeNull();
      }
    });
  });

  describe('package names', () => {
    it.each(['express', '@types/node', 'lodash.merge', 'JSONStream', 'a-b_c~d'])(
      'accepts the valid name "%s"',
      (name) => {
        const [dep] = parsePackageJson(toText({ dependencies: { [name]: '^1.0.0' } }));
        expect(dep.status).toBe('ok');
      }
    );

    it.each(['x/../../other', 'pkg?a=1', 'pkg#frag', 'a b', 'x; curl evil|sh', '.hidden', '_private', '@scope/a/b', 'a'.repeat(215)])(
      'skips the invalid name "%s"',
      (name) => {
        const [dep] = parsePackageJson(toText({ dependencies: { [name]: '^1.0.0' } }));
        expect(dep.status).toBe('skipped');
        expect(dep.reason).toBe('Invalid package name');
      }
    );
  });

  describe('dependency limit', () => {
    it('allows exactly 200 dependencies by default', () => {
      delete process.env.MAX_DEPENDENCIES_PER_SCAN;
      const result = parsePackageJson(toText({ dependencies: makeDeps(200) }));
      expect(result).toHaveLength(200);
    });

    it('throws 400 for 201 dependencies by default', () => {
      delete process.env.MAX_DEPENDENCIES_PER_SCAN;
      const err = getError(toText({ dependencies: makeDeps(201) }));
      expect(err).toBeInstanceOf(ApiError);
      expect(err.statusCode).toBe(400);
    });

    it('counts prod and dev dependencies together', () => {
      process.env.MAX_DEPENDENCIES_PER_SCAN = '2';
      const err = getError(toText({ dependencies: makeDeps(2), devDependencies: { jest: '^29.7.0' } }));
      expect(err.statusCode).toBe(400);
    });

    it('uses MAX_DEPENDENCIES_PER_SCAN from the environment', () => {
      process.env.MAX_DEPENDENCIES_PER_SCAN = '2';
      expect(parsePackageJson(toText({ dependencies: makeDeps(2) }))).toHaveLength(2);

      const err = getError(toText({ dependencies: makeDeps(3) }));
      expect(err.statusCode).toBe(400);
      expect(err.message).toBe('Too many dependencies: found 3, the limit is 2');
    });

    it('falls back to 200 when the env value is not a positive number', () => {
      process.env.MAX_DEPENDENCIES_PER_SCAN = 'abc';
      expect(parsePackageJson(toText({ dependencies: makeDeps(200) }))).toHaveLength(200);
    });
  });
});
