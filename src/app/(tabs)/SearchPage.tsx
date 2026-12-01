import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from "react-native";
import {
  addToCart,
  decreaseCartItem,
  getCart,
  increaseCartItem,
} from "../../api/cart";
import { getCategories } from "../../api/categories";
import {
  getBestSellerProducts,
  getProducts,
  getTrendingProducts,
} from "../../api/products";
import {
  addToWishlist,
  getWishlist,
  getWishlistProductIds,
  removeFromWishlist,
} from "../../api/wishlist";

const RECENT_KEY = "odikart:search:recent:v1";
const BRAND = "#2563EB";
const BRAND_DARK = "#1D4ED8";
const BRAND_PURPLE = "#4F46E5";

// Native speech recognition (requires a development build).
let SpeechModule: any = null;
let useSpeechEvent: (name: string, cb: (e: any) => void) => void = () => {};
try {
  const speech = require("expo-speech-recognition");
  SpeechModule = speech.ExpoSpeechRecognitionModule;
  useSpeechEvent = speech.useSpeechRecognitionEvent;
} catch {}
const voiceAvailable = !!SpeechModule;
const VOICE_LANGS = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "or-IN", label: "ଓଡ଼ିଆ" },
];
const voiceErrorText = (code?: string) =>
  code === "no-speech"
    ? "I didn't hear anything. Tap the mic and try again."
    : code === "not-allowed"
      ? "Microphone access is off. Enable it in Settings."
      : code === "language-not-supported"
        ? "This language isn't available on your phone."
        : code === "network"
          ? "Check your internet connection and try again."
          : "Couldn't hear you. Try again.";

type Category = {
  _id?: string;
  id?: string;
  name?: string;
  title?: string;
  image?: any;
  imageUrl?: any;
  icon?: string;
  [key: string]: any;
};

type Product = {
  _id: string;
  title?: string;
  media?: { thumbnail?: string; images?: string[] };
  image?: any;
  imageUrl?: any;
  thumbnail?: any;
  rating?: number;
  stock?: number;
  variants?: Array<{
    sku?: string;
    price?: number;
    originalPrice?: number;
    isActive?: boolean;
    isDefault?: boolean;
    isDefaultVariant?: boolean;
    images?: string[];
  }>;
  discount?: string | number;
  discountPercentage?: number;
};

const productImage = (p: Product) => {
  const candidates: any[] = [
    p.media?.thumbnail,
    p.media?.images?.[0],
    p.image,
    p.imageUrl,
    p.thumbnail,
    p.variants?.find((v: any) => v.images?.length)?.images?.[0],
    p.variants?.find((v: any) => v.image || v.thumbnail)?.image,
  ];
  const value = candidates.find((v) => v != null && v !== "");
  if (typeof value === "string") return value;
  if (value && typeof value === "object")
    return value.uri || value.url || value.src || value.path || "";
  return "";
};
const productTitle = (p: any) =>
  String(p?.title || p?.name || p?.productName || "Product");
const productUnit = (p: any) => {
  const variants = (p?.variants || []).filter(
    (v: any) => v?.isActive !== false,
  );
  const variant = variants.find(
    (v: any) => v?.label || v?.name || v?.size || v?.unit || v?.weight,
  );
  return variant
    ? String(
        variant.label ||
          variant.name ||
          variant.size ||
          variant.weight ||
          variant.unit ||
          "",
      )
    : String(p?.unit || p?.weight || p?.size || "");
};
const categoryImage = (category: Category) => {
  const candidates = [
    category.image,
    category.imageUrl,
    category.icon,
    category.thumbnail,
    category.media?.thumbnail,
    category.media?.image,
    category.media?.images?.[0],
    category.images?.[0],
  ];
  const value = candidates.find((item) => item != null && item !== "");
  if (typeof value === "string") return value;
  if (value && typeof value === "object")
    return value.uri || value.url || value.src || value.path || "";
  return "";
};

const SkeletonBlock = ({ style }: { style?: any }) => (
  <View style={[styles.skeletonBlock, style]} />
);

const DiscoverySkeleton = () => (
  <View style={styles.discoveryContent}>
    <View style={styles.discoveryTitleRow}>
      <View style={{ flex: 1 }}>
        <SkeletonBlock style={styles.skeletonTitle} />
        <SkeletonBlock style={styles.skeletonSubtitle} />
      </View>
      <SkeletonBlock style={styles.skeletonBadge} />
    </View>
    <View style={styles.skeletonSection}>
      <View style={styles.skeletonSectionHeader}>
        <SkeletonBlock style={styles.skeletonSectionTitle} />
        <SkeletonBlock style={styles.skeletonSmallHint} />
      </View>
      <View style={styles.skeletonChipRow}>
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={i} style={styles.skeletonChip} />
        ))}
      </View>
    </View>
    <View style={styles.skeletonSection}>
      <View style={styles.skeletonSectionHeader}>
        <SkeletonBlock style={styles.skeletonSectionTitle} />
        <SkeletonBlock style={styles.skeletonSmallHint} />
      </View>
      <View style={styles.skeletonCategoryGrid}>
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={styles.skeletonCategoryTile}>
            <SkeletonBlock style={styles.skeletonCategoryImage} />
            <SkeletonBlock style={styles.skeletonCategoryName} />
          </View>
        ))}
      </View>
    </View>
    {["Trending products", "Best sellers"].map((section) => (
      <View key={section} style={styles.skeletonSection}>
        <View style={styles.skeletonSectionHeader}>
          <SkeletonBlock style={styles.skeletonSectionTitle} />
          <SkeletonBlock style={styles.skeletonSmallHint} />
        </View>
        <View style={styles.skeletonProductRow}>
          {Array.from({ length: 3 }).map((_, i) => (
            <View key={i} style={styles.skeletonProductCard}>
              <SkeletonBlock style={styles.skeletonProductImage} />
              <SkeletonBlock style={styles.skeletonProductText} />
              <SkeletonBlock style={styles.skeletonPrice} />
            </View>
          ))}
        </View>
      </View>
    ))}
    <View style={styles.skeletonLocalBanner}>
      <SkeletonBlock style={styles.skeletonBannerIcon} />
      <View style={{ flex: 1 }}>
        <SkeletonBlock style={styles.skeletonBannerTitle} />
        <SkeletonBlock style={styles.skeletonBannerSubtitle} />
      </View>
    </View>
  </View>
);

const productPrice = (p: Product) => {
  const prices = (p.variants || [])
    .filter((v) => v.isActive !== false)
    .map((v) => Number(v.price))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (prices.length) return Math.min(...prices);
  const fallback = Number(
    (p as any).price ?? (p as any).sellingPrice ?? (p as any).salePrice,
  );
  return Number.isFinite(fallback) && fallback >= 0 ? fallback : 0;
};

