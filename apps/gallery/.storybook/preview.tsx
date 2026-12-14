import React from 'react';
global.React = React;

import type { Preview } from '@storybook/react-native-web-vite';
import { themes } from 'storybook/theming';
import { ThemeProvider } from '@reown/appkit-ui-react-native';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/
      }
    },
    // The modal background (`bg-100`) of each AppKit theme
    backgrounds: {
      options: {
        dark: { name: 'dark', value: '#121313' },
        light: { name: 'light', value: '#ffffff' }
      }
    },
    docs: {
      theme: themes.dark
    }
  },

  initialGlobals: {
    backgrounds: { value: 'dark' }
  },

  // Render the components with the AppKit theme that matches the selected background
  decorators: [
    (Story, context) => (
      <ThemeProvider themeMode={context.globals['backgrounds']?.value === 'light' ? 'light' : 'dark'}>
        <Story />
      </ThemeProvider>
    )
  ],

  tags: ['autodocs']
};

export default preview;
