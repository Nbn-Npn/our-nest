import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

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

interface AnimatedLogoSplashProps {
  ready: boolean;
  onFinish: () => void;
  showLoadingHint?: boolean;
}

/**
 * 100% native-driver GPU-composited splash (zero JS-thread SVG re-rasterization).
 * Finishes as soon as `ready` becomes true so cold launch stays instant and responsive.
 */
export const AnimatedLogoSplash: React.FC<AnimatedLogoSplashProps> = ({
  ready,
  onFinish,
  showLoadingHint = false,
}) => {
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(10)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const readyRef = useRef(ready);
  const introDoneRef = useRef(false);
  const mountedRef = useRef(true);
  const finishingRef = useRef(false);
  const [stillLoading, setStillLoading] = useState(false);

  const triggerFinish = () => {
    if (!mountedRef.current || finishingRef.current) return;
    finishingRef.current = true;
    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: 200,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && mountedRef.current) {
        onFinish();
      }
    });
  };

  useEffect(() => {
    readyRef.current = ready;
    if (ready && introDoneRef.current) {
      triggerFinish();
    }
  }, [ready]);

  useEffect(() => {
    mountedRef.current = true;
    finishingRef.current = false;
    introDoneRef.current = false;

    const hintTimer = setTimeout(() => {
      if (mountedRef.current && !readyRef.current) {
        setStillLoading(true);
      }
    }, 900);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 7,
          tension: 95,
          useNativeDriver: true,
        }),
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(120),
    ]).start(({ finished }) => {
      if (!finished || !mountedRef.current) return;
      introDoneRef.current = true;
      if (readyRef.current) {
        triggerFinish();
      } else {
        setStillLoading(true);
      }
    });

    return () => {
      mountedRef.current = false;
      clearTimeout(hintTimer);
      logoScale.stopAnimation();
      logoOpacity.stopAnimation();
      textOpacity.stopAnimation();
      textTranslateY.stopAnimation();
      screenOpacity.stopAnimation();
    };
  }, []);

  return (
    <Animated.View style={[styles.overlay, { opacity: screenOpacity }]} pointerEvents="auto">
      <View style={styles.centerWrap}>
        <Animated.View style={{ opacity: logoOpacity, transform: [{ scale: logoScale }] }}>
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
            <Path
              d={THREAD_PATH}
              stroke="url(#nestThreadGrad)"
              strokeWidth={22}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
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
          <Text style={styles.brandSub}>
            {stillLoading && showLoadingHint ? 'Loading your Nest...' : 'Family Safety & Shared Hub'}
          </Text>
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
