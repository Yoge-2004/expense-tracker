/**
 * @file ThemedScrollView.tsx
 * @description Drop-in ScrollView wrapper rendering the custom themed scrollbar.
 */
import React, { useState, useCallback } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
} from 'react-native';
import { Colors, ThemeColors } from '../../constants/theme';
import { useAuth } from '../../context/auth/AuthContext';
import { ThemedScrollbar } from './ThemedScrollbar';

function useSafeThemeColors(): ThemeColors {
  try {
    const auth = useAuth();
    const theme = auth?.theme || 'dark';
    return auth?.themeColors || Colors[theme];
  } catch {
    return Colors.dark;
  }
}

export interface ThemedScrollViewProps extends ScrollViewProps {
  trackColor?: string;
  thumbColor?: string;
  scrollbarInset?: number;
  containerStyle?: StyleProp<ViewStyle>;
  hideScrollbar?: boolean;
}

/**
 * A drop-in replacement for ScrollView that renders the custom website-style gold scrollbar.
 */
export const ThemedScrollView = React.forwardRef<React.ElementRef<typeof ScrollView>, ThemedScrollViewProps>(
  function ThemedScrollView(
    {
      children,
      style,
      containerStyle,
      trackColor,
      thumbColor,
      scrollbarInset = 8,
      hideScrollbar = true,
      onScroll: userOnScroll,
      onContentSizeChange: userOnContentSizeChange,
      onLayout: userOnLayout,
      scrollEventThrottle = 16,
      ...rest
    },
    ref,
  ) {
    const c = useSafeThemeColors();
    const resolvedTrack = trackColor || c.scrollTrack;
    const resolvedThumb = thumbColor || c.scrollThumb;

    const [scrollY] = useState(() => new Animated.Value(0));
    const [contentHeight, setContentHeight] = useState(0);
    const [viewHeight, setViewHeight] = useState(0);

    const handleScroll = useCallback(
      (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        scrollY.setValue(e.nativeEvent.contentOffset.y);
        userOnScroll?.(e);
      },
      [scrollY, userOnScroll],
    );

    const handleContentSizeChange = useCallback(
      (w: number, h: number) => {
        setContentHeight(h);
        userOnContentSizeChange?.(w, h);
      },
      [userOnContentSizeChange],
    );

    const handleLayout = useCallback(
      (e: LayoutChangeEvent) => {
        setViewHeight(e.nativeEvent.layout.height);
        userOnLayout?.(e);
      },
      [userOnLayout],
    );

    return (
      <View style={[styles.scrollViewContainer, containerStyle]}>
        <ScrollView
          ref={ref}
          style={style}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={scrollEventThrottle}
          onScroll={handleScroll}
          onContentSizeChange={handleContentSizeChange}
          onLayout={handleLayout}
          {...rest}
        >
          {children}
        </ScrollView>
        {!hideScrollbar && (
          <ThemedScrollbar
            scrollY={scrollY}
            contentHeight={contentHeight}
            viewHeight={viewHeight}
            trackColor={resolvedTrack}
            thumbColor={resolvedThumb}
            inset={scrollbarInset}
          />
        )}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  scrollViewContainer: {
    flex: 1,
    position: 'relative',
  },
});