export default function SearchPage() {
  const params = useLocalSearchParams<{ q?: string }>();
  const navigation = useNavigation();
  const incomingQuery = typeof params.q === "string" ? params.q : "";
  const [query, setQuery] = useState(incomingQuery);
  const [recent, setRecent] = useState<string[]>([]);
  const [results, setResults] = useState<Product[]>([]);
  const [trendingProducts, setTrendingProducts] = useState<Product[]>([]);
  const [bestSellerProducts, setBestSellerProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>(
    {},
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [cartBusyId, setCartBusyId] = useState<string | null>(null);
  const [wishlistBusyId, setWishlistBusyId] = useState<string | null>(null);
  const inputRef = useRef<TextInput>(null);
  const requestId = useRef(0);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const [filterModal, setFilterModal] = useState<
    "filters" | "sort" | "price" | null
  >(null);
  const [sortBy, setSortBy] = useState<
    "relevance" | "priceLow" | "priceHigh" | "name"
  >("relevance");
  const [priceRange, setPriceRange] = useState<
    "all" | "under100" | "100to300" | "above300"
  >("all");
  const activeFilterCount = priceRange !== "all" ? 1 : 0;
  const filteredResults = useMemo(() => {
    let list = [...results];
    if (priceRange === "under100")
      list = list.filter((p) => productPrice(p) < 100);
    if (priceRange === "100to300")
      list = list.filter(
        (p) => productPrice(p) >= 100 && productPrice(p) <= 300,
      );
    if (priceRange === "above300")
      list = list.filter((p) => productPrice(p) > 300);
    if (sortBy === "priceLow")
      list.sort((a, b) => productPrice(a) - productPrice(b));
    if (sortBy === "priceHigh")
      list.sort((a, b) => productPrice(b) - productPrice(a));
    if (sortBy === "name")
      list.sort((a, b) =>
        String(a.title || "").localeCompare(String(b.title || "")),
      );
    return list;
  }, [results, sortBy, priceRange]);
  useSpeechEvent("start", () => setListening(true));
  useSpeechEvent("end", () => setListening(false));
  useSpeechEvent("result", (e: any) => {
    const text = e?.results?.[0]?.transcript ?? "";
    setTranscript(text);
    if (e?.isFinal && text.trim()) {
      const finalText = text.trim();
      setQuery(finalText);
      setVoiceOpen(false);
    }
  });
  useSpeechEvent("error", (e: any) => {
    setListening(false);
    setVoiceError(voiceErrorText(e?.error));
  });

  // Clear the search term whenever this screen is left, so returning from a
  // product/category page opens Search with an empty input.
  useEffect(() => {
    const unsubscribe = navigation.addListener("blur", () => {
      setQuery("");
      Keyboard.dismiss();
    });
    return unsubscribe;
  }, [navigation]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY).then((raw) => {
      if (!raw) return;
      try {
        setRecent(JSON.parse(raw));
      } catch {}
    });
    const focusTimer = setTimeout(() => {
      if (!incomingQuery) inputRef.current?.focus();
    }, 220);
    return () => clearTimeout(focusTimer);
  }, []);

  // Consume the incoming route query once. This prevents the previous search term
  // from remaining in the route and leaking into other screens when navigating.
  useEffect(() => {
    if (incomingQuery.trim()) {
      setQuery(incomingQuery.trim());
      router.setParams({ q: undefined });
    }
  }, [incomingQuery]);

  // Populate the search landing page from Odikart's existing product discovery APIs.
  useEffect(() => {
    let active = true;
    setDiscoveryLoading(true);
    Promise.allSettled([
      getTrendingProducts(),
      getBestSellerProducts(),
      getCategories(),
    ]).then(([trending, bestSellers, categoryResult]) => {
      if (!active) return;
      const extractProducts = (result: any) => {
        if (result.status !== "fulfilled") return [];
        const payload = result.value;
        return Array.isArray(payload?.products)
          ? payload.products
          : Array.isArray(payload?.data)
            ? payload.data
            : [];
      };
      setTrendingProducts(extractProducts(trending));
      setBestSellerProducts(extractProducts(bestSellers));
      if (categoryResult.status === "fulfilled") {
        const categoryPayload: any = categoryResult.value;
        const categoryList = Array.isArray(categoryPayload?.categories)
          ? categoryPayload.categories
          : Array.isArray(categoryPayload?.data)
            ? categoryPayload.data
            : Array.isArray(categoryPayload)
              ? categoryPayload
              : [];
        setCategories(categoryList);
      }
      setDiscoveryLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (message: string) => {
    if (message) ToastAndroid.show(message, ToastAndroid.SHORT);
  };

  const syncCartAndWishlist = useCallback(async () => {
    try {
      const response: any = await getCart();
      const items = Array.isArray(response)
        ? response
        : Array.isArray(response?.items)
          ? response.items
          : Array.isArray(response?.cartItems)
            ? response.cartItems
            : Array.isArray(response?.cart?.items)
              ? response.cart.items
              : Array.isArray(response?.data?.items)
                ? response.data.items
                : Array.isArray(response?.data?.cart?.items)
                  ? response.data.cart.items
                  : [];
      const quantities: Record<string, number> = {};
      items.forEach((cartItem: any) => {
        const productId = String(
          cartItem.productId?._id ||
            cartItem.productId ||
            cartItem.product?._id ||
            "",
        );
        if (productId)
          quantities[productId] = Math.max(0, Number(cartItem.quantity) || 0);
      });
      setCartQuantities(quantities);
    } catch (e) {
      console.log("SEARCH CART SYNC ERROR:", e);
    }
    try {
      setWishlistIds(getWishlistProductIds(await getWishlist()));
    } catch (e) {
      console.log("SEARCH WISHLIST SYNC ERROR:", e);
    }
  }, []);
  useEffect(() => {
    void syncCartAndWishlist();
  }, [syncCartAndWishlist]);

  const getActiveVariant = (product: Product) => {
    const variants = (product.variants || []).filter(
      (v) => v?.isActive !== false,
    );
    return (
      variants.find((v) => v.isDefault || v.isDefaultVariant) || variants[0]
    );
  };

  const handleCartAction = async (
    product: Product,
    direction: "add" | "increase" | "decrease",
  ) => {
    const id = String(product._id || "");
    if (!id || cartBusyId) return;
    if (product.stock !== undefined && Number(product.stock) <= 0) {
      showToast("This product is out of stock.");
      return;
    }
    const variant = getActiveVariant(product);
    if (direction === "add" && !variant?.sku) {
      router.push({ pathname: "/product/[id]", params: { id } });
      return;
    }
    setCartBusyId(id);
    try {
      if (direction === "add")
        await addToCart({
          productId: id,
          variantSku: variant?.sku || "",
          quantity: 1,
          image: productImage(product),
        });
      else if (direction === "increase")
        await increaseCartItem({
          productId: id,
          variantSku: variant?.sku || "",
        });
      else
        await decreaseCartItem({
          productId: id,
          variantSku: variant?.sku || "",
        });
      await syncCartAndWishlist();
      showToast(
        direction === "decrease"
          ? "Cart updated"
          : `${productTitle(product)} added to cart`,
      );
    } catch (e: any) {
      console.log(
        "SEARCH CART ACTION ERROR:",
        e?.response?.data || e?.message || e,
      );
      showToast(
        e?.response?.status === 401 || e?.response?.status === 403
          ? "Log in to use your cart."
          : e?.response?.data?.message || "Couldn't update cart. Try again.",
      );
    } finally {
      setCartBusyId(null);
    }
  };

  const handleWishlistToggle = async (product: Product) => {
    const id = String(product._id || "");
    if (!id || wishlistBusyId) return;
    const wished = wishlistIds.includes(id);
    setWishlistBusyId(id);
    try {
      if (wished) {
        await removeFromWishlist(id);
        setWishlistIds((current) => current.filter((v) => v !== id));
        showToast("Removed from wishlist");
      } else {
        await addToWishlist(id);
        setWishlistIds((current) =>
          current.includes(id) ? current : [...current, id],
        );
        showToast("Saved to wishlist");
      }
    } catch (e: any) {
      console.log(
        "SEARCH WISHLIST ACTION ERROR:",
        e?.response?.data || e?.message || e,
      );
      showToast(
        e?.response?.status === 401 || e?.response?.status === 403
          ? "Log in to use your wishlist."
          : "Couldn't update wishlist. Try again.",
      );
    } finally {
      setWishlistBusyId(null);
    }
  };

  const saveRecent = useCallback(
    async (value: string) => {
      const clean = value.trim();
      if (clean.length < 2) return;
      const next = [
        clean,
        ...recent.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, 8);
      setRecent(next);
      await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
    },
    [recent],
  );

  useEffect(() => {
    const q = query.trim();
    const id = ++requestId.current;
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    const debounce = setTimeout(async () => {
      try {
        const response = await getProducts(q);
        const list = Array.isArray(response?.products)
          ? response.products
          : Array.isArray(response?.data)
            ? response.data
            : [];
        if (id === requestId.current) {
          setResults(list);
          setError("");
        }
      } catch {
        if (id === requestId.current) {
          setResults([]);
          setError("Couldn't load search results. Please try again.");
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(debounce);
  }, [query]);

  const submitSearch = async () => {
    await saveRecent(query);
    Keyboard.dismiss();
  };

  const handleBack = () => {
    Keyboard.dismiss();
    if (router.canGoBack()) {
      router.back();
    } else {
      // Search can be opened directly from a tab/deep link without a history entry.
      router.replace("/(tabs)");
    }
  };

  const chooseRecent = (term: string) => setQuery(term);
  const beginListening = (lang: string) => {
    setTranscript("");
    setVoiceError("");
    try {
      SpeechModule?.start({
        lang,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
      });
    } catch {
      setVoiceError("Couldn't start voice search. Try again.");
    }
  };
  const startVoice = async () => {
    if (!SpeechModule) return;
    try {
      const perm = await SpeechModule.requestPermissionsAsync();
      if (!perm?.granted) {
        setVoiceError("Allow microphone access to use voice search.");
        return;
      }
      Keyboard.dismiss();
      setVoiceOpen(true);
      beginListening(voiceLang);
    } catch {
      setVoiceError("Voice search isn't available on this phone.");
    }
  };
  const stopVoice = () => {
    try {
      SpeechModule?.stop();
    } catch {}
  };
  const closeVoice = () => {
    try {
      SpeechModule?.abort();
    } catch {}
    setListening(false);
    setVoiceOpen(false);
  };
  const changeVoiceLang = (code: string) => {
    if (code === voiceLang) return;
    setVoiceLang(code);
    try {
      SpeechModule?.abort();
    } catch {}
    setTimeout(() => beginListening(code), 250);
  };

  return (
    <>
      {/* Keep the system status bar visible; content starts beneath it. */}
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#FFFFFF"
        translucent={false}
      />
      <View style={styles.screenRoot}>
        <View style={styles.statusBarSpacer} />
        <SafeAreaView style={styles.safe}>
          <View style={styles.topChrome}>
            <View style={styles.header}>
              <Pressable
                onPress={handleBack}
                style={styles.backButton}
                hitSlop={8}
                accessibilityLabel="Go back"
              >
                <Ionicons name="arrow-back" size={23} color="#25283B" />
              </Pressable>
              <View style={styles.searchBox}>
                <Ionicons name="search-outline" size={21} color={BRAND} />
                <TextInput
                  ref={inputRef}
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={submitSearch}
                  returnKeyType="search"
                  placeholder="Search products, brands, Odisha specialities"
                  placeholderTextColor="#98A2B3"
                  autoCorrect={false}
                  style={styles.input}
                />
                {query.length > 0 && (
                  <Pressable onPress={() => setQuery("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={20} color="#9298A8" />
                  </Pressable>
                )}
                {voiceAvailable && (
                  <Pressable
                    onPress={startVoice}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Start voice search"
                  >
                    <Ionicons name="mic-outline" size={21} color={BRAND} />
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          {query.trim().length < 2 ? (
            <FlatList
              data={[]}
              ListHeaderComponent={
                discoveryLoading ? (
                  <DiscoverySkeleton />
                ) : (
                  <View style={styles.discoveryContent}>
                    <View style={styles.discoveryTitleRow}>
                      <View>
                        <Text style={styles.discoveryTitle}>
                          What are you looking for?
                        </Text>
                        <Text style={styles.discoverySub}>
                          Find it fast, get it delivered.
                        </Text>
                      </View>
                      <View style={styles.deliveryBadge}>
                        <Ionicons name="flash" size={13} color="#16834A" />
                        <Text style={styles.deliveryBadgeText}>Quick find</Text>
                      </View>
                    </View>
                    {recent.length > 0 && (
                      <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                          <View style={styles.sectionTitleRow}>
                            <Ionicons
                              name="time-outline"
                              size={18}
                              color="#858B9B"
                            />
                            <Text style={styles.sectionTitle}>
                              Recent searches
                            </Text>
                          </View>
                          <Pressable
                            onPress={async () => {
                              setRecent([]);
                              await AsyncStorage.removeItem(RECENT_KEY);
                            }}
                          >
                            <Text style={styles.clear}>Clear</Text>
                          </Pressable>
                        </View>
                        <View style={styles.recentChips}>
                          {recent.map((term) => (
                            <Pressable
                              key={term}
                              onPress={() => chooseRecent(term)}
                              style={styles.recentChip}
                            >
                              <Ionicons
                                name="search-outline"
                                size={14}
                                color="#81889A"
                              />
                              <Text
                                style={styles.recentChipText}
                                numberOfLines={1}
                              >
                                {term}
                              </Text>
                              <Ionicons
                                name="arrow-up-left"
                                size={13}
                                color="#A0A5B2"
                              />
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    )}
                    {categories.length > 0 && (
                      <View style={styles.categorySection}>
                        <View style={styles.sectionHeader}>
                          <View style={styles.sectionTitleRow}>
                            <Ionicons
                              name="grid-outline"
                              size={18}
                              color={BRAND}
                            />
                            <Text style={styles.sectionTitle}>
                              Browse categories
                            </Text>
                          </View>
                          <Text style={styles.sectionHint}>
                            Explore by category
                          </Text>
                        </View>
                        <View style={styles.categoryChips}>
                          {categories.slice(0, 12).map((category, index) => {
                            const name = String(
                              category.name || category.title || "Category",
                            );
                            return (
                              <Pressable
                                key={String(
                                  category._id || category.id || name + index,
                                )}
                                style={styles.categoryChip}
                                onPress={() => {
                                  setQuery(name);
                                  void saveRecent(name);
                                }}
                              >
                                <View
                                  style={[
                                    styles.categoryChipIcon,
                                    {
                                      backgroundColor: [
                                        "#EEF0FF",
                                        "#FFF3DA",
                                        "#EAF8EF",
                                        "#FCECF5",
                                        "#EAF5FF",
                                      ][index % 5],
                                    },
                                  ]}
                                >
                                  {categoryImage(category) ? (
                                    <Image
                                      source={{ uri: categoryImage(category) }}
                                      contentFit="cover"
                                      style={styles.categoryImage}
                                      cachePolicy="memory-disk"
                                    />
                                  ) : (
                                    <Ionicons
                                      name="apps-outline"
                                      size={17}
                                      color={BRAND}
                                    />
                                  )}
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={styles.categoryChipText}
                                >
                                  {name}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    )}

                    <View style={styles.trendingSection}>
                      <View style={styles.sectionHeader}>
                        <View style={styles.sectionTitleRow}>
                          <Ionicons
                            name="trending-up"
                            size={18}
                            color="#E58A20"
                          />
                          <Text style={styles.sectionTitle}>
                            Trending products
                          </Text>
                        </View>
                        <Text style={styles.sectionHint}>
                          Popular across Odikart
                        </Text>
                      </View>
                      {discoveryLoading ? (
                        <View style={styles.discoveryLoadingRow}>
                          <ActivityIndicator color={BRAND} />
                          <Text style={styles.discoveryLoadingText}>
                            Loading trending picks…
                          </Text>
                        </View>
                      ) : trendingProducts.length > 0 ? (
                        <FlatList
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          data={trendingProducts.slice(0, 10)}
                          keyExtractor={(item) => String(item._id)}
                          contentContainerStyle={styles.discoveryProductList}
                          renderItem={({ item }) => {
                            const imageUri = productImage(item);
                            return (
                              <Pressable
                                style={styles.discoveryProductCard}
                                onPress={() =>
                                  router.push({
                                    pathname: "/product/[id]",
                                    params: { id: item._id },
                                  })
                                }
                              >
                                <View style={styles.discoveryProductImage}>
                                  {imageUri ? (
                                    <Image
                                      source={{ uri: imageUri }}
                                      contentFit="contain"
                                      style={styles.discoveryImage}
                                      cachePolicy="memory-disk"
                                    />
                                  ) : (
                                    <Ionicons
                                      name="image-outline"
                                      size={24}
                                      color="#A1A5B2"
                                    />
                                  )}
                                </View>
                                <Text
                                  numberOfLines={2}
                                  style={styles.discoveryProductName}
                                >
                                  {item.title || "Product"}
                                </Text>
                                <Text style={styles.discoveryProductPrice}>
                                  ₹{productPrice(item).toLocaleString("en-IN")}
                                </Text>
                              </Pressable>
                            );
                          }}
                        />
                      ) : (
                        <Text style={styles.discoveryEmptyText}>
                          Trending picks will appear here as products become
                          available.
                        </Text>
                      )}
                      {bestSellerProducts.length > 0 && (
                        <View style={styles.bestSellerSection}>
                          <View style={styles.sectionHeader}>
                            <View style={styles.sectionTitleRow}>
                              <Ionicons
                                name="trophy-outline"
                                size={18}
                                color="#E58A20"
                              />
                              <Text style={styles.sectionTitle}>
                                Best sellers
                              </Text>
                            </View>
                          </View>
                          <FlatList
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            data={bestSellerProducts.slice(0, 10)}
                            keyExtractor={(item) => String(item._id)}
                            contentContainerStyle={styles.discoveryProductList}
                            renderItem={({ item }) => {
                              const imageUri = productImage(item);
                              return (
                                <Pressable
                                  style={styles.discoveryProductCard}
                                  onPress={() =>
                                    router.push({
                                      pathname: "/product/[id]",
                                      params: { id: item._id },
                                    })
                                  }
                                >
                                  <View style={styles.discoveryProductImage}>
                                    {imageUri ? (
                                      <Image
                                        source={{ uri: imageUri }}
                                        contentFit="contain"
                                        style={styles.discoveryImage}
                                        cachePolicy="memory-disk"
                                      />
                                    ) : (
                                      <Ionicons
                                        name="image-outline"
                                        size={24}
                                        color="#A1A5B2"
                                      />
                                    )}
                                  </View>
                                  <Text
                                    numberOfLines={2}
                                    style={styles.discoveryProductName}
                                  >
                                    {item.title || "Product"}
                                  </Text>
                                  <Text style={styles.discoveryProductPrice}>
                                    ₹
                                    {productPrice(item).toLocaleString("en-IN")}
                                  </Text>
                                </Pressable>
                              );
                            }}
                          />
                        </View>
                      )}
                    </View>
                  </View>
                )
              }
              contentContainerStyle={styles.discoveryListContent}
              keyboardShouldPersistTaps="handled"
            />
          ) : (
            <View style={styles.resultsWrap}>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <FlatList
                key="search-grid-2-columns"
                data={filteredResults}
                numColumns={2}
                keyExtractor={(item) => String(item._id)}
                keyboardShouldPersistTaps="handled"
                columnWrapperStyle={styles.searchGridRow}
                contentContainerStyle={styles.searchGridContent}
                ListHeaderComponent={
                  <>
                    <View style={styles.resultsHeading}>
                      <Text style={styles.resultsTitle}>Results</Text>
                      <Text style={styles.resultsSubtitle}>
                        {loading
                          ? "Finding the best matches…"
                          : `${filteredResults.length} products found`}
                      </Text>
                    </View>
                    {results.length > 0 && (
                      <View style={styles.searchSuggestions}>
                        {results.slice(0, 5).map((item) => {
                          const imageUri = productImage(item);
                          return (
                            <Pressable
                              key={`suggest-${item._id}`}
                              style={styles.searchSuggestionRow}
                              onPress={() => {
                                setQuery(productTitle(item) || query);
                                void saveRecent(productTitle(item) || query);
                                Keyboard.dismiss();
                              }}
                            >
                              <View style={styles.suggestionThumb}>
                                {imageUri ? (
                                  <Image
                                    source={{ uri: imageUri }}
                                    contentFit="contain"
                                    style={styles.suggestionImage}
                                    cachePolicy="memory-disk"
                                  />
                                ) : (
                                  <Ionicons
                                    name="search-outline"
                                    size={18}
                                    color="#8C92A2"
                                  />
                                )}
                              </View>
                              <Text
                                style={styles.suggestionText}
                                numberOfLines={1}
                              >
                                {productTitle(item) || query}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.filterBarScroll}
                      contentContainerStyle={styles.filterBar}
                    >
                      <Pressable
                        onPress={() => setFilterModal("filters")}
                        style={[
                          styles.filterChip,
                          styles.filterChipPrimary,
                          activeFilterCount > 0 && styles.filterChipActive,
                        ]}
                      >
                        <Ionicons
                          name="options-outline"
                          size={15}
                          color={activeFilterCount > 0 ? BRAND : "#FFFFFF"}
                        />
                        <Text
                          style={[
                            styles.filterChipText,
                            styles.filterChipPrimaryText,
                            activeFilterCount > 0 &&
                              styles.filterChipTextActive,
                          ]}
                        >
                          Filters
                          {activeFilterCount > 0
                            ? ` · ${activeFilterCount}`
                            : ""}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setFilterModal("sort")}
                        style={[
                          styles.filterChip,
                          sortBy !== "relevance" && styles.filterChipActive,
                        ]}
                      >
                        <Ionicons
                          name="swap-vertical-outline"
                          size={14}
                          color={sortBy !== "relevance" ? BRAND : "#4B5264"}
                        />
                        <Text
                          style={[
                            styles.filterChipText,
                            sortBy !== "relevance" &&
                              styles.filterChipTextActive,
                          ]}
                        >
                          Sort
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setFilterModal("price")}
                        style={[
                          styles.filterChip,
                          priceRange !== "all" && styles.filterChipActive,
                        ]}
                      >
                        <Ionicons
                          name="pricetag-outline"
                          size={14}
                          color={priceRange !== "all" ? BRAND : "#4B5264"}
                        />
                        <Text
                          style={[
                            styles.filterChipText,
                            priceRange !== "all" && styles.filterChipTextActive,
                          ]}
                        >
                          Price
                        </Text>
                      </Pressable>
                    </ScrollView>
                    {loading && results.length === 0 ? (
                      <View style={styles.searchGridSkeleton}>
                        {Array.from({ length: 6 }).map((_, i) => (
                          <View key={i} style={styles.searchSkeletonCard}>
                            <View style={styles.searchSkeletonImage} />
                            <View style={styles.searchSkeletonLine} />
                            <View style={styles.searchSkeletonShortLine} />
                            <View style={styles.searchSkeletonPrice} />
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {!loading && !error && results.length === 0 ? (
                      <View style={styles.emptyState}>
                        <View style={styles.emptyIcon}>
                          <Ionicons
                            name="search-outline"
                            size={27}
                            color={BRAND}
                          />
                        </View>
                        <Text style={styles.emptyTitle}>No products found</Text>
                        <Text style={styles.empty}>
                          Try another keyword or browse popular searches.
                        </Text>
                      </View>
                    ) : null}
                  </>
                }
                renderItem={({ item }) => {
                  const imageUri = productImage(item);
                  return (
                    <View style={styles.gridProductCard}>
                      <Pressable
                        style={styles.gridProductImageWrap}
                        onPress={() =>
                          router.push({
                            pathname: "/product/[id]",
                            params: { id: item._id },
                          })
                        }
                      >
                        {imageUri ? (
                          <Image
                            source={{ uri: imageUri }}
                            contentFit="contain"
                            style={styles.gridProductImage}
                            cachePolicy="memory-disk"
                          />
                        ) : (
                          <Ionicons
                            name="image-outline"
                            size={26}
                            color="#A1A5B2"
                          />
                        )}
                        {item.discount || item.discountPercentage ? (
                          <View style={styles.productDiscountBadge}>
                            <Text style={styles.productDiscountText}>
                              {String(
                                item.discount ||
                                  `${item.discountPercentage}% OFF`,
                              )}
                            </Text>
                          </View>
                        ) : null}
                        <Pressable
                          onPress={() => void handleWishlistToggle(item)}
                          style={styles.wishlistButton}
                          hitSlop={8}
                        >
                          <Ionicons
                            name={
                              wishlistIds.includes(String(item._id))
                                ? "heart"
                                : "heart-outline"
                            }
                            size={18}
                            color={
                              wishlistIds.includes(String(item._id))
                                ? "#E33B66"
                                : "#424A60"
                            }
                          />
                        </Pressable>
                      </Pressable>
                      <View style={styles.gridCardBody}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/product/[id]",
                              params: { id: item._id },
                            })
                          }
                        >
                          <Text
                            style={styles.gridProductTitle}
                            numberOfLines={1}
                          >
                            {productTitle(item)}
                          </Text>
                        </Pressable>
                        {productUnit(item) ? (
                          <Text style={styles.gridUnitText} numberOfLines={1}>
                            {productUnit(item)}
                          </Text>
                        ) : null}
                        <View style={styles.gridPriceRow}>
                          <Text style={styles.gridPrice} numberOfLines={1}>
                            ₹{productPrice(item).toLocaleString("en-IN")}
                          </Text>
                          {(() => {
                            const original = Number(
                              item.variants?.find((v) => v.isActive !== false)
                                ?.originalPrice ||
                                (item as any).originalPrice ||
                                0,
                            );
                            return original > productPrice(item) ? (
                              <Text style={styles.gridOriginalPrice}>
                                ₹{original.toLocaleString("en-IN")}
                              </Text>
                            ) : null;
                          })()}
                        </View>
                        <View style={styles.gridMetaRow}>
                          {typeof item.rating === "number" &&
                          item.rating > 0 ? (
                            <View style={styles.gridRatingRow}>
                              <Ionicons name="star" size={12} color="#E5A62D" />
                              <Text style={styles.gridRating}>
                                {item.rating.toFixed(1)}
                              </Text>
                            </View>
                          ) : (
                            <Text style={styles.gridNewTag}>New</Text>
                          )}
                          {item.stock !== undefined &&
                          Number(item.stock) <= 0 ? (
                            <View style={styles.gridSoldOut}>
                              <Text style={styles.gridSoldOutText}>
                                Sold out
                              </Text>
                            </View>
                          ) : cartQuantities[String(item._id)] > 0 ? (
                            <View style={styles.cartStepper}>
                              <Pressable
                                disabled={cartBusyId === String(item._id)}
                                onPress={() =>
                                  void handleCartAction(item, "decrease")
                                }
                                style={styles.stepperButton}
                              >
                                <Ionicons
                                  name="remove"
                                  size={16}
                                  color={BRAND}
                                />
                              </Pressable>
                              <Text style={styles.stepperQty}>
                                {cartQuantities[String(item._id)]}
                              </Text>
                              <Pressable
                                disabled={cartBusyId === String(item._id)}
                                onPress={() =>
                                  void handleCartAction(item, "increase")
                                }
                                style={styles.stepperButton}
                              >
                                <Ionicons name="add" size={16} color={BRAND} />
                              </Pressable>
                            </View>
                          ) : (
                            <Pressable
                              disabled={cartBusyId === String(item._id)}
                              onPress={() => void handleCartAction(item, "add")}
                              style={[
                                styles.addButton,
                                cartBusyId === String(item._id) &&
                                  styles.addButtonBusy,
                              ]}
                            >
                              {cartBusyId === String(item._id) ? (
                                <ActivityIndicator size="small" color={BRAND} />
                              ) : (
                                <Text style={styles.addButtonText}>ADD</Text>
                              )}
                            </Pressable>
                          )}
                        </View>
                      </View>
                    </View>
                  );
                }}
              />
            </View>
          )}
          <Modal
            visible={filterModal !== null}
            transparent
            animationType="fade"
            onRequestClose={() => setFilterModal(null)}
          >
            <View style={styles.filterOverlay}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setFilterModal(null)}
              />
              <View style={styles.filterSheetWrap}>
                <View style={styles.filterSheet}>
                  <View style={styles.filterSheetHeader}>
                    <View>
                      <Text style={styles.filterSheetEyebrow}>
                        REFINE YOUR SEARCH
                      </Text>
                      <Text style={styles.filterSheetTitle}>
                        {filterModal === "sort"
                          ? "Sort products"
                          : filterModal === "price"
                            ? "Price range"
                            : "Filters"}
                      </Text>
                      <Text style={styles.filterSheetSubtitle}>
                        Choose what matters to you
                      </Text>
                    </View>
                  </View>
                  {filterModal === "sort"
                    ? [
                        { value: "relevance", label: "Relevance" },
                        { value: "priceLow", label: "Price: Low to High" },
                        { value: "priceHigh", label: "Price: High to Low" },
                        { value: "name", label: "Name: A to Z" },
                      ].map((option) => (
                        <Pressable
                          key={option.value}
                          onPress={() => {
                            setSortBy(option.value as any);
                            setFilterModal(null);
                          }}
                          style={styles.filterOption}
                        >
                          <Text style={styles.filterOptionText}>
                            {option.label}
                          </Text>
                          <Ionicons
                            name={
                              sortBy === option.value
                                ? "radio-button-on"
                                : "radio-button-off"
                            }
                            size={20}
                            color={BRAND}
                          />
                        </Pressable>
                      ))
                    : [
                        { value: "all", label: "Any price" },
                        { value: "under100", label: "Under ₹100" },
                        { value: "100to300", label: "₹100 – ₹300" },
                        { value: "above300", label: "Above ₹300" },
                      ].map((option) => (
                        <Pressable
                          key={option.value}
                          onPress={() => {
                            setPriceRange(option.value as any);
                            setFilterModal(null);
                          }}
                          style={styles.filterOption}
                        >
                          <Text style={styles.filterOptionText}>
                            {option.label}
                          </Text>
                          <Ionicons
                            name={
                              priceRange === option.value
                                ? "radio-button-on"
                                : "radio-button-off"
                            }
                            size={20}
                            color={BRAND}
                          />
                        </Pressable>
                      ))}
                  <View style={styles.filterActions}>
                    <Pressable
                      style={styles.filterReset}
                      onPress={() => {
                        setPriceRange("all");
                        setSortBy("relevance");
                      }}
                    >
                      <Text style={styles.filterResetText}>Reset</Text>
                    </Pressable>
                    <Pressable
                      style={styles.filterApply}
                      onPress={() => setFilterModal(null)}
                    >
                      <Text style={styles.filterApplyText}>
                        Show {filteredResults.length} products
                      </Text>
                    </Pressable>
                  </View>
                </View>
                <Pressable
                  onPress={() => setFilterModal(null)}
                  style={styles.filterFloatingClose}
                  accessibilityLabel="Close filters"
                >
                  <Ionicons name="close" size={22} color={BRAND} />
                </Pressable>
              </View>
            </View>
          </Modal>

          <Modal
            visible={voiceOpen}
            transparent
            animationType="slide"
            onRequestClose={closeVoice}
          >
            <View style={styles.voiceOverlay}>
              <Pressable style={StyleSheet.absoluteFill} onPress={closeVoice} />
              <View style={styles.voiceSheet}>
                <Pressable
                  onPress={closeVoice}
                  style={styles.voiceClose}
                  accessibilityLabel="Close voice search"
                >
                  <Ionicons name="close" size={24} color="#222" />
                </Pressable>
                <Text style={styles.voiceTitle}>
                  {voiceError
                    ? "Didn't catch that"
                    : listening
                      ? "Listening…"
                      : "Voice search"}
                </Text>
                <Text style={styles.voiceHint}>
                  {voiceError ||
                    (listening
                      ? "Say a product, brand or category"
                      : "Tap the mic and start speaking")}
                </Text>
                <Pressable
                  onPress={
                    listening ? stopVoice : () => beginListening(voiceLang)
                  }
                  style={styles.voiceMic}
                  accessibilityRole="button"
                  accessibilityLabel={
                    listening ? "Stop listening" : "Start listening"
                  }
                >
                  <Ionicons
                    name={listening ? "stop" : "mic"}
                    size={30}
                    color="#fff"
                  />
                </Pressable>
                <Text style={styles.voiceTranscript}>{transcript || " "}</Text>
                <View style={styles.voiceLangRow}>
                  {VOICE_LANGS.map((l) => (
                    <Pressable
                      key={l.code}
                      onPress={() => changeVoiceLang(l.code)}
                      style={[
                        styles.voiceLang,
                        voiceLang === l.code && styles.voiceLangActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.voiceLangText,
                          voiceLang === l.code && styles.voiceLangTextActive,
                        ]}
                      >
                        {l.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable onPress={closeVoice} style={styles.voiceCancel}>
                  <Text style={styles.voiceCancelText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          </Modal>
        </SafeAreaView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screenRoot: { flex: 1, backgroundColor: BRAND },
  statusBarSpacer: {
    height: StatusBar.currentHeight || 0,
    backgroundColor: "#FFFFFF",
  },
  safe: { flex: 1, backgroundColor: "#F7F8FC" },
  topChrome: {
    backgroundColor: "#FFFFFF",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF0F5",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  backButton: {
    width: 40,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: "#F2F3F8",
  },
  searchBox: {
    flex: 1,
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: "#F5F6FA",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: "#E9ECF3",
  },
  input: { flex: 1, fontSize: 14, color: "#171A2B", paddingVertical: 10 },
  skeletonBlock: { backgroundColor: "#E9ECF3", borderRadius: 8 },
  skeletonTitle: { width: "72%", height: 22, marginBottom: 8 },
  skeletonSubtitle: { width: "48%", height: 12 },
  skeletonBadge: { width: 76, height: 25, borderRadius: 20 },
  skeletonSection: { marginTop: 24 },
  skeletonSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  skeletonSectionTitle: { width: 130, height: 16 },
  skeletonSmallHint: { width: 82, height: 11 },
  skeletonChipRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  skeletonChip: { width: 88, height: 34, borderRadius: 12 },
  skeletonCategoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  skeletonCategoryTile: { width: "23%", alignItems: "center", padding: 6 },
  skeletonCategoryImage: { width: "100%", aspectRatio: 1, borderRadius: 14 },
  skeletonCategoryName: { width: "72%", height: 10, marginTop: 7 },
  skeletonProductRow: { flexDirection: "row", gap: 10 },
  skeletonProductCard: {
    width: 142,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF4",
  },
  skeletonProductImage: { height: 112, borderRadius: 12 },
  skeletonProductText: { width: "90%", height: 11, marginTop: 9 },
  skeletonPrice: { width: "50%", height: 14, marginTop: 8 },
  skeletonLocalBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginTop: 25,
    borderRadius: 18,
    padding: 14,
    backgroundColor: "#EEF0FF",
    borderWidth: 1,
    borderColor: "#E1E5FF",
  },
  skeletonBannerIcon: { width: 38, height: 38, borderRadius: 12 },
  skeletonBannerTitle: { width: "70%", height: 13 },
  skeletonBannerSubtitle: { width: "85%", height: 10, marginTop: 5 },
  categoryImage: { width: "100%", height: "100%", borderRadius: 12 },
  discoveryListContent: { paddingBottom: 28 },
  discoveryContent: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 30,
  },
  discoveryTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  discoveryTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#1C2031",
    letterSpacing: -0.45,
  },
  discoverySub: { fontSize: 12, color: "#858B9B", marginTop: 5 },
  deliveryBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 20,
    backgroundColor: "#E8F7EF",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  deliveryBadgeText: { fontSize: 11, fontWeight: "800", color: "#16834A" },
  section: { marginTop: 24 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  sectionTitle: { fontSize: 15, fontWeight: "900", color: "#22253A" },
  clear: { color: BRAND, fontSize: 12, fontWeight: "800" },
  recentChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  recentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    maxWidth: "100%",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF5",
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  recentChipText: {
    maxWidth: 150,
    fontSize: 12,
    color: "#464B5E",
    fontWeight: "600",
  },
  categorySection: { marginTop: 22 },
  categoryChips: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  categoryChip: {
    width: "31%",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 5,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF4",
  },
  categoryChipIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
  },
  categoryChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#34394D",
    textAlign: "center",
  },
  trendingSection: { marginTop: 28 },
  popularHeading: { marginBottom: 3 },
  sectionHint: { fontSize: 12, color: "#9298A9", marginTop: 5 },
  popularGrid: { marginTop: 13, gap: 9 },
  popularTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 15,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF4",
  },
  popularTileIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  popularTilePurple: { backgroundColor: "#ECEEFF" },
  popularTileYellow: { backgroundColor: "#FFF5DB" },
  popularTileMint: { backgroundColor: "#E8F7EF" },
  popularTileText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#33384B",
  },
  localDiscoveryCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginTop: 25,
    borderRadius: 18,
    padding: 14,
    backgroundColor: "#EEF0FF",
    borderWidth: 1,
    borderColor: "#E1E5FF",
  },
  localDiscoveryIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: BRAND,
    alignItems: "center",
    justifyContent: "center",
  },
  localDiscoveryTitle: { fontSize: 13, fontWeight: "900", color: "#2A2D46" },
  localDiscoverySub: { fontSize: 11, color: "#727891", marginTop: 4 },
  discoveryLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 20,
  },
  discoveryLoadingText: { fontSize: 12, color: "#7D8495", fontWeight: "600" },
  discoveryEmptyText: { color: "#8A90A0", fontSize: 12, paddingVertical: 16 },
  discoveryProductList: { paddingRight: 4, gap: 10 },
  discoveryProductCard: {
    width: 142,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF4",
  },
  discoveryProductImage: {
    height: 112,
    borderRadius: 12,
    backgroundColor: "#F5F6FA",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  discoveryImage: { width: "100%", height: "100%" },
  discoveryProductName: {
    fontSize: 12,
    color: "#33384B",
    fontWeight: "700",
    marginTop: 9,
    minHeight: 32,
  },
  discoveryProductPrice: {
    fontSize: 15,
    fontWeight: "900",
    color: BRAND,
    marginTop: 5,
  },
  bestSellerSection: { marginTop: 22 },
  resultsWrap: { flex: 1, backgroundColor: "#FAFAFC" },
  searchGridContent: { paddingHorizontal: 12, paddingBottom: 30 },
  searchGridRow: { justifyContent: "space-between", gap: 8 },
  searchSuggestions: { paddingHorizontal: 8, paddingTop: 4, paddingBottom: 10 },
  searchSuggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 56,
  },
  suggestionThumb: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#ECEEF3",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  suggestionImage: { width: "100%", height: "100%" },
  suggestionText: {
    flex: 1,
    fontSize: 14,
    color: "#3D4353",
    fontWeight: "600",
  },
  filterBarScroll: {
    marginHorizontal: -12,
    marginBottom: 12,
    maxHeight: 62,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#F0F2F7",
  },
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 11,
    minHeight: 40,
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E3E8F7",
  },
  filterChipActive: { backgroundColor: "#E7EDFF", borderColor: BRAND },
  filterChipTextActive: { color: BRAND, fontWeight: "800" },
  filterOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,18,35,0.48)",
  },
  filterSheetWrap: { width: "100%", position: "relative" },
  filterSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 30,
    borderTopWidth: 1,
    borderColor: "#F0F1F6",
  },
  filterFloatingClose: {
    position: "absolute",
    left: "50%",
    marginLeft: -22,
    top: -54,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#EEF3FF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: BRAND,
    shadowColor: BRAND,
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  filterSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  filterSheetEyebrow: {
    color: "#9299AA",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 5,
  },
  filterSheetSubtitle: { color: "#8A90A0", fontSize: 12, marginTop: 5 },
  filterSheetTitle: {
    fontSize: 23,
    fontWeight: "900",
    color: "#20243A",
    letterSpacing: -0.5,
  },

  filterGroupLabel: {
    color: "#33394E",
    fontWeight: "900",
    marginTop: 18,
    marginBottom: 8,
    fontSize: 13,
    letterSpacing: 0.1,
  },
  filterOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 15,
    paddingHorizontal: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ECEEF4",
    marginBottom: 8,
    backgroundColor: "#FFFFFF",
  },
  filterOptionText: { color: "#33384B", fontSize: 14, fontWeight: "700" },
  filterActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#F0F1F5",
  },
  filterReset: {
    flex: 1,
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#DDE2ED",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  filterResetText: { color: BRAND, fontWeight: "800" },
  filterApply: {
    flex: 2,
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: BRAND,
    alignItems: "center",
    justifyContent: "center",
  },
  filterApplyText: { color: "#FFFFFF", fontWeight: "900" },
  filterChipText: { color: "#4B5264", fontSize: 12, fontWeight: "700" },
  gridProductCard: {
    width: "48.5%",
    marginBottom: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 17,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E9ECF5",
    shadowColor: BRAND,
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  gridProductImageWrap: {
    height: 118,
    backgroundColor: "#F6F7FB",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
    borderBottomWidth: 1,
    borderBottomColor: "#F2F3F7",
  },
  gridCardBody: { paddingHorizontal: 9, paddingBottom: 8, paddingTop: 7 },
  productDiscountBadge: {
    position: "absolute",
    left: 5,
    top: 5,
    backgroundColor: "#E8F0FF",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  productDiscountText: { fontSize: 9, fontWeight: "900", color: BRAND_DARK },
  gridProductImage: { width: "100%", height: "100%" },
  productMiniBadge: {
    position: "absolute",
    right: 5,
    top: 5,
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: "#FFFFFFDD",
    alignItems: "center",
    justifyContent: "center",
  },
  gridUnitText: {
    fontSize: 10,
    lineHeight: 13,
    color: "#71798C",
    marginTop: 2,
  },
  gridPrice: {
    fontSize: 16,
    lineHeight: 21,
    color: "#15182A",
    fontWeight: "900",
  },
  gridPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 22,
  },
  gridMetaRow: {
    minHeight: 33,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    marginTop: 2,
  },
  gridRatingRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  gridNewTag: { fontSize: 10, fontWeight: "800", color: BRAND },
  gridSoldOut: {
    backgroundColor: "#FDECEC",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  gridSoldOutText: { fontSize: 9, fontWeight: "800", color: "#B42335" },
  gridProductTitle: {
    fontSize: 12,
    lineHeight: 16,
    color: "#282C3D",
    fontWeight: "800",
  },
  gridRating: { fontSize: 10, color: "#35394B", fontWeight: "700" },
  addButton: {
    borderWidth: 1.2,
    borderColor: BRAND,
    borderRadius: 10,
    alignSelf: "flex-end",
    minWidth: 54,
    height: 31,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF3FF",
  },
  addButtonBusy: { opacity: 0.65 },
  wishlistButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#FFFFFFEE",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#EFF0F5",
  },
  gridOriginalPrice: {
    fontSize: 10,
    color: "#9BA1AF",
    textDecorationLine: "line-through",
  },
  cartStepper: {
    height: 31,
    minWidth: 76,
    borderRadius: 10,
    backgroundColor: BRAND,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 3,
  },
  stepperButton: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  stepperQty: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    minWidth: 18,
    textAlign: "center",
  },
  addButtonText: {
    fontSize: 11,
    fontWeight: "900",
    color: BRAND,
    letterSpacing: 0.25,
  },
  searchGridSkeleton: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  searchSkeletonCard: { width: "48.5%", marginBottom: 16 },
  searchSkeletonImage: {
    aspectRatio: 1,
    backgroundColor: "#E8EAF0",
    borderRadius: 12,
  },
  searchSkeletonLine: {
    height: 10,
    width: "90%",
    backgroundColor: "#E8EAF0",
    borderRadius: 5,
    marginTop: 9,
  },
  searchSkeletonShortLine: {
    height: 10,
    width: "60%",
    backgroundColor: "#E8EAF0",
    borderRadius: 5,
    marginTop: 7,
  },
  searchSkeletonPrice: {
    height: 17,
    width: "40%",
    backgroundColor: "#E8EAF0",
    borderRadius: 5,
    marginTop: 10,
  },
  resultsHeading: { paddingHorizontal: 18, paddingTop: 17, paddingBottom: 3 },
  resultsTitle: {
    fontSize: 19,
    fontWeight: "900",
    color: "#202337",
    letterSpacing: -0.3,
  },
  resultsSubtitle: { fontSize: 13, color: "#7C8293", marginTop: 4 },
  loadingState: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 24,
  },
  loadingText: { fontSize: 13, color: "#7D8495", fontWeight: "600" },
  emptyState: { alignItems: "center", paddingTop: 42, paddingHorizontal: 24 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: "#ECEEFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: "#23263B" },
  empty: {
    textAlign: "center",
    color: "#8A90A0",
    marginTop: 8,
    paddingHorizontal: 20,
    lineHeight: 19,
  },
  error: {
    textAlign: "center",
    color: "#B91C1C",
    marginTop: 22,
    paddingHorizontal: 20,
  },
  resultCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EEF0F5",
    marginBottom: 10,
    backgroundColor: "#FFFFFF",
  },
  productImageWrap: {
    width: 78,
    height: 78,
    borderRadius: 14,
    backgroundColor: "#F5F6FA",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  productImage: { width: "100%", height: "100%" },
  productTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#202337",
    lineHeight: 19,
  },
  price: { marginTop: 7, fontSize: 17, fontWeight: "900", color: BRAND },
  rating: { marginTop: 5, fontSize: 12, color: "#D97706", fontWeight: "700" },
  voiceOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(12,14,28,0.52)",
  },
  voiceSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 24,
    alignItems: "center",
    paddingBottom: 34,
  },
  voiceClose: {
    alignSelf: "flex-end",
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F2F3F7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  voiceTitle: {
    fontSize: 23,
    fontWeight: "900",
    color: "#191B2C",
    letterSpacing: -0.4,
  },
  voiceHint: {
    fontSize: 14,
    color: "#747A8C",
    marginTop: 7,
    textAlign: "center",
    lineHeight: 20,
  },
  voiceMic: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: BRAND_PURPLE,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 26,
  },
  voiceTranscript: {
    minHeight: 46,
    textAlign: "center",
    color: "#272A3C",
    fontSize: 16,
    marginTop: 20,
    paddingHorizontal: 10,
    lineHeight: 23,
  },
  voiceLangRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  voiceLang: {
    borderWidth: 1,
    borderColor: "#E2E5EE",
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  voiceLangActive: { backgroundColor: BRAND, borderColor: BRAND },
  voiceLangText: { color: "#454A5D", fontSize: 13, fontWeight: "700" },
  voiceLangTextActive: { color: "#FFFFFF" },
  voiceCancel: { marginTop: 22, paddingVertical: 10, paddingHorizontal: 22 },
  voiceCancelText: { color: BRAND, fontWeight: "900", fontSize: 14 },
});
