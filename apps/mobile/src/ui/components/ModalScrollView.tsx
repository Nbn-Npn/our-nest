import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, ScrollViewProps, StyleSheet } from 'react-native';

/**
 * Triggers scroll-layout refresh ticks whenever a React Native <Modal> opens or finishes its
 * Android Dialog slide-in animation (`onShow`). Prevents Android Old-Architecture ReactScrollView
 * from locking `maxScrollY = 0` on first modal open until the user taps another control.
 */
export function useModalScrollFix(visible: boolean) {
  const [modalShowTick, setModalShowTick] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setModalShowTick((t) => t + 1);
    const t1 = setTimeout(() => setModalShowTick((t) => t + 1), 120);
    const t2 = setTimeout(() => setModalShowTick((t) => t + 1), 300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [visible]);

  const handleModalShow = useCallback(() => {
    setModalShowTick((t) => t + 1);
  }, []);

  return { modalShowTick, handleModalShow };
}

export interface ModalScrollViewProps extends ScrollViewProps {
  /** Incrementing tick or boolean active state that triggers a post-attach layout re-measure. */
  refreshTrigger?: number | boolean;
}

/**
 * Drop-in ScrollView replacement for Modals and keep-alive tab panes on Android Old Architecture.
 * Performs a tiny 1dp paddingBottom re-measure nudge after mount / onShow / tab reactivation so
 * Yoga & ReactScrollView always compute real content height before the user's very first swipe.
 */
export const ModalScrollView = React.forwardRef<ScrollView, ModalScrollViewProps>(
  (
    {
      refreshTrigger,
      contentContainerStyle,
      keyboardShouldPersistTaps = 'handled',
      onScrollBeginDrag,
      ...rest
    },
    forwardedRef
  ) => {
    const innerRef = useRef<ScrollView | null>(null);
    const hasScrolledRef = useRef(false);
    const [layoutNudge, setLayoutNudge] = useState<0 | 1>(0);

    const setMergedRef = useCallback(
      (node: ScrollView | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          (forwardedRef as React.MutableRefObject<ScrollView | null>).current = node;
        }
      },
      [forwardedRef]
    );

    useEffect(() => {
      if (refreshTrigger === false) return;
      hasScrolledRef.current = false;

      const t1 = setTimeout(() => setLayoutNudge((prev) => (prev === 1 ? 0 : 1)), 80);
      const t2 = setTimeout(() => {
        if (!hasScrolledRef.current) {
          innerRef.current?.scrollTo({ y: 0, animated: false });
          innerRef.current?.flashScrollIndicators?.();
        }
      }, 180);
      const t3 = setTimeout(() => setLayoutNudge((prev) => (prev === 1 ? 0 : 1)), 200);
      const t4 = setTimeout(() => setLayoutNudge((prev) => (prev === 1 ? 0 : 1)), 360);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        clearTimeout(t4);
      };
    }, [refreshTrigger]);

    const flattened = StyleSheet.flatten(contentContainerStyle) || {};
    const basePaddingBottom =
      typeof flattened.paddingBottom === 'number'
        ? flattened.paddingBottom
        : typeof flattened.paddingVertical === 'number'
        ? flattened.paddingVertical
        : typeof flattened.padding === 'number'
        ? flattened.padding
        : 24;

    return (
      <ScrollView
        {...rest}
        ref={setMergedRef}
        collapsable={false}
        removeClippedSubviews={false}
        nestedScrollEnabled={true}
        overScrollMode={rest.overScrollMode ?? 'always'}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        contentContainerStyle={[
          contentContainerStyle,
          { paddingBottom: basePaddingBottom + layoutNudge },
        ]}
        onScrollBeginDrag={(e) => {
          hasScrolledRef.current = true;
          onScrollBeginDrag?.(e);
        }}
      />
    );
  }
);

ModalScrollView.displayName = 'ModalScrollView';
