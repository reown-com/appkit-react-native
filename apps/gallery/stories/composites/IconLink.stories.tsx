import type { Meta, StoryObj } from '@storybook/react-native-web-vite';

import { IconLink } from '@reown/appkit-ui-react-native';
import { themeColorOptions, colorOptions, iconOptions } from '../../utils/PresetUtils';

const meta: Meta<typeof IconLink> = {
  component: IconLink,
  args: {
    size: 'md',
    iconColor: 'fg-100',
    icon: 'copy',
    disabled: false
  },
  argTypes: {
    size: {
      options: ['sm', 'md', 'lg'],
      control: { type: 'select' }
    },
    iconColor: {
      options: ['inherit', ...colorOptions],
      control: { type: 'select' }
    },
    disabled: {
      control: { type: 'boolean' }
    },
    icon: {
      options: iconOptions,
      control: { type: 'select' }
    },
    backgroundColor: {
      options: themeColorOptions,
      control: { type: 'select' }
    },
    pressedColor: {
      options: themeColorOptions,
      control: { type: 'select' }
    }
  }
};

export default meta;
type Story = StoryObj<typeof IconLink>;

export const Default: Story = {
  render: args => (
    <IconLink
      size={args.size}
      iconColor={args.iconColor}
      backgroundColor={args.backgroundColor}
      pressedColor={args.pressedColor}
      icon={args.icon}
      disabled={args.disabled}
    />
  )
};
