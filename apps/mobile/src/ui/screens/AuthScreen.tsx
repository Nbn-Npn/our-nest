import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useGuardian } from '../../context/GuardianContext';
import { KeyboardSafeView } from '../components/KeyboardSafeView';
import { useAppDialog } from '../components/AppDialog';
import { GOOGLE_WEB_CLIENT_ID } from '../../core/firebase';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { useThemedStyles, useAppTheme } from '../theme';

const ROLE_OPTIONS = ['Mom', 'Dad', 'Son', 'Daughter', 'Grandparent', 'Guardian'];

function friendlyAuthError(err: any): string {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (code.includes('email-already-in-use')) return 'An account with this email already exists. Try signing in instead.';
  if (code.includes('invalid-email')) return 'Please enter a valid email address.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters long.';
  if (code.includes('wrong-password') || code.includes('invalid-credential') || code.includes('user-not-found')) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (code.includes('network-request-failed')) {
    return 'Network connection error. Please check your internet and try again.';
  }
  if (code.includes('too-many-requests')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  return msg || 'Authentication failed. Please try again.';
}

export const AuthScreen: React.FC = () => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  const { signInWithEmail, signUpWithEmail, sendPasswordReset, signInWithGoogle } = useGuardian();
  const { showDialog } = useAppDialog();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [role, setRole] = useState('Mom');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);

  const handleSubmit = async () => {
    setErrorText(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorText('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorText('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setErrorText('Please enter your full name.');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(cleanEmail, password);
      } else {
        await signUpWithEmail({
          name: name.trim(),
          email: cleanEmail,
          password,
          role,
          phone: phone.trim(),
          avatarColor: '#2F5FD0',
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      setErrorText(friendlyAuthError(err));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    showDialog({
      title: 'Reset Password',
      message: 'Enter the email address for your OUR NEST account and we will send a reset link:',
      type: 'prompt',
      inputPlaceholder: 'name@example.com',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send Link',
          onPress: async (enteredEmail) => {
            const target = (enteredEmail || email).trim();
            if (!target || !target.includes('@')) {
              setErrorText('Please enter a valid email address to reset your password.');
              return;
            }
            try {
              await sendPasswordReset(target);
              showDialog({
                title: 'Reset Email Sent',
                message: `Check ${target} for a password reset link.`,
                type: 'success',
              });
            } catch (err: any) {
              setErrorText(friendlyAuthError(err));
            }
          },
        },
      ],
    });
  };

  const handleGooglePress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setErrorText(null);
    if (!GOOGLE_WEB_CLIENT_ID) {
      showDialog({
        title: 'Google Sign-In Setup Required',
        message:
          'Google Sign-In is wired and ready, but needs to be activated in Firebase Console:\n\n1. Enable Google under Authentication -> Sign-in method\n2. Add your Android SHA-1 & SHA-256 fingerprint\n3. Paste the Web Client ID into GOOGLE_WEB_CLIENT_ID in src/core/firebase.ts\n\nYou can create an account or sign in with Email & Password right now.',
        type: 'info',
      });
      return;
    }
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code !== 'SIGN_IN_CANCELLED' && code !== '12501') {
        setErrorText(friendlyAuthError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardSafeView style={styles.root}>
      <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Header */}
        <View style={styles.brandSection}>
          <View style={styles.logoBadge}>
            <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <Path d="M9 12.5 11.2 14.7 15.5 10" stroke="#0F7F72" strokeWidth={2.3} />
            </Svg>
          </View>
          <Text style={styles.brandTitle}>OUR NEST</Text>
          <Text style={styles.brandSubtitle}>
            {mode === 'signin'
              ? 'Sign in to stay connected with your family nest'
              : 'Create your account to start live tracking, chat & calls'}
          </Text>
        </View>

        {/* Auth Card */}
        <View style={styles.card}>
          {/* Segmented Mode Switch */}
          <View style={styles.segmentWrap}>
            <TouchableOpacity
              style={[styles.segmentBtn, mode === 'signin' && styles.segmentBtnActive]}
              onPress={() => {
                setMode('signin');
                setErrorText(null);
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, mode === 'signin' && styles.segmentTextActive]}>
                Sign In
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, mode === 'signup' && styles.segmentBtnActive]}
              onPress={() => {
                setMode('signup');
                setErrorText(null);
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, mode === 'signup' && styles.segmentTextActive]}>
                Create Account
              </Text>
            </TouchableOpacity>
          </View>

          {errorText && (
            <View style={styles.errorBanner}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="10" />
                <Path d="M12 8v4M12 16h.01" />
              </Svg>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          )}

          {mode === 'signup' && (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Full Name</Text>
                <View style={styles.inputRow}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Circle cx="12" cy="8" r="4" />
                    <Path d="M4 20a8 8 0 0 1 16 0" />
                  </Svg>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Sarah Sharma"
                    placeholderTextColor="#94A3B8"
                    value={name}
                    onChangeText={setName}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Your Role</Text>
                <View style={styles.roleWrap}>
                  {ROLE_OPTIONS.map((opt) => {
                    const active = role === opt;
                    return (
                      <TouchableOpacity
                        key={opt}
                        style={[styles.roleChip, active && styles.roleChipActive]}
                        onPress={() => setRole(opt)}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                          {opt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Phone Number (for calls & SOS)</Text>
                <View style={styles.inputRow}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                  </Svg>
                  <TextInput
                    style={styles.input}
                    placeholder="+977 98XXXXXXXX"
                    placeholderTextColor="#94A3B8"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>
            </>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email Address</Text>
            <View style={styles.inputRow}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Rect x="3" y="5" width="18" height="14" rx="2" />
                <Path d="m3 7 9 6 9-6" />
              </Svg>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor="#94A3B8"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.inputRow}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Rect x="4" y="11" width="16" height="10" rx="2" />
                <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </Svg>
              <TextInput
                style={styles.input}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                placeholderTextColor="#94A3B8"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((p) => !p)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  {showPassword ? (
                    <>
                      <Path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <Path d="M1 1l22 22" />
                    </>
                  ) : (
                    <>
                      <Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <Circle cx="12" cy="12" r="3" />
                    </>
                  )}
                </Svg>
              </TouchableOpacity>
            </View>
          </View>

          {mode === 'signin' && (
            <TouchableOpacity style={styles.forgotBtn} onPress={handleForgotPassword} activeOpacity={0.7}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          )}

          {/* Primary Action */}
          <TouchableOpacity
            style={[styles.primaryBtn, busy && { opacity: 0.7 }]}
            onPress={handleSubmit}
            disabled={busy}
            activeOpacity={0.85}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === 'signin' ? 'Sign In' : 'Create Account'}
              </Text>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Google Sign-In Button */}
          <TouchableOpacity
            style={styles.googleBtn}
            onPress={handleGooglePress}
            disabled={busy}
            activeOpacity={0.82}
          >
            <Svg width={19} height={19} viewBox="0 0 24 24">
              <Path fill="#4285F4" d="M23.49 12.27c0-.85-.07-1.68-.21-2.48H12v4.69h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.83z" />
              <Path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24z" />
              <Path fill="#FBBC05" d="M5.28 14.28A7.21 7.21 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1z" />
              <Path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1c.95-2.85 3.6-4.97 6.72-4.97z" />
            </Svg>
            <Text style={styles.googleBtnText}>Continue with Google</Text>
          </TouchableOpacity>
        </View>

        {/* Footer Privacy Link */}
        <TouchableOpacity style={styles.privacyFooter} onPress={() => setShowPrivacy(true)} activeOpacity={0.7}>
          <Text style={styles.privacyFooterText}>
            By continuing, you agree to our{' '}
            <Text style={styles.privacyFooterLink}>Privacy Policy & Data Safety</Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <PrivacyPolicyModal visible={showPrivacy} onClose={() => setShowPrivacy(false)} />
    </KeyboardSafeView>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 22 : 64;

const baseStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFF9EF',
  },
  scrollContent: {
    paddingTop: TOP_PAD,
    paddingHorizontal: 18,
    paddingBottom: 36,
    flexGrow: 1,
    justifyContent: 'center',
  },
  brandSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#F3F7FF',
    borderWidth: 1.5,
    borderColor: '#DCE6FA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  brandTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 28,
    color: '#17203A',
    letterSpacing: 0.6,
  },
  brandSubtitle: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    gap: 12,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#F3F7FF',
    borderRadius: 14,
    padding: 4,
    marginBottom: 2,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  segmentText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 13.5,
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#2F5FD0',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#B91C1C',
    lineHeight: 17,
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#334155',
    marginLeft: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 46,
  },
  input: {
    flex: 1,
    fontFamily: 'Nunito-SemiBold',
    fontSize: 14,
    color: '#17203A',
    paddingVertical: 0,
  },
  roleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  roleChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F3F7FF',
    borderWidth: 1.2,
    borderColor: '#DCE6FA',
  },
  roleChipActive: {
    backgroundColor: '#2F5FD0',
    borderColor: '#2F5FD0',
  },
  roleChipText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#475569',
  },
  roleChipTextActive: {
    color: '#FFFFFF',
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    marginTop: -4,
  },
  forgotText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#2F5FD0',
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: '#2F5FD0',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#2F5FD0',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontFamily: 'Nunito-ExtraBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  dividerText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12,
    color: '#94A3B8',
  },
  googleBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.3,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBtnText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 14,
    color: '#17203A',
  },
  privacyFooter: {
    marginTop: 18,
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  privacyFooterText: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  privacyFooterLink: {
    fontFamily: 'Nunito-Bold',
    color: '#2F5FD0',
  },
});
