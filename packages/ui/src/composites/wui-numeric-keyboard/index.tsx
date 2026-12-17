import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '../../components/wui-text';
import { FlexView } from '../../layout/wui-flex';
import { useTheme } from '../../hooks/useTheme';

export interface NumericKeyboardProps {
  onKeyPress: (value: string) => void;
}

function NumericKeyboardComponent({ onKeyPress }: NumericKeyboardProps) {
  const Theme = useTheme();
  const keys = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    [',', '0', 'erase']
  ];

  const handlePress = (key: string) => {
    onKeyPress(key);
  };

  return (
    <FlexView>
      {keys.map((row, rowIndex) => (
        <FlexView
          key={`row-${rowIndex}`}
          flexDirection="row"
          justifyContent="space-around"
          style={styles.row}
        >
          {row.map(key => (
            <Pressable
              key={key}
              style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
              onPress={() => handlePress(key)}
            >
              {key === 'erase' ? (
                <Text testID="key-erase" style={[styles.keyText, { color: Theme['fg-100'] }]}>
                  ←
                </Text>
              ) : (
                <Text testID={`key-${key}`} style={[styles.keyText, { color: Theme['fg-100'] }]}>
                  {key}
                </Text>
              )}
            </Pressable>
          ))}
        </FlexView>
      ))}
    </FlexView>
  );
}

export const NumericKeyboard = memo(NumericKeyboardComponent);

const styles = StyleSheet.create({
  row: {
    marginBottom: 10
  },
  key: {
    width: 70,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center'
  },
  keyPressed: {
    // Matches the default activeOpacity of TouchableOpacity
    opacity: 0.2
  },
  keyText: {
    fontSize: 26
  }
});
