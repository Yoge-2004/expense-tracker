/**
 * @file WallpaperCropModal.tsx
 * @description Standardized wallpaper cropper sheet using AnimatedSheetModal,
 * ModalHeader, AppButton, and theme-tinted accent surfaces (removes hardcoded black card).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors, ensureColorContrast, radius } from '../constants/theme';
import { ThemedText as Text } from './ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader, PressScale } from './ui';

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WallpaperCropModalProps {
  visible: boolean;
  uri: string | null;
  imageWidth: number;
  imageHeight: number;
  colors: ThemeColors;
  onCancel: () => void;
  onApply: (uri: string) => Promise<void> | void;
}

const MIN_SELECTION = 0.035;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const WallpaperCropModal: React.FC<WallpaperCropModalProps> = ({
  visible,
  uri,
  imageWidth,
  imageHeight,
  colors: c,
  onCancel,
  onApply,
}) => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const frameRef = useRef<React.ComponentRef<typeof View>>(null);
  const frameOffset = useRef({ x: 0, y: 0 });
  const frameSize = useRef({ width: 0, height: 0 });
  const selectionRef = useRef<CropRect | null>(null);
  const gestureRef = useRef<{ mode: 'select' | 'move' | 'resize'; start: { x: number; y: number }; original: CropRect | null } | null>(null);
  const [selection, setSelection] = useState<CropRect | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aspect = imageWidth > 0 && imageHeight > 0 ? imageWidth / imageHeight : 1;
  const maxFrameWidth = Math.max(180, Math.min(screenWidth - 44, 440));
  const maxFrameHeight = Math.max(180, Math.min(screenHeight - 330, 420));
  const frameWidth = Math.max(1, Math.min(maxFrameWidth, maxFrameHeight * aspect));
  const frameHeight = Math.max(1, frameWidth / aspect);

  useEffect(() => {
    frameSize.current = { width: frameWidth, height: frameHeight };
  }, [frameWidth, frameHeight]);

  const updateSelection = useCallback((rect: CropRect | null) => {
    selectionRef.current = rect;
    setSelection(rect);
  }, []);

  const updateSelectionRef = useRef(updateSelection);
  useEffect(() => {
    updateSelectionRef.current = updateSelection;
  }, [updateSelection]);

  useEffect(() => {
    if (visible) {
      const handle = requestAnimationFrame(() => {
        selectionRef.current = null;
        setSelection(null);
        setError(null);
        setProcessing(false);
        frameRef.current?.measureInWindow((x, y) => {
          frameOffset.current = { x, y };
        });
      });
      return () => cancelAnimationFrame(handle);
    }
  }, [visible, uri]);

  // eslint-disable-next-line react-hooks/refs
  const [panResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const size = frameSize.current;
        const point = {
          x: clamp((event.nativeEvent.pageX - frameOffset.current.x) / Math.max(1, size.width), 0, 1),
          y: clamp((event.nativeEvent.pageY - frameOffset.current.y) / Math.max(1, size.height), 0, 1),
        };
        const original = selectionRef.current;
        const nearResizeHandle = !!original &&
          Math.abs(point.x - (original.x + original.width)) < 0.09 &&
          Math.abs(point.y - (original.y + original.height)) < 0.12;
        const insideSelection = !!original && point.x >= original.x && point.x <= original.x + original.width && point.y >= original.y && point.y <= original.y + original.height;
        const mode = nearResizeHandle ? 'resize' : insideSelection ? 'move' : 'select';
        gestureRef.current = { mode, start: point, original: original ? { ...original } : null };
        if (mode === 'select') updateSelectionRef.current({ x: point.x, y: point.y, width: 0, height: 0 });
      },
      onPanResponderMove: (_, gesture) => {
        const active = gestureRef.current;
        if (!active) return;
        const size = frameSize.current;
        const point = {
          x: clamp((gesture.moveX - frameOffset.current.x) / Math.max(1, size.width), 0, 1),
          y: clamp((gesture.moveY - frameOffset.current.y) / Math.max(1, size.height), 0, 1),
        };
        const origin = active.original;
        if (active.mode === 'move' && origin) {
          updateSelectionRef.current({
            ...origin,
            x: clamp(origin.x + point.x - active.start.x, 0, 1 - origin.width),
            y: clamp(origin.y + point.y - active.start.y, 0, 1 - origin.height),
          });
          return;
        }
        if (active.mode === 'resize' && origin) {
          updateSelectionRef.current({
            ...origin,
            width: clamp(origin.width + point.x - active.start.x, MIN_SELECTION, 1 - origin.x),
            height: clamp(origin.height + point.y - active.start.y, MIN_SELECTION, 1 - origin.y),
          });
          return;
        }
        const left = Math.min(active.start.x, point.x);
        const top = Math.min(active.start.y, point.y);
        updateSelectionRef.current({
          x: left,
          y: top,
          width: Math.min(1 - left, Math.max(MIN_SELECTION, Math.abs(point.x - active.start.x))),
          height: Math.min(1 - top, Math.max(MIN_SELECTION, Math.abs(point.y - active.start.y))),
        });
      },
      onPanResponderRelease: () => { gestureRef.current = null; },
      onPanResponderTerminate: () => { gestureRef.current = null; },
    })
  );

  const applyCrop = async () => {
    if (!uri || !selection || processing) return;
    setProcessing(true);
    setError(null);
    try {
      const crop = {
        originX: Math.max(0, Math.round(selection.x * imageWidth)),
        originY: Math.max(0, Math.round(selection.y * imageHeight)),
        width: Math.max(1, Math.min(imageWidth, Math.round(selection.width * imageWidth))),
        height: Math.max(1, Math.min(imageHeight, Math.round(selection.height * imageHeight))),
      };
      const result = await ImageManipulator.manipulateAsync(
        uri,
        [{ crop }],
        { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
      );
      await onApply(result.uri);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not crop this image. Try another image.');
      setProcessing(false);
    }
  };

  const renderMasks = () => {
    if (!selection) return null;
    const left = selection.x * frameWidth;
    const top = selection.y * frameHeight;
    const selectedWidth = selection.width * frameWidth;
    const selectedHeight = selection.height * frameHeight;
    const right = frameWidth - left - selectedWidth;
    const bottom = frameHeight - top - selectedHeight;
    const maskColor = 'rgba(0, 0, 0, 0.56)';
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={{ position: 'absolute', left: 0, top: 0, right: 0, height: top, backgroundColor: maskColor }} />
        <View style={{ position: 'absolute', left: 0, top: top + selectedHeight, right: 0, height: bottom, backgroundColor: maskColor }} />
        <View style={{ position: 'absolute', left: 0, top, width: left, height: selectedHeight, backgroundColor: maskColor }} />
        <View style={{ position: 'absolute', left: left + selectedWidth, top, width: right, height: selectedHeight, backgroundColor: maskColor }} />
        <View style={{ position: 'absolute', left, top, width: selectedWidth, height: selectedHeight, borderWidth: 2, borderColor: c.primary }} />
        <View style={{ position: 'absolute', left: left + selectedWidth - 11, top: top + selectedHeight - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: c.primary, borderWidth: 2, borderColor: c.onPrimary }} />
      </View>
    );
  };

  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onCancel}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          paddingBottom: Math.max(20, insets.bottom + 14),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Crop wallpaper"
        subtitle="Drag to select, move inside, or resize from the corner"
        icon="crop-outline"
        onClose={onCancel}
      />

      {uri && (
        <View
          ref={frameRef}
          onLayout={() => frameRef.current?.measureInWindow((x, y) => { frameOffset.current = { x, y }; })}
          style={[styles.imageFrame, { width: frameWidth, height: frameHeight, backgroundColor: c.bg }]}
          {...panResponder.panHandlers}
        >
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
          {renderMasks()}
        </View>
      )}

      <View style={[styles.instructionRow, { backgroundColor: c.inputBg }]}>
        <Ionicons
          name={selection ? 'checkmark-circle-outline' : 'hand-left-outline'}
          size={16}
          color={selection ? c.success : primaryInk}
        />
        <Text style={[styles.instruction, { color: c.textMuted }]} numeric>
          {selection
            ? `${Math.round(selection.width * 100)}% × ${Math.round(selection.height * 100)}% selected`
            : 'Drag on the preview to choose a crop area'}
        </Text>
        {selection && (
          <PressScale onPress={() => updateSelection(null)}>
            <Text style={[styles.reset, { color: primaryInk }]}>Reset</Text>
          </PressScale>
        )}
      </View>

      {error && <Text style={[styles.error, { color: dangerInk }]}>{error}</Text>}

      <View style={styles.actions}>
        <AppButton
          colors={c}
          label="Cancel"
          variant="ghost"
          size="md"
          disabled={processing}
          onPress={onCancel}
          style={styles.flexOne}
        />
        <AppButton
          colors={c}
          label={processing ? 'Applying…' : 'Apply crop'}
          icon="checkmark-outline"
          variant="primary"
          size="md"
          loading={processing}
          disabled={!selection}
          onPress={() => void applyCrop()}
          style={styles.flexOne}
        />
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
    gap: 12,
  },
  imageFrame: {
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: radius.md,
  },
  instructionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  instruction: {
    flex: 1,
    fontSize: 12.5,
  },
  reset: {
    fontSize: 12.5,
    fontWeight: '700',
    paddingHorizontal: 6,
  },
  error: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
});
