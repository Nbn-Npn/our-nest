import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  StatusBar,
  Linking,
} from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useThemedStyles, useAppTheme } from '../theme';

interface PrivacyPolicyModalProps {
  visible: boolean;
  onClose: () => void;
}

const SECTIONS = [
  {
    title: 'Account & Profile Data',
    body: 'When you create an OUR NEST account, we store your name, email address, chosen family role, optional phone number, and profile avatar securely in Google Firebase Authentication and Cloud Firestore so your nest members can identify and call you.',
  },
  {
    title: 'Foreground & Background Location Tracking',
    body: 'OUR NEST collects precise GPS location in the foreground and background (even when the app is closed or not in use) strictly to power live family map sharing, safe-zone arrival/departure alerts, crash detection, and SOS emergency breadcrumbs. You can pause or fuzz your location anytime using Ghost Mode.',
  },
  {
    title: 'Camera & Photos (Avatars, Chat & Vault)',
    body: 'Camera and photo library access is requested only when you choose to upload a profile picture, share a photo in Family Chat, scan a document/prescription, or add to your Family Gallery. Photos are uploaded over HTTPS to private Firebase Storage scoped to your Nest.',
  },
  {
    title: 'Microphone Usage (Voice Calls, Notes & Safety Audio)',
    body: 'Your microphone is accessed only during in-app family voice calls, when you tap to record a voice note inside Family Chat or AI Voice Mode, or during an active emergency SOS / crash alert. We never record audio passively in the background.',
  },
  {
    title: 'Family Nest Data Sharing',
    body: 'Your location, chat messages, voice notes, tasks, lists, calendar events, and notes are shared exclusively with approved members of your private Family Nest. No one can join via code or QR without acceptance by an existing member. We never sell, rent, or share personal location or family data with advertisers or data brokers.',
  },
  {
    title: 'In-App Account & Data Deletion',
    body: 'You may delete your OUR NEST account at any time from Profile -> Account & Privacy -> Delete Account, or online at https://safefamily-safety-app.web.app/delete-account.html. Deleting your account permanently removes your profile, memberships, push tokens, and Firebase Authentication credentials.',
  },
  {
    title: 'Security & Encryption',
    body: 'All data is transmitted over TLS/HTTPS and protected by Cloud Firestore and Storage Security Rules enforcing authenticated nest membership. Full policy: https://safefamily-safety-app.web.app/privacy.html · Child safety: https://safefamily-safety-app.web.app/child-safety.html · Contact: sadhananabin@gmail.com',
  },
];

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ visible, onClose }) => {
  const styles = useThemedStyles(baseStyles);
  const { isDark: __isDark } = useAppTheme();
  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <StatusBar barStyle={__isDark ? "light-content" : "dark-content"} backgroundColor={__isDark ? "#131C31" : "#FFFFFF"} />
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={onClose} activeOpacity={0.75}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={__isDark ? '#F1F5F9' : '#17203A'} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="m15 18-6-6 6-6" />
            </Svg>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Privacy & Data Safety</Text>
            <Text style={styles.headerSub}>OUR NEST transparency & Play Console disclosure</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.heroCard}>
            <View style={styles.heroIconWrap}>
              <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#0F7F72" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <Path d="m9 12 2 2 4-4" />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Your family data stays private</Text>
              <Text style={styles.heroBody}>
                No ads, no location resale, and full control over what you share and when to delete your account.
              </Text>
            </View>
          </View>

          {SECTIONS.map((s) => (
            <View key={s.title} style={styles.card}>
              <Text style={styles.sectionTitle}>{s.title}</Text>
              <Text style={styles.sectionBody}>{s.body}</Text>
            </View>
          ))}

          <View style={styles.metaCard}>
            <TouchableOpacity style={styles.metaRow} onPress={() => Linking.openURL('https://safefamily-safety-app.web.app/privacy.html').catch(() => {})}>
              <Text style={[styles.metaText, { color: '#2F5FD0', textDecorationLine: 'underline' }]}>Open Full Privacy Policy</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.metaRow} onPress={() => Linking.openURL('https://safefamily-safety-app.web.app/terms.html').catch(() => {})}>
              <Text style={[styles.metaText, { color: '#2F5FD0', textDecorationLine: 'underline' }]}>Terms of Service</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.metaRow} onPress={() => Linking.openURL('https://safefamily-safety-app.web.app/delete-account.html').catch(() => {})}>
              <Text style={[styles.metaText, { color: '#2F5FD0', textDecorationLine: 'underline' }]}>Account & Data Deletion Portal</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.metaRow} onPress={() => Linking.openURL('mailto:sadhananabin@gmail.com').catch(() => {})}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Rect x="3" y="5" width="18" height="14" rx="2" />
                <Path d="m3 7 9 6 9-6" />
              </Svg>
              <Text style={styles.metaText}>Questions: sadhananabin@gmail.com</Text>
            </TouchableOpacity>
            <View style={styles.metaRow}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#2F5FD0" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Circle cx="12" cy="12" r="10" />
                <Path d="M12 8v4l3 2" />
              </Svg>
              <Text style={styles.metaText}>Last updated: December 2026 · App v1.3.0</Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const TOP_PAD = Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 12 : 54;

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF9EF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: TOP_PAD,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: 'Fredoka-Bold',
    fontSize: 20,
    color: '#17203A',
  },
  headerSub: {
    fontFamily: 'Nunito-Regular',
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  heroIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 16,
    color: '#065F46',
    marginBottom: 4,
  },
  heroBody: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13,
    lineHeight: 19,
    color: '#047857',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    shadowColor: '#17203A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionTitle: {
    fontFamily: 'Fredoka-SemiBold',
    fontSize: 15.5,
    color: '#17203A',
    marginBottom: 6,
  },
  sectionBody: {
    fontFamily: 'Nunito-Regular',
    fontSize: 13.5,
    lineHeight: 20,
    color: '#475569',
  },
  metaCard: {
    backgroundColor: '#F3F7FF',
    borderRadius: 16,
    padding: 14,
    gap: 8,
    marginTop: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    fontFamily: 'Nunito-Bold',
    fontSize: 12.5,
    color: '#334155',
  },
});
