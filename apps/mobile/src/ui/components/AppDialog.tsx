import React, { createContext, useContext, useState, ReactNode } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Svg, { Path, Circle as SvgCircle } from 'react-native-svg';
import { KeyboardSafeView } from './KeyboardSafeView';
import * as Haptics from 'expo-haptics';
import { useThemedStyles, useAppTheme, adaptColorForDark } from '../theme';

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: (inputValue?: string) => void;
}

export interface DialogOptions {
  title: string;
  message?: string;
  type?: 'info' | 'success' | 'warning' | 'danger' | 'prompt';
  inputPlaceholder?: string;
  defaultValue?: string;
  buttons?: DialogButton[];
}

interface AppDialogContextType {
  showDialog: (options: DialogOptions) => void;
  hideDialog: () => void;
}

const AppDialogContext = createContext<AppDialogContextType>({
  showDialog: () => {},
  hideDialog: () => {},
});

export const useAppDialog = () => useContext(AppDialogContext);

export const AppDialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const [dialogState, setDialogState] = useState<DialogOptions | null>(null);
  const [inputValue, setInputValue] = useState('');

  const showDialog = (options: DialogOptions) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInputValue(options.defaultValue || '');
    setDialogState(options);
  };

  const hideDialog = () => {
    setDialogState(null);
    setInputValue('');
  };

  const handleButtonPress = (btn: DialogButton) => {
    if (btn.style === 'destructive') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    const currentInput = inputValue;
    hideDialog();
    btn.onPress?.(currentInput);
  };

  const renderIcon = () => {
    const type = dialogState?.type || 'info';
    switch (type) {
      case 'success':
        return (
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#ECFDF5', __isDark, 'input') }]}>
            <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#10B981" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M20 6L9 17l-5-5" />
            </Svg>
          </View>
        );
      case 'warning':
        return (
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#FEF3C7', __isDark, 'input') }]}>
            <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <Path d="M12 9v4M12 17h.01" />
            </Svg>
          </View>
        );
      case 'danger':
        return (
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#FEE2E2', __isDark, 'input') }]}>
            <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <SvgCircle cx="12" cy="12" r="10" />
              <Path d="m15 9-6 6M9 9l6 6" />
            </Svg>
          </View>
        );
      case 'prompt':
        return (
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}>
            <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <Path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </Svg>
          </View>
        );
      case 'info':
      default:
        return (
          <View style={[styles.iconCircle, { backgroundColor: adaptColorForDark('#EFF6FF', __isDark, 'input') }]}>
            <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <SvgCircle cx="12" cy="12" r="10" />
              <Path d="M12 16v-4M12 8h.01" />
            </Svg>
          </View>
        );
    }
  };

  const buttons = dialogState?.buttons && dialogState.buttons.length > 0
    ? dialogState.buttons
    : [{ text: 'OK', style: 'default' as const }];

  return (
    <AppDialogContext.Provider value={{ showDialog, hideDialog }}>
      {children}

      <Modal
        visible={!!dialogState}
        transparent={true}
        animationType="fade"
        statusBarTranslucent={true}
        onRequestClose={hideDialog}
      >
        <KeyboardSafeView style={styles.backdrop}>
          <TouchableWithoutFeedback onPress={hideDialog}>
            <View style={styles.backdropTouchArea} />
          </TouchableWithoutFeedback>

          <View style={styles.dialogCard}>
            {/* Themed Icon */}
            {renderIcon()}

            {/* Title */}
            <Text style={styles.dialogTitle}>{dialogState?.title}</Text>

            {/* Message Body */}
            {!!dialogState?.message && (
              <Text style={styles.dialogMessage}>{dialogState.message}</Text>
            )}

            {/* Optional Input for Prompt type */}
            {dialogState?.type === 'prompt' && (
              <TextInput
                style={styles.dialogInput}
                value={inputValue}
                onChangeText={setInputValue}
                placeholder={dialogState.inputPlaceholder || 'Enter value...'}
                placeholderTextColor="#94A3B8"
                autoFocus={true}
                selectTextOnFocus={true}
              />
            )}

            {/* Buttons Row / Stack */}
            <View style={[styles.buttonContainer, buttons.length > 2 && styles.buttonStack]}>
              {buttons.map((btn, idx) => {
                const isDestructive = btn.style === 'destructive';
                const isCancel = btn.style === 'cancel';
                const isPrimary = !isDestructive && !isCancel;

                return (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.buttonBase,
                      isPrimary && styles.buttonPrimary,
                      isCancel && styles.buttonCancel,
                      isDestructive && styles.buttonDestructive,
                      buttons.length === 2 && styles.buttonHalf,
                    ]}
                    onPress={() => handleButtonPress(btn)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.buttonTextBase,
                        isPrimary && styles.buttonPrimaryText,
                        isCancel && styles.buttonCancelText,
                        isDestructive && styles.buttonDestructiveText,
                      ]}
                    >
                      {btn.text}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </KeyboardSafeView>
      </Modal>
    </AppDialogContext.Provider>
  );
};

const baseStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdropTouchArea: {
    ...StyleSheet.absoluteFillObject,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 22,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 14,
    zIndex: 10,
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#17203A',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  dialogMessage: {
    fontSize: 14,
    fontWeight: '500',
    color: '#4A5372',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  dialogInput: {
    width: '100%',
    height: 48,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 15,
    color: '#0F172A',
    marginBottom: 16,
    fontWeight: '600',
  },
  buttonContainer: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    justifyContent: 'center',
  },
  buttonStack: {
    flexDirection: 'column',
  },
  buttonBase: {
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    flexGrow: 1,
  },
  buttonHalf: {
    flex: 1,
  },
  buttonPrimary: {
    backgroundColor: '#2F5FD0',
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonCancel: {
    backgroundColor: '#F1F5F9',
  },
  buttonDestructive: {
    backgroundColor: '#FEE2E2',
  },
  buttonTextBase: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  buttonPrimaryText: {
    color: '#FFFFFF',
  },
  buttonCancelText: {
    color: '#475569',
  },
  buttonDestructiveText: {
    color: '#DC2626',
  },
});
