import React from 'react';
global.React = React;

import type { Preview } from '@storybook/react-native-web-vite';
import { themes } from 'storybook/theming';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/
      }
    },
    backgrounds: {
      options: {
        dark: { name: 'dark', value: '#272A2A' },
        light: { name: 'light', value: '#EAF1F1' }
      }
    },
    docs: {
      theme: themes.dark
    }
  },

  initialGlobals: {
    backgrounds: { value: 'dark' }
  },

  tags: ['autodocs']
};

export default preview;
