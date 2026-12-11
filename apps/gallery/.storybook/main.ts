import type { StorybookConfig } from '@storybook/react-native-web-vite';

const config: StorybookConfig = {
  staticDirs: ['../public'],

  stories: ['../stories/**/*.stories.@(js|jsx|mjs|ts|tsx)'],

  addons: [
    '@storybook/addon-links',
    '@storybook/addon-docs',
    '@storybook/addon-onboarding',
    '@chromatic-com/storybook'
  ],

  framework: {
    name: '@storybook/react-native-web-vite',
    options: {}
  },

  docs: {
    defaultName: 'Docs'
  },

  typescript: {
    reactDocgen: 'react-docgen-typescript'
  }
};
export default config;
