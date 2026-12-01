import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ActivityIndicator,
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import Svg, {
  Circle,
  Defs,
  Mask,
  Path,
  Rect,
} from "react-native-svg";

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

import api from "../../api/api";
import { colors } from "../../theme/colors";

/* =========================================================
   TYPES
========================================================= */

type IconName = keyof typeof Ionicons.glyphMap;

type Coupon = {
  _id?: string;
  code: string;
  discountType?: "PERCENTAGE" | "FIXED" | string;
  discountValue?: number;
  minOrderAmount?: number;
  maxDiscount?: number | null;
  expiryDate?: string | null;
  isActive?: boolean;
};

type ScratchPoint = {
  x: number;
  y: number;
};

/* =========================================================
   CONSTANTS
========================================================= */

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const CARD_HORIZONTAL_MARGIN = 12;

const SCRATCH_WIDTH = Math.min(
  SCREEN_WIDTH - CARD_HORIZONTAL_MARGIN * 2,
  430
);

const SCRATCH_HEIGHT = 228;

const SCRATCH_BRUSH_SIZE = 42;

const REVEAL_THRESHOLD = 42;

/* =========================================================
   HELPERS
========================================================= */

const money = (value: unknown) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;

const formatExpiry = (value?: string | null) => {
  if (!value) return "No expiry";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "No expiry";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const isExpired = (coupon: Coupon) => {
  if (!coupon.expiryDate) return false;

  const expiry = new Date(coupon.expiryDate).getTime();

  return Number.isFinite(expiry) && expiry <= Date.now();
};

const getDiscountText = (coupon: Coupon) => {
  const value = Number(coupon.discountValue || 0);

  if (coupon.discountType === "PERCENTAGE") {
    return `${value}% OFF`;
  }

  return `${money(value)} OFF`;
};

const getDiscountShortText = (coupon: Coupon) => {
  const value = Number(coupon.discountValue || 0);

  if (coupon.discountType === "PERCENTAGE") {
    return `${value}%`;
  }

  return money(value);
};

const getDescription = (coupon: Coupon) => {
  const discount = getDiscountText(coupon);

  const minimum = Number(coupon.minOrderAmount || 0);

  if (minimum > 0) {
    return `${discount} on orders above ${money(minimum)}`;
  }

  return `${discount} on your order`;
};

const getRewardTitle = (coupon: Coupon) => {
  if (coupon.discountType === "PERCENTAGE") {
    return `YOU WON ${Number(coupon.discountValue || 0)}% OFF`;
  }

  return `YOU WON ${money(coupon.discountValue)} OFF`;
};

/* =========================================================
   HAPTIC
========================================================= */

const triggerHaptic = async (
  type:
    | "light"
    | "medium"
    | "success"
    | "selection" = "light"
) => {
  try {
    if (type === "success") {
      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      );
      return;
    }

    if (type === "medium") {
      await Haptics.impactAsync(
        Haptics.ImpactFeedbackStyle.Medium
      );
      return;
    }

    if (type === "selection") {
      await Haptics.selectionAsync();
      return;
    }

    await Haptics.impactAsync(
      Haptics.ImpactFeedbackStyle.Light
    );
  } catch {
    // Haptics are optional.
  }
};

/* =========================================================
   SKELETON
========================================================= */

function CouponSkeleton() {
  const opacity = useRef(
    new Animated.Value(0.45)
  ).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();

    return () => animation.stop();
  }, [opacity]);

  return (
    <View style={styles.skeletonContainer}>
      <Animated.View
        style={[
          styles.skeletonHeader,
          { opacity },
        ]}
      />

      <Animated.View
        style={[
          styles.skeletonHero,
          { opacity },
        ]}
      />

      {[1, 2].map((item) => (
        <Animated.View
          key={item}
          style={[
            styles.skeletonScratchCard,
            { opacity },
          ]}
        >
          <View style={styles.skeletonScratchInner} />

          <View style={styles.skeletonLineLarge} />

          <View style={styles.skeletonLineSmall} />
        </Animated.View>
      ))}
    </View>
  );
}

/* =========================================================
   SCRATCH CARD
========================================================= */

