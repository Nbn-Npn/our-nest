import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const entry = {
      timestamp: Date.now(),
      message: String(error?.message || 'Unknown error').slice(0, 300),
      stack: String(info?.componentStack || error?.stack || '').slice(0, 800),
    };
    console.warn('[AppErrorBoundary] Caught render error:', entry.message);
    AsyncStorage.setItem('@ournest_last_crash_log', JSON.stringify(entry)).catch(() => {});
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.root}>
          <View style={styles.card}>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.body}>
              Our Nest caught an unexpected screen error. Your family data and location history are safe.
            </Text>
            {this.state.errorMessage ? (
              <Text style={styles.code} numberOfLines={3}>
                {this.state.errorMessage}
              </Text>
            ) : null}
            <TouchableOpacity style={styles.btn} onPress={this.handleRecover} activeOpacity={0.85}>
              <Text style={styles.btnText}>Reload Screen</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1120',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#131C31',
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: '#24324D',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#F8FAFC',
    marginBottom: 8,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: '#94A3B8',
    marginBottom: 14,
  },
  code: {
    fontSize: 11.5,
    color: '#FCA5A5',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    padding: 10,
    borderRadius: 10,
    marginBottom: 16,
  },
  btn: {
    backgroundColor: '#2F5FD0',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
