import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

const AnimatedPath = Animated.createAnimatedComponent(Path);

// Smooth continuous 3-loop OUR NEST thread logo mirroring assets/icon.png
const THREAD_PATH =
  'M 22 162 ' +
  'C 62 174, 134 114, 128 60 ' +
  'C 122 14, 62 24, 68 78 ' +
  'C 76 150, 148 188, 188 158 ' +
  'C 214 138, 212 92, 184 92 ' +
  'C 156 92, 152 142, 184 164 ' +
  'C 226 190, 294 138, 286 74 ' +
  'C 280 28, 224 34, 228 86 ' +
  'C 234 148, 296 174, 338 160';

const PATH_LENGTH = 1350;

interface AnimatedLogoSplashProps {
  ready: boolean;
  onFinish: () => void;
}

export const AnimatedLogoSplash: React.FC<AnimatedLogoSplashProps> = ({ ready, onFinish }) => {
  const dashOffset = useRef(new Animated.Value(PATH_LENGTH)).current;
  const logoScale = useRef(new Animated.Value(0.95)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(12)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const [animFinished, setAnimFinished] = useState(false);

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(dashOffset, {
          toValue: 0,
          duration: 1450,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(logoScale, {
          toValue: 1.03,
          duration: 1450,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 6,
          tension: 90,
          useNativeDriver: true,
        }),
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateY, {
          toValue: 0,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(260),
    ]).start(() => {
      setAnimFinished(true);
    });
  }, []);

  useEffect(() => {
    if (!animFinished || !ready) return;
    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: 320,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      onFinish();
    });
  }, [animFinished, ready]);

  return (
    <Animated.View style={[styles.overlay, { opacity: screenOpacity }]} pointerEvents="auto">
      <View style={styles.centerWrap}>
        <Animated.View style={{ transform: [{ scale: logoScale }] }}>
          <Svg width={270} height={165} viewBox="0 0 360 220">
            <Defs>
              <LinearGradient id="nestThreadGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                <Stop offset="0%" stopColor="#FF6B8B" />
                <Stop offset="24%" stopColor="#FF9A5C" />
                <Stop offset="45%" stopColor="#B7B87B" />
                <Stop offset="66%" stopColor="#42C89A" />
                <Stop offset="85%" stopColor="#4BAEE8" />
                <Stop offset="100%" stopColor="#7B9BFF" />
              </LinearGradient>
            </Defs>
            {/* Subtle ghost guide path */}
            <Path
              d={THREAD_PATH}
              stroke="#F3EADF"
              strokeWidth={22}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            {/* Animated weaving thread path */}
            <AnimatedPath
              d={THREAD_PATH}
              stroke="url(#nestThreadGrad)"
              strokeWidth={22}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              strokeDasharray={`${PATH_LENGTH} ${PATH_LENGTH}`}
              strokeDashoffset={dashOffset}
            />
          </Svg>
        </Animated.View>

        <Animated.View
          style={{
            opacity: textOpacity,
            transform: [{ translateY: textTranslateY }],
            alignItems: 'center',
            marginTop: 8,
          }}
        >
          <Text style={styles.brandTitle}>OUR NEST</Text>
          <Text style={styles.brandSub}>Family Safety &amp; Shared Hub</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFF9EF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    elevation: 999,
  },
  centerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 3.5,
    color: '#17203A',
  },
  brandSub: {
    marginTop: 6,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
    letterSpacing: 0.4,
  },
});
