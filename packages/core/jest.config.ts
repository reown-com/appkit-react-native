const rootConfig = require('../../jest.config');

const coreConfig = {
  ...rootConfig,
  setupFilesAfterEnv: ['./jest-setup.ts'],
  moduleNameMapper: {
    ...rootConfig.moduleNameMapper,
    // Absolute so test files (not only jest-setup.ts) can import helpers like resetControllers
    '^@shared-jest-setup$': require('path').join(__dirname, '../../jest-shared-setup.ts')
  },
  // Enforced only with --coverage (CI). Set at the measured level to catch regressions; raise it as tests are added
  coverageThreshold: {
    './src/controllers/ConnectionsController.ts': {
      statements: 77,
      branches: 71,
      functions: 85,
      lines: 80
    },
    // No branch threshold yet: no test covers a StorageUtil branch today. Add one once #606 adds its tests
    './src/utils/StorageUtil.ts': { statements: 4, functions: 6, lines: 4 }
  }
};
module.exports = coreConfig;
