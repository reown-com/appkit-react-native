const { dirname, join } = require('path');
const rootConfig = require('../../jest.config');

const commonConfig = {
  ...rootConfig,
  setupFilesAfterEnv: ['./jest-setup.ts'],
  // @solana/web3.js pulls in @solana/* packages whose React Native entry points are ESM (.mjs),
  // and jayson's own uuid copy (node_modules/jayson/node_modules/uuid) resolves to an ESM build
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|react-native-.*|@react-native-.*|@solana|jayson|uuid)/)'
  ],
  transform: {
    '^.+\\.(js|jsx|ts|tsx|mjs)$': ['babel-jest', { configFile: './babel.config.js' }]
  },
  moduleNameMapper: {
    ...rootConfig.moduleNameMapper,
    '^@shared-jest-setup$': '../../jest-shared-setup.ts',
    // Its exports only list `browser` and `node`; Metro picks the browser build, so use it here too
    '^rpc-websockets$': join(dirname(require.resolve('rpc-websockets')), 'index.browser.cjs')
  }
};
module.exports = commonConfig;
