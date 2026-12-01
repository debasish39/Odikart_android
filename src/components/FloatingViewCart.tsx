
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

export type FloatingViewCartProps = {
  itemCount: number;
  previewImages?: string[];
  accentColor?: string;
  onPress: () => void;
  minimumItems?: number;
  bottomOffset?: number;
  reduceMotion?: boolean;
  label?: string;
};

/** Reusable category-themed floating cart CTA. */
export default function FloatingViewCart({
  itemCount,
  previewImages = [],
  accentColor = "#312E81",
  onPress,
  minimumItems = 1,
  bottomOffset,
  reduceMotion = false,
  label = "View cart",
}: FloatingViewCartProps) {
  const entrance = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (itemCount >= minimumItems) {
      Animated.spring(entrance, {
        toValue: 1,
        speed: 12,
        bounciness: 7,
        useNativeDriver: true,
      }).start();
    } else {
      entrance.setValue(0);
    }
  }, [itemCount, minimumItems, entrance]);

  useEffect(() => {
    if (reduceMotion || itemCount < minimumItems) {
      shine.stopAnimation();
      shine.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(500),
        Animated.timing(shine, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(shine, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

    loop.start();
    return () => loop.stop();
  }, [shine, reduceMotion, itemCount, minimumItems]);

  if (itemCount < minimumItems) return null;

  const preview = previewImages.filter(Boolean).slice(0, 3);
  const safeBottom =
    bottomOffset ?? (Platform.OS === "ios" ? 100 : 96);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom: safeBottom,
          opacity: entrance,
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [48, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${itemCount} ${
          itemCount === 1 ? "item" : "items"
        }`}
        style={({ pressed }) => [
          styles.bar,
          { backgroundColor: accentColor },
          pressed && styles.pressed,
        ]}
      >
        {/* Dynamic category gradient */}
        <LinearGradient
          pointerEvents="none"
          colors={[accentColor, accentColor, accentColor]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Subtle top highlight */}
        <View pointerEvents="none" style={styles.topGloss} />

        {/* Cart preview images */}
        <View style={styles.images}>
          {preview.length === 0 ? (
            <View style={styles.imageFallback}>
              <Ionicons name="bag-handle-outline" size={15} color="#fff" />
            </View>
          ) : (
            preview.map((uri, i) => (
              <View
                key={`${uri}-${i}`}
                style={[
                  styles.imageWrap,
                  i > 0 && { marginLeft: -12 },
                ]}
              >
                <ExpoImage
                  source={{ uri }}
                  style={{ width: "100%", height: "100%" }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              </View>
            ))
          )}
        </View>

        {/* Cart information */}
        <View style={styles.info}>
          <Text style={styles.title}>{label}</Text>
          <Text style={styles.subtitle}>
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </Text>
        </View>

        {/* Dynamic arrow color */}
        <View style={styles.arrow}>
          <Ionicons
            name="arrow-forward"
            size={15}
            color={accentColor}
          />
        </View>

        {/* Shine effect inside the cart only */}
        {!reduceMotion && (
          <ShineLayer value={shine} from={-80} to={320} height={72} />
        )}
      </Pressable>
    </Animated.View>
  );
}

function ShineLayer({
  value,
  from = -80,
  to = 320,
  height = 72,
}: {
  value: Animated.Value;
  from?: number;
  to?: number;
  height?: number;
}) {
  const p = Animated.modulo(value, 1);

  const translateX = p.interpolate({
    inputRange: [0, 1],
    outputRange: [from, to],
  });

  const opacity = p.interpolate({
    inputRange: [0, 0.1, 0.3, 0.45, 0.6, 1],
    outputRange: [0, 0, 0.35, 0.6, 0, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shine,
        {
          height,
          opacity,
          transform: [{ translateX }, { rotate: "18deg" }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 900,
    paddingHorizontal: 20,
  },

  bar: {
    width: "100%",
    maxWidth: 230,
    minHeight: 54,
    paddingLeft: 11,
    paddingRight: 9,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },

  pressed: {
    transform: [{ scale: 0.97 }],
  },

  topGloss: {
    position: "absolute",
    left: 2,
    right: 2,
    top: 2,
    height: 18,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: "rgba(255,255,255,0.13)",
  },

  images: {
    minWidth: 42,
    height: 38,
    flexDirection: "row",
    alignItems: "center",
  },

  imageWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 0.5,
    borderColor: "transparent",
  },

  imageFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 2,
    borderColor: "#fff",
  },

  info: {
    flex: 1,
    marginLeft: 8,
  },

  title: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: -0.15,
  },

  subtitle: {
    marginTop: 2,
    color: "rgba(255,255,255,0.9)",
    fontSize: 9.5,
    fontWeight: "700",
  },

  arrow: {
    width: 33,
    height: 33,
    borderRadius: 17,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },

  shine: {
    position: "absolute",
    left: 0,
    width: 54,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.48)",
  },
});
