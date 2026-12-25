import { useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  isLandscape: boolean;
  isTablet: boolean;
  isWide: boolean;
  gridColumns: number;
  contentMaxWidth: number;
  modalMaxWidth: number;
}

/**
 * Dynamic layout helper for phones (portrait/landscape) and tablets (split/landscape).
 * Always derives live values from useWindowDimensions() so orientation flips update cleanly.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const shortestSide = Math.min(width, height);
  const isTablet = shortestSide >= 600 || width >= 768;
  const isWide = width >= 840;

  let gridColumns = 2;
  if (width >= 1024) {
    gridColumns = 4;
  } else if (width >= 680) {
    gridColumns = 3;
  }

  return {
    width,
    height,
    isLandscape,
    isTablet,
    isWide,
    gridColumns,
    contentMaxWidth: isTablet ? 1080 : isLandscape ? 880 : width,
    modalMaxWidth: isTablet ? 920 : isLandscape ? 780 : width,
  };
}
