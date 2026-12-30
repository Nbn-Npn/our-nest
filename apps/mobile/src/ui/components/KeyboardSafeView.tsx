import React, { useEffect, useState } from 'react';
import { Keyboard, KeyboardEvent, Platform, View, ViewProps } from 'react-native';

/**
 * Reliable cross-platform keyboard height hook that works inside Android <Modal>
 * dialogs (including statusBarTranslucent & Android 15 edge-to-edge) where
 * React Native's KeyboardAvoidingView fails or slightly clips bottom inputs.
 */
export function useKeyboardHeight(extraOffset: number = 0): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const rawH = e?.endCoordinates?.height || 0;
      if (rawH <= 0) {
        setKeyboardHeight(0);
        return;
      }
      if (Platform.OS === 'android') {
        // Add a crisp +14px lift above the reported keyboard height so the input bar sits cleanly above the keyboard toolbar
        setKeyboardHeight(Math.max(0, Math.round(rawH + 14 + extraOffset)));
      } else {
        setKeyboardHeight(Math.max(0, Math.round(rawH + extraOffset)));
      }
    };
    const onHide = () => {
      setKeyboardHeight(0);
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [extraOffset]);

  return keyboardHeight;
}

interface KeyboardSafeViewProps extends ViewProps {
  extraOffset?: number;
  enabled?: boolean;
  children: React.ReactNode;
}

/**
 * Drop-in replacement for KeyboardAvoidingView that reliably lifts bottom inputs
 * (like chat composers & modal forms) cleanly above the soft keyboard on Android & iOS.
 */
export const KeyboardSafeView: React.FC<KeyboardSafeViewProps> = ({
  extraOffset = 0,
  enabled = true,
  style,
  children,
  ...rest
}) => {
  const keyboardHeight = useKeyboardHeight(extraOffset);

  return (
    <View
      {...rest}
      style={[
        style,
        enabled && keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
      ]}
    >
      {children}
    </View>
  );
};
