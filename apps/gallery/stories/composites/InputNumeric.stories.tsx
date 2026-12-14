import type { Meta, StoryObj } from '@storybook/react-native-web-vite';

import { InputNumeric } from '@reown/appkit-ui-react-native';

const meta: Meta<typeof InputNumeric> = {
  component: InputNumeric,
  args: {
    disabled: false
  },
  argTypes: {
    disabled: {
      control: { type: 'boolean' },
      description: "Disable input (doesn't work on web)"
    }
  }
};

export default meta;
type Story = StoryObj<typeof InputNumeric>;

export const Default: Story = {
  render: args => <InputNumeric disabled={args.disabled} />
};
