import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { Theme } from '../theme';

interface SOSButtonProps {
  onPress: () => void;
  isSOSActive: boolean;
}

export const SOSButton: React.FC<SOSButtonProps> = ({ onPress, isSOSActive }) => {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[styles.button, isSOSActive ? styles.activeButton : styles.idleButton]}
      onPress={onPress}
    >
      <Text style={styles.text}>{isSOSActive ? 'SOS ACTIVE' : 'SOS'}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.6,
    shadowRadius: 10,
    elevation: 12,
  },
  idleButton: {
    backgroundColor: Theme.colors.danger,
    borderWidth: 3,
    borderColor: '#F87171',
  },
  activeButton: {
    backgroundColor: '#991B1B',
    borderWidth: 4,
    borderColor: '#EF4444',
  },
  text: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 1,
  },
});
