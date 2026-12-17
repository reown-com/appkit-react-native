import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { NumericKeyboard } from '../composites/wui-numeric-keyboard';

// The shared react-native mock renders Pressable as a host 'Pressable' element,
// so its props (onPress, the style function) are what the component passed in.
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'erase'];

function getKeys(root: ReturnType<typeof render>) {
  return root.UNSAFE_getAllByType('Pressable' as any);
}

type FlatStyle = Record<string, unknown> & { opacity?: number };

function flatten(style: any): FlatStyle {
  return (Array.isArray(style) ? style : [style])
    .flat(Infinity)
    .filter(Boolean)
    .reduce((acc: FlatStyle, s: object) => ({ ...acc, ...s }), {});
}

describe('NumericKeyboard', () => {
  beforeEach(() => {
    (StyleSheet.flatten as jest.Mock).mockImplementation(flatten);
  });

  it('renders one pressable key per value, in keypad order', () => {
    const root = render(<NumericKeyboard onKeyPress={jest.fn()} />);

    expect(getKeys(root)).toHaveLength(KEYS.length);
  });

  it('calls onKeyPress with the value of each key, including the separator and erase', () => {
    const onKeyPress = jest.fn();
    const root = render(<NumericKeyboard onKeyPress={onKeyPress} />);

    getKeys(root).forEach(key => fireEvent.press(key));

    expect(onKeyPress.mock.calls.map(([value]) => value)).toEqual(KEYS);
  });

  it('dims a key to the old TouchableOpacity opacity only while it is pressed', () => {
    const root = render(<NumericKeyboard onKeyPress={jest.fn()} />);

    getKeys(root).forEach(key => {
      const { style } = key.props;
      expect(typeof style).toBe('function');

      const idle = flatten(style({ pressed: false }));
      const pressed = flatten(style({ pressed: true }));

      // Layout of the key does not change when pressed
      expect(idle).toMatchObject({ justifyContent: 'center', alignItems: 'center' });
      expect(pressed).toMatchObject({ justifyContent: 'center', alignItems: 'center' });

      expect(idle.opacity).toBeUndefined();
      expect(pressed.opacity).toBe(0.2);
    });
  });
});
