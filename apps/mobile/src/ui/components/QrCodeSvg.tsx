import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
// @ts-ignore - pure JS qrcode package ships without built-in TS declarations
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = React.memo(({
  value,
  size = 184,
  color = '#17203A',
  backgroundColor = '#FFFFFF',
}) => {
  const pathData = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'OUR-NEST', { errorCorrectionLevel: 'M' });
      const modules = qr.modules;
      const count = modules.size;
      const quiet = 2;
      const total = count + quiet * 2;
      const cell = size / total;
      const parts: string[] = [];

      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (modules.get(r, c)) {
            const x = ((c + quiet) * cell).toFixed(2);
            const y = ((r + quiet) * cell).toFixed(2);
            const w = (cell + 0.05).toFixed(2);
            parts.push(`M${x},${y}h${w}v${w}h-${w}z`);
          }
        }
      }
      return parts.join('');
    } catch {
      return '';
    }
  }, [value, size]);

  return (
    <View style={[styles.wrap, { width: size, height: size, backgroundColor }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Path d={pathData} fill={color} />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
