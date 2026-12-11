import { useEffect, useState } from 'react';
import { Keyboard, type KeyboardEvent, type KeyboardMetrics } from 'react-native';

const emptyCoordinates = Object.freeze({
  screenX: 0,
  screenY: 0,
  width: 0,
  height: 0
});
const initialValue = {
  start: emptyCoordinates,
  end: emptyCoordinates
};

// Only iOS keyboard events report where the keyboard started
const getStartCoordinates = (e: KeyboardEvent) =>
  'startCoordinates' in e ? e.startCoordinates : undefined;

export function useKeyboard() {
  const [shown, setShown] = useState(false);
  const [coordinates, setCoordinates] = useState<{
    start: undefined | KeyboardMetrics;
    end: KeyboardMetrics;
  }>(initialValue);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  const handleKeyboardWillShow = (e: KeyboardEvent) => {
    setCoordinates({ start: getStartCoordinates(e), end: e.endCoordinates });
  };
  const handleKeyboardDidShow = (e: KeyboardEvent) => {
    setShown(true);
    setCoordinates({ start: getStartCoordinates(e), end: e.endCoordinates });
    setKeyboardHeight(e.endCoordinates.height);
  };
  const handleKeyboardWillHide = (e: KeyboardEvent) => {
    setCoordinates({ start: getStartCoordinates(e), end: e.endCoordinates });
  };
  const handleKeyboardDidHide = (e: KeyboardEvent) => {
    setShown(false);
    if (e) {
      setCoordinates({ start: getStartCoordinates(e), end: e.endCoordinates });
    } else {
      setCoordinates(initialValue);
      setKeyboardHeight(0);
    }
  };

  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', handleKeyboardWillShow),
      Keyboard.addListener('keyboardDidShow', handleKeyboardDidShow),
      Keyboard.addListener('keyboardWillHide', handleKeyboardWillHide),
      Keyboard.addListener('keyboardDidHide', handleKeyboardDidHide)
    ];

    return () => {
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, []);

  return {
    keyboardShown: shown,
    coordinates,
    keyboardHeight
  };
}