function ScratchCard({
  coupon,
  onCopy,
  onReveal,
  initialRevealed = false,
  disabled = false,
}: {
  coupon: Coupon;
  onCopy: (code: string) => void;
  onReveal?: (code: string) => void;
  initialRevealed?: boolean;
  disabled?: boolean;
}) {
  const [points, setPoints] = useState<ScratchPoint[]>([]);
  const [scratchPercent, setScratchPercent] =
    useState(0);

  const [revealed, setRevealed] =
    useState(initialRevealed);

  const [copied, setCopied] =
    useState(false);

  const [scratching, setScratching] =
    useState(false);

  // If this coupon was already revealed in a previous session, render the
  // reward content fully visible immediately (no reveal animation is needed).
  const revealScale = useRef(
    new Animated.Value(initialRevealed ? 1 : 0.85)
  ).current;

  const revealOpacity = useRef(
    new Animated.Value(initialRevealed ? 1 : 0)
  ).current;

  const shine = useRef(
    new Animated.Value(-1)
  ).current;

  const scratchPulse = useRef(new Animated.Value(0)).current;
  const handFloat = useRef(new Animated.Value(0)).current;

  // Keep the reveal layer in sync with persisted reveal state. This prevents
  // invisible reward text when initialRevealed becomes true after hydration.
  useEffect(() => {
    if (initialRevealed) {
      revealScale.setValue(1);
      revealOpacity.setValue(1);
      setRevealed(true);
    }
  }, [initialRevealed, revealScale, revealOpacity]);


  useEffect(() => {
    if (revealed || unavailable) return;
    const pulseLoop = Animated.loop(Animated.sequence([
      Animated.timing(scratchPulse, { toValue: 1, duration: 850, useNativeDriver: true }),
      Animated.timing(scratchPulse, { toValue: 0, duration: 850, useNativeDriver: true }),
    ]));
    const handLoop = Animated.loop(Animated.sequence([
      Animated.timing(handFloat, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(handFloat, { toValue: 0, duration: 650, useNativeDriver: true }),
    ]));
    pulseLoop.start(); handLoop.start();
    return () => { pulseLoop.stop(); handLoop.stop(); };
  }, [revealed, unavailable, scratchPulse, handFloat]);

  const scratchedCells = useRef(
    new Set<string>()
  ).current;

  const lastPoint = useRef<ScratchPoint | null>(
    null
  );

  const cardWidth = SCRATCH_WIDTH;
  const cardHeight = SCRATCH_HEIGHT;
  const expired = isExpired(coupon);
  const unavailable = disabled || expired || coupon.isActive === false;

  const revealCard = useCallback(async () => {
    if (revealed || unavailable) return;

    setRevealed(true);
    setScratchPercent(100);
    onReveal?.(String(coupon.code || "").toUpperCase());

    await triggerHaptic("success");

    Animated.parallel([
      Animated.spring(revealScale, {
        toValue: 1,
        friction: 7,
        tension: 80,
        useNativeDriver: true,
      }),

      Animated.timing(revealOpacity, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.loop(
      Animated.timing(shine, {
        toValue: 1,
        duration: 1500,
        useNativeDriver: true,
      })
    ).start();
  }, [
    revealed,
    unavailable,
    onReveal,
    coupon.code,
    revealOpacity,
    revealScale,
    shine,
  ]);

  const addScratchPoint = useCallback(
    (point: ScratchPoint) => {
      if (revealed || unavailable) return;

      const x = Math.max(
        0,
        Math.min(cardWidth, point.x)
      );

      const y = Math.max(
        0,
        Math.min(cardHeight, point.y)
      );

      const gridSize = 24;

      const startX = Math.max(
        0,
        Math.floor(
          (x - SCRATCH_BRUSH_SIZE) /
            gridSize
        )
      );

      const endX = Math.min(
        Math.ceil(cardWidth / gridSize),
        Math.ceil(
          (x + SCRATCH_BRUSH_SIZE) /
            gridSize
        )
      );

      const startY = Math.max(
        0,
        Math.floor(
          (y - SCRATCH_BRUSH_SIZE) /
            gridSize
        )
      );

      const endY = Math.min(
        Math.ceil(cardHeight / gridSize),
        Math.ceil(
          (y + SCRATCH_BRUSH_SIZE) /
            gridSize
        )
      );

      for (
        let gridX = startX;
        gridX <= endX;
        gridX++
      ) {
        for (
          let gridY = startY;
          gridY <= endY;
          gridY++
        ) {
          const cellCenterX =
            gridX * gridSize;

          const cellCenterY =
            gridY * gridSize;

          const distance = Math.sqrt(
            Math.pow(cellCenterX - x, 2) +
              Math.pow(cellCenterY - y, 2)
          );

          if (
            distance <=
            SCRATCH_BRUSH_SIZE * 1.4
          ) {
            scratchedCells.add(
              `${gridX}-${gridY}`
            );
          }
        }
      }

      const totalCells =
        Math.ceil(
          cardWidth / gridSize
        ) *
        Math.ceil(
          cardHeight / gridSize
        );

      const percentage = Math.min(
        100,
        Math.round(
          (scratchedCells.size /
            totalCells) *
            100
        )
      );

      setScratchPercent(
        Math.max(
          scratchPercent,
          percentage
        )
      );

      setPoints((current) => {
        const next = [
          ...current,
          { x, y },
        ];

        if (next.length > 180) {
          return next.slice(-180);
        }

        return next;
      });

      if (
        percentage >=
        REVEAL_THRESHOLD
      ) {
        revealCard();
      }
    },
    [
      cardHeight,
      cardWidth,
      revealCard,
      revealed,
      unavailable,
      scratchedCells,
      scratchPercent,
    ]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () =>
          !revealed && !unavailable,

        onMoveShouldSetPanResponder: () =>
          !revealed && !unavailable,

        onPanResponderGrant: (event) => {
          if (revealed || unavailable) return;

          setScratching(true);

          const {
            locationX,
            locationY,
          } = event.nativeEvent;

          lastPoint.current = {
            x: locationX,
            y: locationY,
          };

          addScratchPoint({
            x: locationX,
            y: locationY,
          });

          triggerHaptic("light");
        },

        onPanResponderMove: (event) => {
          if (revealed || unavailable) return;

          const {
            locationX,
            locationY,
          } = event.nativeEvent;

          const nextPoint = {
            x: locationX,
            y: locationY,
          };

          const previous =
            lastPoint.current;

          if (previous) {
            const distance = Math.sqrt(
              Math.pow(
                nextPoint.x -
                  previous.x,
                2
              ) +
                Math.pow(
                  nextPoint.y -
                    previous.y,
                  2
                )
            );

            if (distance < 3) {
              return;
            }
          }

          lastPoint.current =
            nextPoint;

          addScratchPoint(
            nextPoint
          );
        },

        onPanResponderRelease: () => {
          setScratching(false);
          lastPoint.current = null;
        },

        onPanResponderTerminate: () => {
          setScratching(false);
          lastPoint.current = null;
        },
      }),
    [addScratchPoint, revealed, unavailable]
  );

  const pathData = useMemo(() => {
    if (!points.length) {
      return "";
    }

    if (points.length === 1) {
      const point = points[0];

      return `
        M ${point.x} ${point.y}
        L ${point.x + 0.1} ${point.y + 0.1}
      `;
    }

    let path = `M ${points[0].x} ${points[0].y}`;

    for (let i = 1; i < points.length; i++) {
      path += ` L ${points[i].x} ${points[i].y}`;
    }

    return path;
  }, [points]);

  const handleCopy = async () => {
    const code = String(
      coupon.code || ""
    ).toUpperCase();

    if (!code) return;

    await Clipboard.setStringAsync(code);

    setCopied(true);

    await triggerHaptic("selection");

    onCopy(code);

    setTimeout(() => {
      setCopied(false);
    }, 1800);
  };

  const expiryText = isExpired(
    coupon
  )
    ? "Expired"
    : coupon.expiryDate
    ? `Valid until ${formatExpiry(
        coupon.expiryDate
      )}`
    : "No expiry";

  return (
    <View
      style={[
        styles.rewardCard,
        unavailable && styles.rewardCardDisabled,
      ]}
    >
      {unavailable ? (
        <View style={styles.expiredOverlay} pointerEvents="none">
          <View style={styles.expiredOverlayIcon}>
            <Ionicons
              name={expired ? "time-outline" : "lock-closed-outline"}
              size={25}
              color="#718096"
            />
          </View>
          <Text style={styles.expiredOverlayTitle}>
            {expired ? "Offer expired" : "Offer unavailable"}
          </Text>
          <Text style={styles.expiredOverlayText}>
            {expired
              ? "This Odikart reward is no longer valid and cannot be scratched or used."
              : "This reward is currently unavailable."}
          </Text>
          <View style={styles.expiredStatusPill}>
            <Ionicons name="close-circle" size={13} color="#718096" />
            <Text style={styles.expiredStatusText}>NOT AVAILABLE</Text>
          </View>
        </View>
      ) : null}
      {/* =================================================
          TOP BRANDING
      ================================================= */}

      <View style={[styles.rewardHeader, unavailable && styles.rewardHeaderDisabled]}>
        <View style={styles.rewardBrand}>
          <View style={styles.rewardBrandIcon}>
            <Ionicons
              name="gift"
              size={17}
              color="#FFFFFF"
            />
          </View>

          <View>
            <Text
              style={styles.rewardBrandTitle}
            >
              Odikart Rewards
            </Text>

            <Text
              style={styles.rewardBrandSubtitle}
            >
              Exclusive offer for you
            </Text>
          </View>
        </View>

        <View
          style={styles.limitedBadge}
        >
          <Ionicons
            name={unavailable ? "close-circle" : "sparkles"}
            size={11}
            color={unavailable ? "#718096" : "#B56B1E"}
          />

          <Text
            style={[
              styles.limitedBadgeText,
              unavailable && styles.limitedBadgeTextDisabled,
            ]}
          >
            {unavailable ? (expired ? "EXPIRED" : "UNAVAILABLE") : "SPECIAL"}
          </Text>
        </View>
      </View>

      {/* =================================================
          SCRATCH AREA
      ================================================= */}

      <View
        style={[
          styles.scratchWrapper,
          {
            width: cardWidth,
            height: cardHeight,
          },
        ]}
        {...(!unavailable ? panResponder.panHandlers : {})}
      >
        {/* REWARD UNDER SCRATCH */}

        <View
          style={[
            styles.rewardReveal,
            {
              width: cardWidth,
              height: cardHeight,
            },
          ]}
        >
          <Animated.View
            style={[
              styles.revealContent,
              {
                // Once revealed, force the reward layer fully visible.
                // This avoids invisible text caused by stale Animated values.
                opacity: revealed ? 1 : revealOpacity,
                transform: [
                  { scale: revealed ? 1 : revealScale },
                ],
              },
            ]}
          >
            <View
              style={styles.winnerIcon}
            >
              <Ionicons
                name="trophy"
                size={26}
                color="#F59E0B"
              />
            </View>

            <Text
              style={styles.youWonText}
            >
              🎉 YOU WON!
            </Text>

            <Text
              style={styles.discountBig}
            >
              {getDiscountShortText(
                coupon
              )}
            </Text>

            <Text
              style={styles.discountOff}
            >
              {coupon.discountType ===
              "PERCENTAGE"
                ? "OFF"
                : "OFF YOUR ORDER"}
            </Text>

            <Text
              style={styles.rewardDescription}
            >
              {getDescription(
                coupon
              )}
            </Text>
          </Animated.View>
        </View>

        {/* =================================================
            SCRATCH MASK
        ================================================= */}

        {!revealed ? (
          <View
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          >
            <Svg
              width={cardWidth}
              height={cardHeight}
            >
              <Defs>
                <Mask
                  id="scratchMask"
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                >
                  <Rect
                    x="0"
                    y="0"
                    width="100%"
                    height="100%"
                    fill="white"
                  />

                  {pathData ? (
                    <Path
                      d={pathData}
                      stroke="black"
                      strokeWidth={
                        SCRATCH_BRUSH_SIZE
                      }
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  ) : null}

                  {points.map(
                    (point, index) => (
                      <Circle
                        key={`${point.x}-${point.y}-${index}`}
                        cx={point.x}
                        cy={point.y}
                        r={
                          SCRATCH_BRUSH_SIZE /
                          2
                        }
                        fill="black"
                      />
                    )
                  )}
                </Mask>
              </Defs>

              {/* Scratch coating */}

              <Rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill="#3821A5"
                mask="url(#scratchMask)"
              />

              {/* Metallic shine */}

              <Rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                fill="#FFC46B"
                opacity={0.25}
                mask="url(#scratchMask)"
              />
            </Svg>

            {/* Scratch content */}

            <View
              style={styles.scratchOverlayContent}
              pointerEvents="none"
            >
              <Animated.View
                style={[styles.scratchGiftCircle, {
                  transform: [{ scale: scratchPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }],
                  borderColor: scratchPulse.interpolate({ inputRange: [0, 1], outputRange: ["rgba(255,255,255,0.35)", "rgba(255,255,255,0.8)"] }),
                }]}
              >
                <Ionicons name="gift-outline" size={34} color="#FFFFFF" />
              </Animated.View>

              <Text
                style={styles.scratchTitle}
              >
                SCRATCH TO REVEAL
              </Text>

              <Text
                style={styles.scratchSubtitle}
              >
                Scratch anywhere to reveal
                your exclusive reward
              </Text>

              <Animated.View
                style={[styles.scratchFinger, {
                  transform: [{ translateY: handFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }],
                }]}
              >
                <Ionicons
                  name="hand-left-outline"
                  size={17}
                  color="#FFFFFF"
                />

                <Text
                  style={
                    styles.scratchFingerText
                  }
                >
                  {scratching
                    ? "Keep scratching..."
                    : "Swipe with your finger"}
                </Text>
              </Animated.View>
            </View>
          </View>
        ) : null}

        {/* =================================================
            PROGRESS
        ================================================= */}

        {!revealed ? (
          <View
            style={styles.progressContainer}
            pointerEvents="none"
          >
            <View
              style={
                styles.progressTrack
              }
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(
                      scratchPercent,
                      100
                    )}%`,
                  },
                ]}
              />
            </View>

            <Text
              style={
                styles.progressText
              }
            >
              {scratchPercent}% scratched
            </Text>
          </View>
        ) : null}

        {/* =================================================
            REVEALED CHECK
        ================================================= */}

        {revealed ? (
          <View
            style={styles.revealedBadge}
          >
            <Ionicons
              name="checkmark-circle"
              size={15}
              color="#FFFFFF"
            />

            <Text
              style={
                styles.revealedBadgeText
              }
            >
              REVEALED • ONE TIME
            </Text>
          </View>
        ) : null}
      </View>

      {/* =================================================
          COUPON DETAILS
      ================================================= */}

      <View
        style={styles.couponDetails}
      >
        {revealed ? (
          <>
            <View style={styles.oneTimeNotice}>
              <Ionicons
                name="shield-checkmark-outline"
                size={14}
                color="#5B45D6"
              />
              <Text style={styles.oneTimeNoticeText}>
                Your reward is unlocked and ready to use
              </Text>
            </View>

            <Text
              style={styles.revealCodeLabel}
            >
              YOUR COUPON CODE
            </Text>

            <View
              style={styles.codeRow}
            >
              <View
                style={styles.codeContainer}
              >
                <Ionicons
                  name="pricetag-outline"
                  size={17}
                  color="#5B45D6"
                />

                <Text
                  style={styles.codeText}
                >
                  {String(
                    coupon.code || ""
                  ).toUpperCase()}
                </Text>
              </View>

              <Pressable
                onPress={handleCopy}
                style={({ pressed }) => [
                  styles.copyButton,
                  pressed &&
                    styles.buttonPressed,
                ]}
              >
                <Ionicons
                  name={
                    copied
                      ? "checkmark"
                      : "copy-outline"
                  }
                  size={17}
                  color="#FFFFFF"
                />

                <Text
                  style={
                    styles.copyButtonText
                  }
                >
                  {copied
                    ? "Copied"
                    : "Copy"}
                </Text>
              </Pressable>
            </View>
          </>
        ) : (
          <View
            style={styles.hiddenCodeRow}
          >
            <View
              style={
                styles.hiddenCodeIcon
              }
            >
              <Ionicons
                name="lock-closed-outline"
                size={16}
                color="#718096"
              />
            </View>

            <View
              style={styles.hiddenCodeText}
            >
              <Text
                style={
                  styles.hiddenCodeTitle
                }
              >
                Coupon code hidden
              </Text>

              <Text
                style={
                  styles.hiddenCodeSubtitle
                }
              >
                Scratch the card to unlock
                your code
              </Text>
            </View>
          </View>
        )}

        {/* =================================================
            META
        ================================================= */}

        <View
          style={styles.metaRow}
        >
          <View
            style={styles.metaItem}
          >
            <Ionicons
              name="cart-outline"
              size={15}
              color="#718096"
            />

            <Text
              style={styles.metaText}
            >
              {Number(
                coupon.minOrderAmount ||
                  0
              ) > 0
                ? `Min. ${money(
                    coupon.minOrderAmount
                  )}`
                : "No minimum"}
            </Text>
          </View>

          <View
            style={styles.metaItem}
          >
            <Ionicons
              name="calendar-outline"
              size={15}
              color="#718096"
            />

            <Text
              style={styles.metaText}
            >
              {expiryText}
            </Text>
          </View>
        </View>

        {/* MAX DISCOUNT */}

        {coupon.discountType ===
          "PERCENTAGE" &&
        Number(
          coupon.maxDiscount || 0
        ) > 0 ? (
          <View
            style={
              styles.maxDiscountContainer
            }
          >
            <Ionicons
              name="information-circle-outline"
              size={15}
              color="#6654E8"
            />

            <Text
              style={
                styles.maxDiscountText
              }
            >
              Maximum discount{" "}
              {money(
                coupon.maxDiscount
              )}
            </Text>
          </View>
        ) : null}

        {/* =================================================
            ACTION
        ================================================= */}

        {revealed ? (
          <View
            style={styles.actionRow}
          >
            <Pressable
              onPress={() => {
                router.push(
                  "/cart" as any
                );
              }}
              style={({ pressed }) => [
                styles.applyButton,
                pressed &&
                  styles.buttonPressed,
              ]}
            >
              <Ionicons
                name="cart-outline"
                size={18}
                color="#FFFFFF"
              />

              <Text
                style={
                  styles.applyButtonText
                }
              >
                Shop & Apply at Checkout
              </Text>

              <Ionicons
                name="arrow-forward"
                size={17}
                color="#FFFFFF"
              />
            </Pressable>
          </View>
        ) : (
          <View
            style={styles.scratchHint}
          >
            <Ionicons
              name="sparkles-outline"
              size={16}
              color="#5B45D6"
            />

            <Text
              style={styles.scratchHintText}
            >
              One scratch. One reward. Make it count.
            </Text>
          </View>
        )}

      </View>
    </View>
  );
}

/* =========================================================
   MAIN SCREEN
========================================================= */

export default function CouponsScreen() {
  const [coupons, setCoupons] =
    useState<Coupon[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [copiedCode, setCopiedCode] =
    useState<string | null>(null);

  // Revealed coupons persist across visits and app restarts.
  const [revealedCodes, setRevealedCodes] = useState<string[]>([]);
  const [revealStorageReady, setRevealStorageReady] = useState(false);
  const REVEALED_COUPONS_KEY = "odikart_revealed_coupon_codes_v1";
  const markRevealed = useCallback((code: string) => {
    const normalized = String(code || "").toUpperCase();
    setRevealedCodes((current) => {
      const next = current.includes(normalized) ? current : [...current, normalized];
      AsyncStorage.setItem(REVEALED_COUPONS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const [error, setError] =
    useState("");

  /* =======================================================
     LOAD COUPONS
  ======================================================= */

  const loadCoupons = useCallback(
    async () => {
      try {
        setError("");

        const response =
          await api.get(
            "/coupons/available"
          );

        const data =
          response?.data;

        const list =
          Array.isArray(
            data?.coupons
          )
            ? data.coupons
            : Array.isArray(
                data?.data?.coupons
              )
            ? data.data.coupons
            : Array.isArray(
                data?.data
              )
            ? data.data
            : [];

        const validCoupons =
          list.filter(
            (coupon: Coupon) =>
              coupon && coupon.code
          );

        setCoupons(validCoupons);
      } catch (
        requestError: any
      ) {
        console.log(
          "COUPONS PAGE LOAD ERROR:",
          requestError?.response
            ?.data ||
            requestError?.message ||
            requestError
        );

        setCoupons([]);

        setError(
          requestError?.response
            ?.data?.message ||
            "Unable to load coupons right now."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  /* =======================================================
     INITIAL LOAD
  ======================================================= */

  useEffect(() => {
    let mounted = true;
    const hydrateAndLoad = async () => {
      try {
        const stored = await AsyncStorage.getItem(REVEALED_COUPONS_KEY);
        const parsed = stored ? JSON.parse(stored) : [];
        if (mounted && Array.isArray(parsed)) {
          setRevealedCodes(parsed.map((code: unknown) => String(code).toUpperCase()));
        }
      } catch {
        // Keep rewards usable if local persistence is unavailable.
      } finally {
        if (mounted) {
          setRevealStorageReady(true);
          await loadCoupons();
        }
      }
    };
    hydrateAndLoad();
    return () => { mounted = false; };
  }, [loadCoupons]);

  /* =======================================================
     REFRESH
  ======================================================= */

  const onRefresh =
    useCallback(async () => {
      setRefreshing(true);

      await loadCoupons();
    }, [loadCoupons]);

  /* =======================================================
     COPY
  ======================================================= */

  const copyCoupon =
    useCallback(
      (code: string) => {
        setCopiedCode(code);

        setTimeout(() => {
          setCopiedCode(
            (current) =>
              current === code
                ? null
                : current
          );
        }, 1800);
      },
      []
    );

  /* =======================================================
     ACTIVE COUPONS
  ======================================================= */

  const activeCoupons =
    useMemo(
      () =>
        coupons.filter(
          (coupon) =>
            !isExpired(coupon) &&
            coupon.isActive !== false
        ),
      [coupons]
    );

  const expiredCoupons =
    useMemo(
      () =>
        coupons.filter((coupon) => isExpired(coupon)),
      [coupons]
    );

  /* =======================================================
     LOADING
  ======================================================= */

  if (loading) {
    return (
      <SafeAreaView
        style={styles.safeArea}
        edges={["top"]}
      >
        <CouponSkeleton />
      </SafeAreaView>
    );
  }

  /* =======================================================
     UI
  ======================================================= */

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top"]}
    >
      <View
        style={styles.container}
      >
        {/* =================================================
            HEADER
        ================================================= */}

        <View
          style={styles.header}
        >
          <Pressable
            onPress={() =>
              router.back()
            }
            style={({ pressed }) => [
              styles.backButton,
              pressed &&
                styles.buttonPressed,
            ]}
            hitSlop={8}
          >
            <Ionicons
              name="arrow-back"
              size={21}
              color="#172033"
            />
          </Pressable>

          <View
            style={styles.headerTitleWrap}
          >
            <Text
              style={styles.headerTitle}
            >
              Rewards & Offers
            </Text>

            <Text
              style={
                styles.headerSubtitle
              }
            >
              Scratch. Reveal. Save.
            </Text>
          </View>

          <View
            style={styles.headerRewardIcon}
          >
            <Ionicons
              name="gift-outline"
              size={20}
              color="#5B45D6"
            />
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={
            false
          }
          refreshControl={
            <RefreshControl
              refreshing={
                refreshing
              }
              onRefresh={
                onRefresh
              }
              tintColor={
                colors.primary
              }
            />
          }
          contentContainerStyle={
            styles.content
          }
        >
          {/* =================================================
              HERO
          ================================================= */}

          <View
            style={styles.hero}
          >
            <View
              style={styles.heroGlow}
            />

            <View
              style={
                styles.heroIllustration
              }
            >
              <Text
                style={styles.heroEmoji}
              >
                🎁
              </Text>
            </View>

            <View
              style={styles.heroContent}
            >
              <View
                style={
                  styles.heroSmallBadge
                }
              >
                <Ionicons
                  name="sparkles"
                  size={11}
                  color="#B56B1E"
                />

                <Text
                  style={
                    styles.heroSmallBadgeText
                  }
                >
                  EXCLUSIVE REWARDS
                </Text>
              </View>

              <Text
                style={styles.heroTitle}
              >
                Scratch. Reveal.
                Save. 🎉
              </Text>

              <Text
                style={
                  styles.heroSubtitle
                }
              >
                You've got rewards waiting.
                Scratch a card and unlock
                your special Odikart offer.
              </Text>
            </View>
          </View>

          {/* =================================================
              HOW IT WORKS
          ================================================= */}

          <View
            style={styles.stepsContainer}
          >
            <Text
              style={styles.stepsTitle}
            >
              How it works
            </Text>

            <View
              style={styles.stepsRow}
            >
              <Step
                number="1"
                icon="gift-outline"
                title="Pick"
                subtitle="Choose a reward"
              />

              <View
                style={styles.stepConnector}
              />

              <Step
                number="2"
                icon="hand-left-outline"
                title="Scratch"
                subtitle="Reveal your offer"
              />

              <View
                style={styles.stepConnector}
              />

              <Step
                number="3"
                icon="cart-outline"
                title="Save"
                subtitle="Use at checkout"
              />
            </View>
          </View>

          {/* =================================================
              SECTION HEADER
          ================================================= */}

          <View
            style={styles.sectionHeader}
          >
            <View>
              <Text
                style={
                  styles.sectionTitle
                }
              >
                Your rewards
              </Text>

              <Text
                style={
                  styles.sectionSubtitle
                }
              >
                {activeCoupons.length >
                0
                  ? `${activeCoupons.length} surprise ${
                      activeCoupons.length ===
                      1
                        ? "reward"
                        : "rewards"
                    } waiting`
                  : "No rewards available right now"}
              </Text>
            </View>

            {activeCoupons.length >
            0 ? (
              <View
                style={
                  styles.rewardCount
                }
              >
                <Text
                  style={
                    styles.rewardCountText
                  }
                >
                  {activeCoupons.length}
                </Text>
              </View>
            ) : null}
          </View>

          {/* =================================================
              ERROR
          ================================================= */}

          {error ? (
            <View
              style={styles.errorCard}
            >
              <View
                style={styles.errorIcon}
              >
                <Ionicons
                  name="cloud-offline-outline"
                  size={22}
                  color="#D9485F"
                />
              </View>

              <View
                style={styles.errorContent}
              >
                <Text
                  style={
                    styles.errorTitle
                  }
                >
                  Couldn't load rewards
                </Text>

                <Text
                  style={styles.errorText}
                >
                  {error}
                </Text>

                <Pressable
                  onPress={
                    loadCoupons
                  }
                  style={
                    styles.retryButton
                  }
                >
                  <Ionicons
                    name="refresh-outline"
                    size={15}
                    color={
                      colors.primary
                    }
                  />

                  <Text
                    style={
                      styles.retryText
                    }
                  >
                    Try again
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* =================================================
              EMPTY
          ================================================= */}

          {!error &&
          activeCoupons.length ===
            0 ? (
            <View
              style={styles.emptyCard}
            >
              <View
                style={
                  styles.emptyGift
                }
              >
                <Ionicons
                  name="gift-outline"
                  size={35}
                  color="#718096"
                />
              </View>

              <Text
                style={
                  styles.emptyTitle
                }
              >
                No rewards yet
              </Text>

              <Text
                style={
                  styles.emptyText
                }
              >
                New scratch rewards will
                appear here when Odikart
                launches a new offer.
              </Text>

              <Pressable
                onPress={onRefresh}
                style={
                  styles.emptyButton
                }
              >
                <Ionicons
                  name="refresh-outline"
                  size={16}
                  color="#FFFFFF"
                />

                <Text
                  style={
                    styles.emptyButtonText
                  }
                >
                  Check again
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* =================================================
              SCRATCH CARDS
          ================================================= */}

          {!error &&
            activeCoupons.map(
              (coupon, index) => (
                <ScratchCard
                  key={
                    coupon._id ||
                    `${coupon.code}-${index}`
                  }
                  coupon={coupon}
                  onCopy={
                    copyCoupon
                  }
                  initialRevealed={revealedCodes.includes(String(coupon.code || "").toUpperCase())}
                  onReveal={markRevealed}
                />
              )
            )}

          {/* =================================================
              EXPIRED OFFERS
          ================================================= */}

          {!error && expiredCoupons.length > 0 ? (
            <>
              <View style={styles.expiredSectionHeader}>
                <View>
                  <Text style={styles.expiredSectionTitle}>Past offers</Text>
                  <Text style={styles.expiredSectionSubtitle}>These rewards have ended</Text>
                </View>
                <View style={styles.expiredCountBadge}>
                  <Text style={styles.expiredCountText}>{expiredCoupons.length}</Text>
                </View>
              </View>

              {expiredCoupons.map((coupon, index) => (
                <ScratchCard
                  key={`expired-${coupon._id || coupon.code}-${index}`}
                  coupon={coupon}
                  disabled
                  onCopy={copyCoupon}
                  initialRevealed={revealedCodes.includes(String(coupon.code || "").toUpperCase())}
                  onReveal={markRevealed}
                />
              ))}
            </>
          ) : null}

          {/* =================================================
              FOOTER
          ================================================= */}

          {activeCoupons.length >
          0 ? (
            <View
              style={
                styles.footerHint
              }
            >
              <View
                style={
                  styles.footerIcon
                }
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={17}
                  color="#6654E8"
                />
              </View>

              <View
                style={
                  styles.footerContent
                }
              >
                <Text
                  style={
                    styles.footerTitle
                  }
                >
                  Your reward is safe
                </Text>

                <Text
                  style={
                    styles.footerText
                  }
                >
                  Each offer has its own
                  eligibility and expiry
                  conditions.
                </Text>
              </View>
            </View>
          ) : null}

          <View
            style={styles.bottomSpace}
          />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/* =========================================================
   STEP COMPONENT
========================================================= */

function Step({
  number,
  icon,
  title,
  subtitle,
}: {
  number: string;
  icon: IconName;
  title: string;
  subtitle: string;
}) {
  return (
    <View
      style={styles.stepItem}
    >
      <View
        style={styles.stepCircle}
      >
        <Ionicons
          name={icon}
          size={17}
          color="#5B45D6"
        />

        <View
          style={styles.stepNumber}
        >
          <Text
            style={
              styles.stepNumberText
            }
          >
            {number}
          </Text>
        </View>
      </View>

      <Text
        style={styles.stepTitle}
      >
        {title}
      </Text>

      <Text
        style={styles.stepSubtitle}
      >
        {subtitle}
      </Text>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */

const styles = StyleSheet.create({
  /* =======================================================
     SCREEN
  ======================================================= */

  safeArea: {
    flex: 1,
    backgroundColor: "#F6F7FB",
  },

  container: {
    flex: 1,
    backgroundColor: "#F6F7FB",
  },

  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 36,
  },

  /* =======================================================
     HEADER
  ======================================================= */

  header: {
    minHeight: 62,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F6F7FB",
  },

  backButton: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E9E7F3",
  },

  headerTitleWrap: {
    flex: 1,
    marginLeft: 11,
  },

  headerTitle: {
    fontSize: 19,
    fontWeight: "900",
    color: "#172033",
  },

  headerSubtitle: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "500",
    color: "#718096",
  },

  headerRewardIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#EFECFF",
    alignItems: "center",
    justifyContent: "center",
  },

  /* =======================================================
     HERO
  ======================================================= */

  hero: {
    minHeight: 184,
    borderRadius: 26,
    padding: 18,
    overflow: "hidden",
    backgroundColor: "#5144D7",
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#887BEE",
    shadowColor: "#3821A5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 5,
  },

  heroGlow: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 100,
    backgroundColor: "#FFFFFF",
    opacity: 0.25,
    right: -50,
    top: -70,
  },

  heroIllustration: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B45D6",
    shadowOffset: {
      width: 0,
      height: 7,
    },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },

  heroEmoji: {
    fontSize: 38,
  },

  heroContent: {
    flex: 1,
    marginLeft: 14,
  },

  heroSmallBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: "#FFE9C7",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  heroSmallBadgeText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#B56B1E",
    letterSpacing: 0.5,
  },

  heroTitle: {
    marginTop: 8,
    fontSize: 21,
    lineHeight: 26,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  heroSubtitle: {
    marginTop: 6,
    fontSize: 11,
    lineHeight: 16,
    color: "#E8DDF5",
  },

  /* =======================================================
     STEPS
  ======================================================= */

  stepsContainer: {
    marginTop: 14,
    padding: 16,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E9E7F3",
  },

  stepsTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#172033",
    marginBottom: 13,
  },

  stepsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },

  stepItem: {
    flex: 1,
    alignItems: "center",
  },

  stepCircle: {
    width: 46,
    height: 46,
    borderRadius: 17,
    backgroundColor: "#EFECFF",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  stepNumber: {
    position: "absolute",
    right: -4,
    top: -5,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#5B4FE0",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },

  stepNumberText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  stepTitle: {
    marginTop: 7,
    fontSize: 11,
    fontWeight: "800",
    color: "#172033",
  },

  stepSubtitle: {
    marginTop: 2,
    fontSize: 9,
    color: "#718096",
    textAlign: "center",
  },

  stepConnector: {
    width: 24,
    height: 1,
    backgroundColor: "#D8DDF0",
    marginTop: 21,
  },

  /* =======================================================
     SECTION
  ======================================================= */

  sectionHeader: {
    marginTop: 24,
    marginBottom: 14,
    paddingHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#172033",
  },

  sectionSubtitle: {
    marginTop: 3,
    fontSize: 10,
    color: "#718096",
  },

  rewardCount: {
    minWidth: 30,
    height: 27,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: "#EFECFF",
    alignItems: "center",
    justifyContent: "center",
  },

  rewardCountText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#5B45D6",
  },

  /* =======================================================
     REWARD CARD
  ======================================================= */

  rewardCard: {
    marginBottom: 14,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E8EAF2",
    shadowColor: "#101828",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.035,
    shadowRadius: 10,
    elevation: 1,
  },

  rewardHeader: {
    minHeight: 66,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  rewardHeaderDisabled: {
    opacity: 0.72,
  },

  rewardBrand: {
    flexDirection: "row",
    alignItems: "center",
  },

  rewardBrandIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: "#5547D9",
    alignItems: "center",
    justifyContent: "center",
  },

  rewardBrandTitle: {
    marginLeft: 9,
    fontSize: 12,
    fontWeight: "900",
    color: "#172033",
  },

  rewardBrandSubtitle: {
    marginLeft: 9,
    marginTop: 2,
    fontSize: 9,
    color: "#8A94A6",
  },

  limitedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "#FFF4DF",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  limitedBadgeText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#B36A19",
    letterSpacing: 0.35,
  },

  /* =======================================================
     SCRATCH AREA
  ======================================================= */

  scratchWrapper: {
    alignSelf: "center",
    overflow: "hidden",
    borderRadius: 22,
    backgroundColor: "#F0EDFF",
    borderWidth: 1,
    borderColor: "rgba(92,73,207,0.12)",
  },

  rewardReveal: {
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: 2,
    elevation: 2,
    backgroundColor: "#F0EDFF",
    alignItems: "center",
    justifyContent: "center",
  },

  revealContent: {
    alignItems: "center",
    justifyContent: "center",
  },

  winnerIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#FFE9C7",
    alignItems: "center",
    justifyContent: "center",
  },

  youWonText: {
    marginTop: 7,
    fontSize: 10,
    fontWeight: "900",
    color: "#5B45D6",
    letterSpacing: 0.7,
  },

  discountBig: {
    marginTop: 2,
    fontSize: 42,
    lineHeight: 48,
    fontWeight: "900",
    color: "#172033",
  },

  discountOff: {
    marginTop: -2,
    fontSize: 10,
    fontWeight: "900",
    color: "#5B45D6",
    letterSpacing: 1.5,
  },

  rewardDescription: {
    marginTop: 6,
    fontSize: 10,
    color: "#718096",
    textAlign: "center",
  },

  scratchOverlayContent: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },

  scratchGiftCircle: {
    width: 64,
    height: 64,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.45)",
    shadowColor: "#FFFFFF",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 5,
    alignItems: "center",
    justifyContent: "center",
  },

  scratchTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 1.5,
    textShadowColor: "rgba(20,10,70,0.25)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 5,
  },

  scratchSubtitle: {
    marginTop: 5,
    maxWidth: 230,
    fontSize: 10,
    lineHeight: 15,
    color: "rgba(255,255,255,0.88)",
    textAlign: "center",
  },

  scratchFinger: {
    marginTop: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor:
      "rgba(255,255,255,0.17)",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  scratchFingerText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  /* =======================================================
     PROGRESS
  ======================================================= */

  progressContainer: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 11,
    flexDirection: "row",
    alignItems: "center",
  },

  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 4,
    backgroundColor:
      "rgba(255,255,255,0.22)",
    overflow: "hidden",
  },

  progressFill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: "#FFFFFF",
  },

  progressText: {
    marginLeft: 7,
    fontSize: 8,
    fontWeight: "800",
    color: "#FFFFFF",
    minWidth: 70,
    textAlign: "right",
  },

  revealedBadge: {
    position: "absolute",
    right: 11,
    top: 11,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: "#5B4FE0",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  revealedBadgeText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 0.4,
  },

  /* =======================================================
     COUPON DETAILS
  ======================================================= */

  oneTimeNotice: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: "#F3F1FF",
    borderWidth: 1,
    borderColor: "#CFE9D8",
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 11,
    gap: 7,
  },

  oneTimeNoticeText: {
    flex: 1,
    fontSize: 8.5,
    lineHeight: 12,
    fontWeight: "700",
    color: "#185A3B",
  },

  couponDetails: {
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 16,
  },

  revealCodeLabel: {
    fontSize: 9,
    fontWeight: "900",
    color: "#718096",
    letterSpacing: 0.8,
    marginBottom: 7,
  },

  codeRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  codeContainer: {
    flex: 1,
    height: 48,
    borderRadius: 15,
    backgroundColor: "#F2F0FF",
    borderWidth: 1,
    borderColor: "#D8D5F4",
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
  },

  codeText: {
    marginLeft: 8,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1,
    color: "#172033",
  },

  copyButton: {
    height: 48,
    marginLeft: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: "#5B4FE0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },

  copyButtonText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  buttonPressed: {
    opacity: 0.68,
    transform: [
      {
        scale: 0.98,
      },
    ],
  },

  hiddenCodeRow: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#F6F7FB",
    borderWidth: 1,
    borderColor: "#E3E7EF",
    flexDirection: "row",
    alignItems: "center",
  },

  hiddenCodeIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#E4E8F0",
    alignItems: "center",
    justifyContent: "center",
  },

  hiddenCodeText: {
    flex: 1,
    marginLeft: 9,
  },

  hiddenCodeTitle: {
    fontSize: 9.5,
    fontWeight: "900",
    color: "#3A5142",
  },

  hiddenCodeSubtitle: {
    marginTop: 2,
    fontSize: 9,
    color: "#718096",
  },

  /* =======================================================
     META
  ======================================================= */

  metaRow: {
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: "#EEF1F5",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },

  metaItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },

  metaText: {
    flex: 1,
    marginLeft: 5,
    fontSize: 9,
    lineHeight: 13,
    color: "#718096",
  },

  maxDiscountContainer: {
    marginTop: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: "#F3F1FF",
    flexDirection: "row",
    alignItems: "center",
  },

  maxDiscountText: {
    marginLeft: 5,
    fontSize: 8.5,
    fontWeight: "700",
    color: "#1D774B",
  },

  /* =======================================================
     ACTION
  ======================================================= */

  actionRow: {
    marginTop: 12,
  },

  applyButton: {
    minHeight: 50,
    paddingHorizontal: 16,
    borderRadius: 15,
    backgroundColor: "#5B4FE0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    // gap: 7,
  },

  applyButtonText: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  scratchHint: {
    marginTop: 12,
    minHeight: 43,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#F3F1FF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  scratchHintText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#5B45D6",
  },

  /* =======================================================
     ERROR
  ======================================================= */

  errorCard: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: "#FFF1EF",
    borderWidth: 1,
    borderColor: "#F2C8C3",
    flexDirection: "row",
  },

  errorIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#FBE3E0",
    alignItems: "center",
    justifyContent: "center",
  },

  errorContent: {
    flex: 1,
    marginLeft: 9,
  },

  errorTitle: {
    fontSize: 10.5,
    fontWeight: "900",
    color: "#A33B32",
  },

  errorText: {
    marginTop: 3,
    fontSize: 8,
    lineHeight: 12,
    color: "#B44A40",
  },

  retryButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  retryText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#5B45D6",
  },

  /* =======================================================
     EMPTY
  ======================================================= */

  emptyCard: {
    padding: 26,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5EAF1",
    alignItems: "center",
  },

  emptyGift: {
    width: 70,
    height: 70,
    borderRadius: 23,
    backgroundColor: "#E9EAF5",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    marginTop: 12,
    fontSize: 18,
    fontWeight: "900",
    color: "#172033",
  },

  emptyText: {
    maxWidth: 290,
    marginTop: 6,
    fontSize: 9,
    lineHeight: 14,
    color: "#718096",
    textAlign: "center",
  },

  emptyButton: {
    marginTop: 16,
    minHeight: 38,
    paddingHorizontal: 15,
    borderRadius: 10,
    backgroundColor: "#5B4FE0",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  emptyButtonText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#FFFFFF",
  },

  /* =======================================================
     EXPIRED / DISABLED REWARD
  ======================================================= */

  rewardCardDisabled: {
    backgroundColor: "#F6F7FB",
    borderColor: "#E4E8F0",
    opacity: 0.92,
  },

  expiredOverlay: {
    position: "absolute",
    zIndex: 20,
    top: 67,
    left: 14,
    right: 14,
    bottom: 0,
    borderRadius: 18,
    backgroundColor: "rgba(241,245,249,0.96)",
    borderWidth: 1,
    borderColor: "#E4E8F0",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },

  expiredOverlayIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: "#E4E8F0",
    alignItems: "center",
    justifyContent: "center",
  },

  expiredOverlayTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: "900",
    color: "#3A5142",
  },

  expiredOverlayText: {
    marginTop: 5,
    fontSize: 10,
    lineHeight: 15,
    color: "#718096",
    textAlign: "center",
  },

  expiredStatusPill: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "#E4E8F0",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  expiredStatusText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#718096",
    letterSpacing: 0.5,
  },

  limitedBadgeTextDisabled: {
    color: "#718096",
  },

  expiredSectionHeader: {
    marginTop: 22,
    marginBottom: 10,
    paddingHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  expiredSectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#475569",
  },

  expiredSectionSubtitle: {
    marginTop: 3,
    fontSize: 8,
    color: "#94A3B8",
  },

  expiredCountBadge: {
    minWidth: 28,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: "#E9EAF5",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E4E8F0",
  },

  expiredCountText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#718096",
  },

  /* =======================================================
     FOOTER
  ======================================================= */

  footerHint: {
    marginTop: 2,
    padding: 13,
    borderRadius: 16,
    backgroundColor: "#EEF0FF",
    borderWidth: 1,
    borderColor: "#DADCF0",
    flexDirection: "row",
    alignItems: "center",
  },

  footerIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#DADCF0",
    alignItems: "center",
    justifyContent: "center",
  },

  footerContent: {
    flex: 1,
    marginLeft: 9,
  },

  footerTitle: {
    fontSize: 9,
    fontWeight: "900",
    color: "#5B45D6",
  },

  footerText: {
    marginTop: 2,
    fontSize: 8.5,
    lineHeight: 11,
    color: "#6654E8",
  },

  bottomSpace: {
    height: 25,
  },

  /* =======================================================
     SKELETON
  ======================================================= */

  skeletonContainer: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 14,
    backgroundColor: "#F6F7FB",
  },

  skeletonHeader: {
    height: 48,
    borderRadius: 13,
    backgroundColor: "#E4E8F0",
    marginBottom: 12,
  },

  skeletonHero: {
    height: 168,
    borderRadius: 24,
    backgroundColor: "#E4E8F0",
    marginBottom: 12,
  },

  skeletonScratchCard: {
    height: 390,
    borderRadius: 24,
    backgroundColor: "#E4E8F0",
    marginBottom: 14,
    padding: 14,
  },

  skeletonScratchInner: {
    height: 228,
    borderRadius: 20,
    backgroundColor: "#CBD5E1",
  },

  skeletonLineLarge: {
    width: "55%",
    height: 12,
    borderRadius: 6,
    backgroundColor: "#CBD5E1",
    marginTop: 14,
  },

  skeletonLineSmall: {
    width: "75%",
    height: 9,
    borderRadius: 5,
    backgroundColor: "#CBD5E1",
    marginTop: 9,
  },
});