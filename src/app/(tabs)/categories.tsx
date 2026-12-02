import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import notFoundImage from "../../../assets/images/search.webp";
import api from "../../api/api";
import { getToken } from "../../api/authStorage";
import {
  addToCart,
  decreaseCartItem,
  getCart,
  increaseCartItem,
} from "../../api/cart";
import { getCategories } from "../../api/categories";
import { getProducts } from "../../api/products";
import {
  addToWishlist,
  getWishlist,
  getWishlistProductIds,
  removeFromWishlist,
} from "../../api/wishlist";
import FloatingViewCart from "../../components/FloatingViewCart";

type Category = {
  _id?: string;
  id?: string;
  name?: string;
  title?: string;
  image?: any;
  imageUrl?: any;
  thumbnail?: any;
  icon?: string;
  productCount?: number;
  count?: number;
  [key: string]: any;
};

type Product = {
  _id?: string;
  id?: string;
  name?: string;
  title?: string;
  description?: string;
  price?: number | string;
  salePrice?: number | string;
  sellingPrice?: number | string;
  discountedPrice?: number | string;
  originalPrice?: number | string;
  mrp?: number | string;
  discount?: number | string;
  discountPercentage?: number | string;
  image?: any;
  images?: any;
  productImage?: any;
  category?: any;
  subcategory?: any;
  [key: string]: any;
};

type SubCategory = {
  _id?: string;
  id?: string;
  name?: string;
  title?: string;
  image?: any;
  [key: string]: any;
};

type CacheData = {
  savedAt: number;
  categories: Category[];
  products: Product[];
};

const CACHE_KEY = "@odikart/category-products-layout-v3";
const BRAND_LOGO_CACHE_KEY = "@odikart/category-brand-logos-v1";
const SUBCATEGORY_CACHE_PREFIX = "@odikart/category-subcategories-v1:";

const COLORS = {
  ink: "#182238",
  muted: "#7D8798",
  primary: "#263D9B",
  blue: "#2563EB",
  purple: "#7138D5",
  pale: "#F5F6FC",
  line: "#E9ECF4",
  white: "#FFFFFF",
};

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  grocery: "basket-outline",
  groceries: "basket-outline",
  "food & snacks": "fast-food-outline",
  snacks: "fast-food-outline",
  fashion: "shirt-outline",
  clothes: "shirt-outline",
  electronics: "phone-portrait-outline",
  "home & living": "home-outline",
  "home needs": "home-outline",
  "home & kitchen": "home-outline",
  "beauty & care": "color-palette-outline",
  "beauty & personal care": "color-palette-outline",
  "health & fitness": "fitness-outline",
  "health and beauty": "heart-outline",
  handicrafts: "color-palette-outline",
  "handloom & sarees": "shirt-outline",
  "books & stationery": "book-outline",
  "toys & games": "game-controller-outline",
  "baby & kids": "happy-outline",
  "festive & puja": "sparkles-outline",
};

const getId = (item: any) =>
  String(item?._id || item?.id || item?.categoryId || "");
const getName = (item: any) => String(item?.name || item?.title || "Category");

function unwrapList(response: any, key: string): any[] {
  let value = response;
  for (let i = 0; i < 6 && value; i += 1) {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.[key])) return value[key];
    if (Array.isArray(value?.results)) return value.results;
    if (Array.isArray(value?.items)) return value.items;
    if (Array.isArray(value?.docs)) return value.docs;
    if (Array.isArray(value?.[`${key}List`])) return value[`${key}List`];
    value = value?.data ?? value?.payload ?? value?.result;
  }
  return [];
}

function findImage(value: any, depth = 0): string {
  if (!value || depth > 6) return "";

  if (typeof value === "string") {
    const url = value.trim();
    if (!url) return "";
    if (/^(https?:\/\/|file:\/\/|content:\/\/)/i.test(url)) return url;
    // The API may return image paths instead of absolute URLs.
    const base = String((api as any)?.defaults?.baseURL || "").trim();
    if (!base) return "";
    const cleanBase = base.replace(/\/+$/, "");
    if (url.startsWith("/")) {
      const origin = cleanBase.match(/^(https?:\/\/[^/]+)/i)?.[1] || cleanBase;
      return `${origin}${url}`;
    }
    return `${cleanBase}/${url.replace(/^\/+/, "")}`;
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findImage(entry, depth + 1);
      if (found) return found;
    }
    return "";
  }

  if (typeof value === "object") {
    // Common product image properties first, then inspect nested Cloudinary/API objects.
    const preferredKeys = [
      "secure_url",
      "secureUrl",
      "url",
      "uri",
      "imageUrl",
      "image_url",
      "src",
      "path",
      "Location",
      "location",
      "original",
      "large",
      "medium",
      "thumbnail",
      "image",
      "publicUrl",
      "downloadURL",
    ];
    for (const key of preferredKeys) {
      if (value[key] != null) {
        const found = findImage(value[key], depth + 1);
        if (found) return found;
      }
    }
    // Some APIs use an unanticipated property name for their image object.
    for (const [key, nested] of Object.entries(value)) {
      if (/image|photo|picture|gallery|media|asset/i.test(key)) {
        const found = findImage(nested, depth + 1);
        if (found) return found;
      }
    }
  }
  return "";
}

function getProductImage(product: Product): string {
  return findImage({
    image: product.image,
    images: product.images,
    productImage: product.productImage,
    productImages: product.productImages,
    thumbnail: product.thumbnail,
    imageUrl: product.imageUrl,
    image_url: product.image_url,
    photos: product.photos,
    gallery: product.gallery,
    mainImage: product.mainImage,
    featuredImage: product.featuredImage,
    coverImage: product.coverImage,
    media: product.media,
    variants: product.variants,
  });
}

function getProductImages(product: Product): string[] {
  const candidates = [
    product.images,
    product.productImages,
    product.gallery,
    product.photos,
    product.media,
    product.image,
    product.productImage,
    product.imageUrl,
    product.image_url,
    product.thumbnail,
    product.mainImage,
    product.featuredImage,
    product.coverImage,
  ];
  const result: string[] = [];
  const collect = (value: any, depth = 0) => {
    if (!value || depth > 6 || result.length >= 12) return;
    if (typeof value === "string") {
      const url = findImage(value);
      if (url && !result.includes(url)) result.push(url);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry) => collect(entry, depth + 1));
      return;
    }
    if (typeof value === "object") {
      const keys = [
        "secure_url",
        "secureUrl",
        "url",
        "uri",
        "imageUrl",
        "image_url",
        "src",
        "path",
        "original",
        "large",
        "medium",
        "thumbnail",
        "image",
        "publicUrl",
        "downloadURL",
      ];
      keys.forEach((key) => {
        if (value[key] != null) collect(value[key], depth + 1);
      });
      Object.entries(value).forEach(([key, nested]) => {
        if (
          /image|photo|picture|gallery|media|asset/i.test(key) &&
          !keys.includes(key)
        )
          collect(nested, depth + 1);
      });
    }
  };
  candidates.forEach(collect);
  const fallback = getProductImage(product);
  if (fallback && !result.includes(fallback)) result.unshift(fallback);
  return result;
}

function getCategoryImage(category: Category): string {
  return findImage(
    category.image ??
      category.imageUrl ??
      category.thumbnail ??
      category.categoryImage ??
      category.category_image ??
      category.icon,
  );
}

function getSubCategoryImage(subCategory: SubCategory): string {
  return findImage({
    image: subCategory.image,
    images: subCategory.images,
    imageUrl: subCategory.imageUrl,
    image_url: subCategory.image_url,
    thumbnail: subCategory.thumbnail,
    thumbnailUrl: subCategory.thumbnailUrl,
    thumb: subCategory.thumb,
    photo: subCategory.photo,
    picture: subCategory.picture,
    banner: subCategory.banner,
    subCategoryImage: subCategory.subCategoryImage,
    subcategoryImage: subCategory.subcategoryImage,
    subcategoryImageUrl: subCategory.subcategoryImageUrl,
    subcategory_image: subCategory.subcategory_image,
    categoryImage: subCategory.categoryImage,
    icon: subCategory.icon,
  });
}

const SUBCATEGORY_COLORS = [
  { background: "#E8F1FF", icon: "#3973C9" },
  { background: "#FFF0E5", icon: "#D97732" },
  { background: "#E8F7EE", icon: "#278653" },
  { background: "#F4EAFE", icon: "#8650C4" },
  { background: "#FFF1F3", icon: "#D34E70" },
  { background: "#E5F7F8", icon: "#238B91" },
  { background: "#FFF7DF", icon: "#B88620" },
  { background: "#EDEEFF", icon: "#5546C7" },
];

function getSubCategoryColor(index: number) {
  return SUBCATEGORY_COLORS[index % SUBCATEGORY_COLORS.length];
}

function SubCategoryThumb({
  subCategory,
  index,
}: {
  subCategory: SubCategory;
  index: number;
}) {
  const [failed, setFailed] = useState(false);
  const uri = getSubCategoryImage(subCategory);
  const colors = getSubCategoryColor(index);
  const thumbStyle = { backgroundColor: colors.background };

  return (
    <View style={[styles.subCategoryThumbWrap, thumbStyle]}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={styles.subCategoryImage}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <Ionicons name="grid-outline" size={16} color={colors.icon} />
      )}
    </View>
  );
}

function getProductName(product: Product) {
  return String(product.name || product.title || "Product");
}

function asNumber(value: any): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").replace(/[^\d.]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value && typeof value === "object")
    return asNumber(
      value.amount ??
        value.value ??
        value.price ??
        value.sellingPrice ??
        value.salePrice,
    );
  return 0;
}
function firstPrice(values: any[]): number {
  for (const value of values) {
    const n = asNumber(value);
    if (n > 0) return n;
  }
  return 0;
}
function getSellingPrice(product: Product): number {
  const p = product.pricing || product.priceDetails || product.prices || {};
  const v = Array.isArray(product.variants) ? product.variants[0] || {} : {};
  const vp = v.pricing || v.priceDetails || {};
  return firstPrice([
    product.salePrice,
    product.sellingPrice,
    product.discountedPrice,
    product.finalPrice,
    product.offerPrice,
    product.discounted_price,
    p.salePrice,
    p.sellingPrice,
    p.discountedPrice,
    p.finalPrice,
    p.offerPrice,
    p.price,
    product.price,
    v.salePrice,
    v.sellingPrice,
    v.discountedPrice,
    v.finalPrice,
    v.offerPrice,
    vp.salePrice,
    vp.sellingPrice,
    vp.discountedPrice,
    vp.finalPrice,
    v.price,
    v.mrp,
    product.minimumPrice,
    product.minPrice,
  ]);
}
function getMrp(product: Product): number {
  const p = product.pricing || product.priceDetails || product.prices || {};
  const v = Array.isArray(product.variants) ? product.variants[0] || {} : {};
  const vp = v.pricing || v.priceDetails || {};
  return firstPrice([
    product.mrp,
    product.originalPrice,
    product.regularPrice,
    product.mrpPrice,
    p.mrp,
    p.originalPrice,
    p.regularPrice,
    p.price,
    v.mrp,
    v.originalPrice,
    v.regularPrice,
    vp.mrp,
    vp.originalPrice,
    vp.regularPrice,
    product.price,
    v.price,
  ]);
}

function getDiscount(product: Product): number {
  const explicit = asNumber(product.discountPercentage ?? product.discount);
  if (explicit > 0 && explicit <= 100) return Math.round(explicit);
  const price = getSellingPrice(product);
  const mrp = getMrp(product);
  if (mrp > price && mrp > 0) return Math.round(((mrp - price) / mrp) * 100);
  return 0;
}

function collectCategoryTokens(value: any, tokens: Set<string>, depth = 0) {
  if (value == null || depth > 4) return;
  if (typeof value === "string" || typeof value === "number") {
    const token = String(value).trim().toLowerCase();
    if (token) tokens.add(token);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectCategoryTokens(entry, tokens, depth + 1));
    return;
  }
  if (typeof value === "object") {
    [
      "_id",
      "id",
      "categoryId",
      "subcategoryId",
      "name",
      "title",
      "categoryName",
      "subcategoryName",
      "slug",
      "categorySlug",
    ].forEach((field) => {
      if (value[field] != null)
        collectCategoryTokens(value[field], tokens, depth + 1);
    });
  }
}

function belongsToCategory(product: Product, category: Category): boolean {
  const categoryId = getId(category).trim().toLowerCase();
  const categoryName = getName(category).trim().toLowerCase();
  const tokens = new Set<string>();
  [
    product.category,
    product.categoryId,
    product.category_id,
    product.categoryName,
    product.category_name,
    product.categories,
  ].forEach((value) => collectCategoryTokens(value, tokens));
  return (
    (!!categoryId && tokens.has(categoryId)) ||
    (!!categoryName && tokens.has(categoryName))
  );
}

function belongsToSubCategory(
  product: Product,
  subCategory: SubCategory,
): boolean {
  const subCategoryId = getId(subCategory).trim().toLowerCase();
  const subCategoryName = getName(subCategory).trim().toLowerCase();
  const tokens = new Set<string>();
  [
    product.subcategory,
    product.subCategory,
    product.subcategoryId,
    product.subCategoryId,
    product.subcategory_id,
    product.subCategory_id,
    product.subcategoryName,
    product.subCategoryName,
    product.subcategory_name,
    product.subCategories,
    product.subcategories,
  ].forEach((value) => collectCategoryTokens(value, tokens));
  return (
    (!!subCategoryId && tokens.has(subCategoryId)) ||
    (!!subCategoryName && tokens.has(subCategoryName))
  );
}

function getBrandName(product: Product): string {
  const candidates = [
    product.brand,
    product.brandName,
    product.brand_name,
    product.manufacturer,
    product.manufacturerName,
    product.brand?.name,
    product.brand?.title,
    product.brand?.brandName,
    product.brand?.label,
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

function getBrandImage(product: Product): string {
  const brand = product.brand;
  return findImage({
    brandImage: product.brandImage,
    brandImageUrl: product.brandImageUrl,
    brand_image: product.brand_image,
    brandLogo: product.brandLogo,
    brandLogoUrl: product.brandLogoUrl,
    brand_logo: product.brand_logo,
    brand_logo_url: product.brand_logo_url,
    logo: brand && typeof brand === "object" ? brand.logo : undefined,
    logoUrl: brand && typeof brand === "object" ? brand.logoUrl : undefined,
    logoURL: brand && typeof brand === "object" ? brand.logoURL : undefined,
    image: brand && typeof brand === "object" ? brand.image : undefined,
    imageUrl: brand && typeof brand === "object" ? brand.imageUrl : undefined,
    imageURL: brand && typeof brand === "object" ? brand.imageURL : undefined,
    thumbnail: brand && typeof brand === "object" ? brand.thumbnail : undefined,
    thumbnailUrl:
      brand && typeof brand === "object" ? brand.thumbnailUrl : undefined,
    avatar: brand && typeof brand === "object" ? brand.avatar : undefined,
    brandImage:
      brand && typeof brand === "object" ? brand.brandImage : undefined,
    brandLogo: brand && typeof brand === "object" ? brand.brandLogo : undefined,
    brandLogoUrl:
      brand && typeof brand === "object" ? brand.brandLogoUrl : undefined,
  });
}

function BrandLogo({
  uri,
  name,
  accent,
}: {
  uri: string;
  name: string;
  accent: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <Text style={[styles.brandInitials, { color: accent }]}>
        {name === "All Brands" ? "ALL" : name.slice(0, 2).toUpperCase()}
      </Text>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={styles.brandLogoImage}
      resizeMode="contain"
      onError={() => setFailed(true)}
    />
  );
}

function ProductImageCarousel({
  uris,
  onPress,
}: {
  uris: string[];
  onPress: () => void;
}) {
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedUris, setFailedUris] = useState<string[]>([]);
  const validUris = uris.filter((uri) => uri && !failedUris.includes(uri));
  const displayUris = validUris.length ? validUris : [];
  return (
    <View
      style={styles.imageCarouselContainer}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {displayUris.length ? (
        <ScrollView
          horizontal
          pagingEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(event) => {
            if (width > 0)
              setActiveIndex(
                Math.round(event.nativeEvent.contentOffset.x / width),
              );
          }}
          contentContainerStyle={styles.imageCarouselContent}
        >
          {displayUris.map((uri, index) => (
            <Pressable
              key={`${uri}-${index}`}
              onPress={onPress}
              style={{ width: width || "100%", height: "100%" }}
            >
              <Image
                source={{ uri }}
                style={styles.productImage}
                resizeMode="contain"
                onError={() =>
                  setFailedUris((current) =>
                    current.includes(uri) ? current : [...current, uri],
                  )
                }
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={styles.imageFallback}>
          <View style={styles.fallbackGlow}>
            <Ionicons name="image-outline" size={38} color="#7774C9" />
          </View>
          <Text style={styles.fallbackTitle}>Image unavailable</Text>
          <Text style={styles.fallbackSubtitle}>
            Product preview coming soon
          </Text>
        </View>
      )}
      {displayUris.length > 1 ? (
        <View pointerEvents="none" style={styles.carouselCounter}>
          <Text style={styles.carouselCounterText}>
            {activeIndex + 1}/{displayUris.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function CategoryThumb({ category }: { category: Category }) {
  const [failed, setFailed] = useState(false);
  const uri = getCategoryImage(category);
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        style={styles.categoryThumbImage}
        resizeMode="contain"
        onError={() => setFailed(true)}
      />
    );
  }
  const name = getName(category).toLowerCase();
  return (
    <View style={styles.categoryFallback}>
      <Ionicons
        name={CATEGORY_ICONS[name] || "grid-outline"}
        size={25}
        color="#5546C7"
      />
      <ShineOverlay />
    </View>
  );
}

function showToast(message: string) {
  const clean = String(message || "Something went wrong")
    .replace(/\s+/g, " ")
    .trim();
  ToastAndroid.show(clean.slice(0, 220), ToastAndroid.SHORT);
}

function ShineOverlay() {
  const progress = useRef(new Animated.Value(-1)).current;
  React.useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.delay(850),
        Animated.timing(progress, {
          toValue: 1,
          duration: 1450,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: -1,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);
  return (
    <View pointerEvents="none" style={styles.shineClip}>
      <Animated.View
        style={[
          styles.shineBand,
          {
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [-1, 1],
                  outputRange: [-170, 250],
                }),
              },
              { skewX: "-22deg" },
            ],
          },
        ]}
      />
    </View>
  );
}

function SkeletonCategoryItem({ active = false }: { active?: boolean }) {
  return (
    <View style={[styles.sidebarItem, active && styles.sidebarItemActive]}>
      <View style={styles.skeletonCategoryThumb}>
        <View style={styles.skeletonCategoryIcon} />
      </View>
      <View style={styles.skeletonCategoryLabel} />
      <View style={[styles.skeletonCategoryLabelShort]} />
    </View>
  );
}

function ProductCard({
  product,
  onPress,
  onWish,
  wished,
  onAdd,
  onIncrease,
  onDecrease,
  quantity,
  wishBusy,
  accentColor,
}: {
  product: Product;
  onPress: () => void;
  onWish: () => void;
  wished: boolean;
  onAdd: () => void;
  onIncrease: () => void;
  onDecrease: () => void;
  quantity: number;
  wishBusy: boolean;
  accentColor: string;
}) {
  const price = getSellingPrice(product);
  const mrp = getMrp(product);
  const discount = getDiscount(product);
  const image = getProductImage(product);
  const images = getProductImages(product);
  const rating = asNumber(
    product.averageRating ??
      product.average_rating ??
      product.rating ??
      product.ratings?.average,
  );
  const reviews = asNumber(
    product.reviewCount ??
      product.review_count ??
      product.numReviews ??
      product.reviewsCount ??
      product.ratings?.count,
  );
  const unit =
    product.unit ||
    product.measurementUnit ||
    product.weight ||
    product.size ||
    product.packSize;
  const stock = product.stock ?? product.quantity;
  const inStock = stock === undefined || stock === null || Number(stock) > 0;

  return (
    <View style={styles.productCard}>
      <View style={styles.productImageWrap}>
        <ProductImageCarousel
          uris={images.length ? images : image ? [image] : []}
          onPress={onPress}
        />
        {discount > 0 ? (
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>{discount}% OFF</Text>
          </View>
        ) : null}

        {/* Wishlist stays visible at top-left; cart controls sit bottom-right. */}
        <Pressable
          style={styles.wishlistButton}
          onPress={onWish}
          disabled={wishBusy}
          accessibilityLabel={
            wished ? "Remove from wishlist" : "Add to wishlist"
          }
          hitSlop={8}
        >
          <Ionicons
            name={wished ? "heart" : "heart-outline"}
            size={18}
            color={wished ? "#E54870" : "#475569"}
          />
        </Pressable>
      </View>

      <View style={styles.productInfo}>
        <Pressable onPress={onPress}>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={styles.productName}
          >
            {getProductName(product)}
          </Text>
          {unit ? (
            <Text numberOfLines={1} style={styles.productMeta}>
              {String(unit)}
            </Text>
          ) : null}
          {rating > 0 ? (
            <View style={styles.ratingLine}>
              <Ionicons name="star" size={11} color="#F5A623" />
              <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
              {reviews > 0 ? (
                <Text style={styles.productMeta}>({reviews})</Text>
              ) : null}
            </View>
          ) : null}
        </Pressable>
        <View style={styles.priceRow}>
          <View style={styles.priceDetails}>
            <Text style={styles.price}>
              {price > 0
                ? `₹${price.toLocaleString("en-IN")}`
                : "Price unavailable"}
            </Text>
            {mrp > price && mrp > 0 ? (
              <Text style={styles.oldPrice}>
                ₹{mrp.toLocaleString("en-IN")}
              </Text>
            ) : null}
          </View>
          {quantity > 0 ? (
            <View
              style={[
                styles.priceQuantityStepper,
                { backgroundColor: accentColor },
              ]}
            >
              <Pressable
                style={[
                  styles.priceStepperAction,
                  { backgroundColor: `${accentColor}30` },
                ]}
                onPress={onDecrease}
                hitSlop={5}
                accessibilityLabel="Decrease quantity"
              >
                <Ionicons name="remove" size={15} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.priceQuantityText}>{quantity}</Text>
              <Pressable
                style={[
                  styles.priceStepperAction,
                  { backgroundColor: `${accentColor}30` },
                ]}
                onPress={onIncrease}
                hitSlop={5}
                accessibilityLabel="Increase quantity"
              >
                <Ionicons name="add" size={15} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={[
                styles.priceAddButton,
                { backgroundColor: accentColor, shadowColor: accentColor },
                !inStock && styles.disabledButton,
              ]}
              onPress={onAdd}
              disabled={!inStock}
              accessibilityLabel="Add to cart"
              hitSlop={6}
            >
              <Text style={styles.priceAddButtonText}>ADD</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

function SkeletonProductCard() {
  return (
    <View style={styles.productCard}>
      <View style={styles.skeletonImage}>
        <ShineOverlay />
        <View style={styles.skeletonOffer} />
        <View style={styles.skeletonHeart} />
      </View>
      <View style={styles.productInfo}>
        <View style={[styles.skeletonLine, styles.skeletonProductName]} />
        <View style={[styles.skeletonLine, styles.skeletonProductMeta]} />
        <View style={styles.skeletonRatingRow}>
          <View style={styles.skeletonRatingStar} />
          <View style={styles.skeletonRatingText} />
          <View style={styles.skeletonReviewText} />
        </View>
        <View style={styles.priceRow}>
          <View style={styles.skeletonPriceDetails}>
            <View style={[styles.skeletonLine, styles.skeletonPrice]} />
            <View style={[styles.skeletonLine, styles.skeletonOldPrice]} />
          </View>
          <View style={styles.skeletonAdd} />
        </View>
      </View>
    </View>
  );
}

function ProductGridSkeleton() {
  return (
    <View style={styles.skeletonGrid}>
      {Array.from({ length: 6 }).map((_, index) => (
        <View key={`skeleton-${index}`} style={styles.skeletonGridItem}>
          <SkeletonProductCard />
        </View>
      ))}
    </View>
  );
}

function CategoryHeadingSkeleton() {
  return (
    <View style={styles.categoryHeading}>
      <View style={styles.headingTextWrap}>
        <View style={[styles.skeletonLine, styles.skeletonEyebrow]} />
        <View style={[styles.skeletonLine, styles.skeletonHeading]} />
      </View>
      <View style={styles.skeletonCountPill} />
    </View>
  );
}

function CategoriesLoadingVideo() {
  const player = useVideoPlayer(
    require("../../../assets/images/odikart-product-carousel-loader.mp4"),
    (player) => {
      player.loop = true;
      player.muted = true;
      player.play();
    },
  );

  return (
    <View style={styles.videoLoadingScreen}>
      <VideoView
        player={player}
        style={styles.loadingVideo}
        nativeControls={false}
        contentFit="contain"
      />
    </View>
  );
}

export default function CategoriesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    categoryId?: string;
    categoryName?: string;
  }>();

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [selectedCategoryName, setSelectedCategoryName] =
    useState("All Products");
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [brandLogoLookup, setBrandLogoLookup] = useState<
    Record<string, string>
  >({});
  const [subCategoriesLoading, setSubCategoriesLoading] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [cartPreviewImages, setCartPreviewImages] = useState<string[]>([]);
  const [variantModalProduct, setVariantModalProduct] =
    useState<Product | null>(null);
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
  const reduceMotion = false;
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>(
    {},
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [wishBusyId, setWishBusyId] = useState<string | null>(null);
  const cartBusy = useRef(false);
  const requestRef = useRef(false);
  const initializedRef = useRef(false);
  const hasLoadedDataRef = useRef(false);

  // Fetch brand logos from the Brand collection using the same API logic as HomeScreen.
  React.useEffect(() => {
    let isMounted = true;
    const normalizeBrandKey = (value: unknown) =>
      String(value || "")
        .toLowerCase()
        .replace(/[’']/g, "")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const extractLogo = (brand: any): string => {
      const candidate =
        brand?.logo?.secure_url ||
        brand?.logo?.url ||
        brand?.logo ||
        brand?.logoImage?.secure_url ||
        brand?.logoImage?.url ||
        brand?.logoImage ||
        brand?.brandImage?.secure_url ||
        brand?.brandImage?.url ||
        brand?.brandImage ||
        brand?.logoUrl ||
        brand?.image?.secure_url ||
        brand?.image?.url ||
        brand?.image;
      return typeof candidate === "string" && /^https?:\/\//i.test(candidate)
        ? candidate.trim()
        : "";
    };
    const loadBrandLogos = async () => {
      // Render cached logos first; refresh the Brand API afterward.
      try {
        const cachedLogos = await AsyncStorage.getItem(BRAND_LOGO_CACHE_KEY);
        if (isMounted && cachedLogos)
          setBrandLogoLookup(JSON.parse(cachedLogos));
      } catch (cacheError) {
        console.log("BRAND LOGO CACHE READ ERROR:", cacheError);
      }
      try {
        const response = await api.get("/brand/");
        const payload = response?.data;
        const findBrandArray = (value: any, depth = 0): any[] | null => {
          if (Array.isArray(value)) return value;
          if (!value || typeof value !== "object" || depth > 4) return null;
          const preferredKeys = ["brands", "data", "results", "items"];
          for (const key of preferredKeys) {
            if (value[key] !== undefined) {
              const found = findBrandArray(value[key], depth + 1);
              if (found) return found;
            }
          }
          return null;
        };
        const list = findBrandArray(payload);
        if (!list) {
          console.warn("Brand API returned an unrecognized response shape.");
          return;
        }
        const lookup: Record<string, string> = {};
        list.forEach((brand: any) => {
          if (brand?.isActive === false || brand?.active === false) return;
          const brandName = brand?.name || brand?.brandName || brand?.title;
          const key = normalizeBrandKey(brandName);
          const logo = extractLogo(brand);
          if (key && logo) {
            lookup[key] = logo;
            const compactKey = key.replace(/\s+/g, "");
            if (compactKey) lookup[compactKey] = logo;
          }
        });
        if (isMounted) setBrandLogoLookup(lookup);
        AsyncStorage.setItem(
          BRAND_LOGO_CACHE_KEY,
          JSON.stringify(lookup),
        ).catch((e) => console.log("BRAND LOGO CACHE WRITE ERROR:", e));
      } catch (error) {
        console.warn(
          "Unable to load brand logos from API; using available fallback logos.",
          error,
        );
      }
    };
    void loadBrandLogos();
    return () => {
      isMounted = false;
    };
  }, []);

  const syncCart = useCallback(async () => {
    const response: any = await getCart();
    // Cart API may return an array, { items }, or { cart: { items } }.
    const payload = response?.data ?? response;
    const items = Array.isArray(payload)
      ? payload
      : payload?.cart?.items ||
        payload?.items ||
        payload?.cartItems ||
        payload?.data?.cart?.items ||
        payload?.data?.items ||
        [];
    const quantities: Record<string, number> = {};
    let count = 0;
    const previews: string[] = [];
    items.forEach((item: any) => {
      const id = String(
        item.productId || item.product?._id || item.product?.id || "",
      );
      const quantity = Math.max(0, Number(item.quantity) || 0);
      if (id) quantities[id] = quantity;
      count += quantity;
      const image = item.image || item.product?.image || item.product?.imageUrl;
      if (
        typeof image === "string" &&
        image.trim() &&
        !previews.includes(image)
      ) {
        previews.push(image.trim());
      }
    });
    setCartQuantities(quantities);
    setCartCount(count);
    setCartPreviewImages(previews.slice(0, 3));
  }, []);

  const syncWishlist = useCallback(async () => {
    try {
      setWishlistIds(getWishlistProductIds(await getWishlist()));
    } catch (e) {
      console.log("WISHLIST SYNC ERROR:", e);
    }
  }, []);

  // Per-product queues let different products update independently without a
  // screen-wide cart lock. UI state is updated optimistically before requests.
  const cartActionQueues = useRef<Record<string, Promise<void>>>({});

  const enqueueCartAction = useCallback(
    (productId: string, action: () => Promise<any>) => {
      const previous = cartActionQueues.current[productId] || Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(action)
        .catch((e: any) => {
          console.log(
            "CART ACTION ERROR:",
            e?.response?.data || e?.message || e,
          );
          showToast(
            e?.response?.data?.message ||
              e?.message ||
              "Couldn't update cart. Syncing your cart...",
          );
          void syncCart();
        })
        .finally(() => {
          if (cartActionQueues.current[productId] === next) {
            delete cartActionQueues.current[productId];
          }
        });
      cartActionQueues.current[productId] = next;
    },
    [syncCart],
  );

  const applyOptimisticCartDelta = useCallback(
    (productId: string, delta: number, image?: string) => {
      setCartQuantities((current) => {
        const nextQuantity = Math.max(0, (current[productId] || 0) + delta);
        const next = { ...current };
        if (nextQuantity > 0) next[productId] = nextQuantity;
        else delete next[productId];
        return next;
      });
      setCartCount((current) => Math.max(0, current + delta));
      if (delta > 0 && image) {
        setCartPreviewImages((current) =>
          current.includes(image) ? current : [image, ...current].slice(0, 3),
        );
      }
    },
    [],
  );

  const hasAuthToken = useCallback(async () => {
    try {
      const token = await getToken();

      if (typeof token === "string" && token.trim().length > 0) {
        console.log("ODIKART AUTH: Valid stored token found");
        console.log("ODIKART AUTH: Token length =", token.length);
        return true;
      }

      console.log("ODIKART AUTH: No stored token found");
      return false;
    } catch (error) {
      console.log("ODIKART AUTH: Token read failed", error);
      return false;
    }
  }, []);

  const requireLogin = useCallback(async () => {
    const authenticated = await hasAuthToken();
    if (!authenticated) {
      showToast("Please log in to continue");
      router.push("/login" as any);
      return false;
    }
    return true;
  }, [hasAuthToken, router]);

  const handleAddToCart = useCallback(
    async (product: Product, variant?: any) => {
      if (!(await requireLogin())) return;
      const id = String(product._id || product.id || "");
      if (!id) return;
      const variantSku =
        variant?.sku || variant?.SKU || variant?.variantSku || "";
      const image = getProductImage(product);
      applyOptimisticCartDelta(id, 1, image);
      enqueueCartAction(id, () =>
        addToCart({ productId: id, variantSku, quantity: 1, image }),
      );
    },
    [requireLogin, applyOptimisticCartDelta, enqueueCartAction],
  );

  const openVariantPicker = (product: Product) => {
    const variants = Array.isArray(product.variants) ? product.variants : [];
    // Always open the variant picker when at least one variant exists,
    // including products with only a single available option.
    if (variants.length >= 1) {
      setSelectedVariantIndex(0);
      setVariantModalProduct(product);
      return;
    }
    // Products without variants can still be added directly.
    void handleAddToCart(product);
  };

  const confirmSelectedVariant = () => {
    if (!variantModalProduct) return;
    const variants = Array.isArray(variantModalProduct.variants)
      ? variantModalProduct.variants
      : [];
    const variant = variants[selectedVariantIndex] || variants[0];
    setVariantModalProduct(null);
    void handleAddToCart(variantModalProduct, variant);
  };

  const variantLabel = (variant: any, index: number) => {
    const value =
      variant?.label ||
      variant?.name ||
      variant?.title ||
      variant?.size ||
      variant?.weight ||
      variant?.packSize ||
      variant?.unit ||
      variant?.quantity ||
      variant?.value;
    return value != null ? String(value) : `Option ${index + 1}`;
  };

  const changeCartQuantity = useCallback(
    async (product: Product, direction: "increase" | "decrease") => {
      if (!(await requireLogin())) return;
      const id = String(product._id || product.id || "");
      if (!id) return;
      const variantSku = product.variants?.[0]?.sku || "";
      const delta = direction === "increase" ? 1 : -1;
      applyOptimisticCartDelta(id, delta, getProductImage(product));
      enqueueCartAction(id, () =>
        direction === "increase"
          ? increaseCartItem({ productId: id, variantSku })
          : decreaseCartItem({ productId: id, variantSku }),
      );
    },
    [requireLogin, applyOptimisticCartDelta, enqueueCartAction],
  );

  const wishlistQueues = useRef<Record<string, Promise<void>>>({});
  const handleWishlist = useCallback(
    async (product: Product) => {
      if (!(await requireLogin())) return;
      const id = String(product._id || product.id || "");
      if (!id) return;

      const currentlyWished = wishlistIds.includes(id);
      const shouldAdd = !currentlyWished;
      // Update the heart immediately; network work is queued per product.
      setWishlistIds((current) =>
        shouldAdd
          ? current.includes(id)
            ? current
            : [...current, id]
          : current.filter((value) => value !== id),
      );

      const previous = wishlistQueues.current[id] || Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(() => (shouldAdd ? addToWishlist(id) : removeFromWishlist(id)))
        .catch((e: any) => {
          console.log(
            "WISHLIST ACTION ERROR:",
            e?.response?.data || e?.message || e,
          );
          showToast(
            e?.response?.status === 401
              ? "Please log in to use your wishlist."
              : e?.response?.data?.message ||
                  e?.message ||
                  "Couldn't update wishlist.",
          );
          // Reconcile after failure rather than leaving the optimistic heart incorrect.
          void syncWishlist();
        })
        .finally(() => {
          if (wishlistQueues.current[id] === next)
            delete wishlistQueues.current[id];
        });
      wishlistQueues.current[id] = next;
    },
    [wishlistIds, requireLogin, syncWishlist],
  );

  const loadData = useCallback(
    async (refresh = false) => {
      if (requestRef.current) return;
      requestRef.current = true;

      if (refresh) setRefreshing(true);

      let hasCachedData = false;

      try {
        // 1) Paint saved categories/products first. The user can browse
        // immediately while the latest API response is fetched in parallel
        // only after the local cache has been applied.
        if (!hasLoadedDataRef.current) {
          try {
            const rawCache = await AsyncStorage.getItem(CACHE_KEY);
            if (rawCache) {
              const cached = JSON.parse(rawCache) as CacheData;
              const cachedCategories = Array.isArray(cached.categories)
                ? cached.categories
                : [];
              const cachedProducts = Array.isArray(cached.products)
                ? cached.products
                : [];

              if (cachedCategories.length || cachedProducts.length) {
                setCategories(cachedCategories);
                setProducts(cachedProducts);
                hasCachedData = true;
                hasLoadedDataRef.current = true;
                setLoading(false);
              }
            }
          } catch (cacheError) {
            console.log("CATEGORY CACHE READ ERROR:", cacheError);
          }
        } else {
          hasCachedData = true;
        }

        // 2) Refresh in the background. Existing cached content stays visible
        // during this request; pull-to-refresh also keeps the current page.
        const [categoryResponse, productResponse] = await Promise.all([
          getCategories(),
          getProducts(),
        ]);

        const nextCategories = unwrapList(
          categoryResponse,
          "categories",
        ) as Category[];
        const nextProducts = unwrapList(
          productResponse,
          "products",
        ) as Product[];

        setCategories(nextCategories);
        setProducts(nextProducts);
        hasLoadedDataRef.current = true;
        setLoading(false);

        // Save the newest successful response for the next visit/offline use.
        AsyncStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            savedAt: Date.now(),
            categories: nextCategories,
            products: nextProducts,
          } satisfies CacheData),
        ).catch((e) => console.log("CATEGORY CACHE WRITE ERROR:", e));

        // Cart and wishlist are independent; never block the product grid.
        void Promise.allSettled([syncCart(), syncWishlist()]);
      } catch (e: any) {
        console.log("CATEGORY PRODUCTS SCREEN ERROR:", e);

        // Cached content is still usable offline, so only show an error when
        // there is nothing local to display.
        if (!hasCachedData && !hasLoadedDataRef.current) {
          const message =
            e?.response?.data?.message ||
            e?.message ||
            "Unable to load products.";
          showToast(message);
        }
      } finally {
        requestRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [syncCart, syncWishlist],
  );

  useFocusEffect(
    useCallback(() => {
      if (!initializedRef.current) {
        initializedRef.current = true;
        const routeId = String(params.categoryId || "");
        const routeName = String(params.categoryName || "");
        if (routeId) setSelectedCategoryId(routeId);
        if (routeName) setSelectedCategoryName(routeName);
      }
      void loadData();
    }, [loadData, params.categoryId, params.categoryName]),
  );

  React.useEffect(() => {
    if (params.categoryId) setSelectedCategoryId(String(params.categoryId));
    if (params.categoryName)
      setSelectedCategoryName(String(params.categoryName));
  }, [params.categoryId, params.categoryName]);

  const selectedCategory = useMemo(
    () =>
      categories.find(
        (category) =>
          (selectedCategoryId && getId(category) === selectedCategoryId) ||
          (selectedCategoryName &&
            getName(category).toLowerCase() ===
              selectedCategoryName.toLowerCase()),
      ),
    [categories, selectedCategoryId, selectedCategoryName],
  );

  // Dynamic theme for the floating cart. Resolve the selected category by ID
  // first, then normalized name; avoid empty-ID matches and stale array indexes.
  const categoryThemePalette = [
    "#2563EB",
    "#16A34A",
    "#DB2777",
    "#EA580C",
    "#9333EA",
    "#0891B2",
    "#0D9488",
    "#D97706",
    "#DC2626",
    "#4F46E5",
    "#65A30D",
    "#C026D3",
    "#0284C7",
    "#B45309",
    "#475569",
    "#059669",
    "#7C3AED",
    "#BE123C",
  ];
  const normalizedSelectedName = selectedCategoryName.trim().toLowerCase();
  const isAllProducts =
    !selectedCategoryId &&
    (!normalizedSelectedName || normalizedSelectedName === "all products");
  const selectedThemeIndex = categories.findIndex((category) => {
    const categoryId = getId(category);
    const categoryName = getName(category).trim().toLowerCase();
    return (
      (!!selectedCategoryId &&
        !!categoryId &&
        categoryId === selectedCategoryId) ||
      (!!normalizedSelectedName && categoryName === normalizedSelectedName)
    );
  });
  // If the category list is still loading (deep link), derive a stable palette
  // slot from its name instead of reverting to the default indigo color.
  const stableCategoryHash = normalizedSelectedName
    .split("")
    .reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  const resolvedThemeIndex =
    selectedThemeIndex >= 0
      ? selectedThemeIndex
      : stableCategoryHash % categoryThemePalette.length;
  // All Products uses the same Odikart indigo accent as the Home screen.
  // Individual categories keep their existing dynamic theme colors.
  const categoryAccent = isAllProducts
    ? "#4F46E5"
    : categoryThemePalette[resolvedThemeIndex];

  // Load subcategories for the active category. The category page API is
  // fetched independently so subcategory chips do not depend on product data.
  React.useEffect(() => {
    let active = true;
    const categoryId = selectedCategory
      ? getId(selectedCategory)
      : selectedCategoryId;

    setSelectedSubCategoryId("");
    setSelectedBrand("");
    if (!categoryId || selectedCategoryName === "All Products") {
      setSubCategories([]);
      setSubCategoriesLoading(false);
      return () => {
        active = false;
      };
    }

    const embedded =
      selectedCategory?.subCategories ??
      selectedCategory?.subcategories ??
      selectedCategory?.children ??
      [];
    if (Array.isArray(embedded) && embedded.length > 0) {
      setSubCategories(embedded);
    } else {
      setSubCategories([]);
    }

    const loadSubCategories = async () => {
      setSubCategoriesLoading(true);
      const subCategoryCacheKey = `${SUBCATEGORY_CACHE_PREFIX}${categoryId}`;
      try {
        const cachedRaw = await AsyncStorage.getItem(subCategoryCacheKey);
        if (active && cachedRaw) {
          const cachedList = JSON.parse(cachedRaw);
          if (Array.isArray(cachedList)) {
            setSubCategories(cachedList);
            setSubCategoriesLoading(false);
          }
        }
      } catch (cacheError) {
        console.log("SUBCATEGORY CACHE READ ERROR:", cacheError);
      }
      try {
        const response = await api.get(
          `/category/${encodeURIComponent(categoryId)}/subcategories`,
        );
        const payload = response?.data;
        const list =
          payload?.subCategories ??
          payload?.subcategories ??
          payload?.data?.subCategories ??
          payload?.data?.subcategories ??
          payload?.data ??
          (Array.isArray(payload) ? payload : []);
        if (active && Array.isArray(list)) {
          const unique = new Map<string, SubCategory>();
          list.forEach((item: any) => {
            const id = getId(item);
            if (id && item?.isActive !== false) unique.set(id, item);
          });
          const nextSubCategories = Array.from(unique.values());
          setSubCategories(nextSubCategories);
          AsyncStorage.setItem(
            subCategoryCacheKey,
            JSON.stringify(nextSubCategories),
          ).catch((e) => console.log("SUBCATEGORY CACHE WRITE ERROR:", e));
        }
      } catch (error: any) {
        console.log(
          "LOAD CATEGORY SUBCATEGORIES ERROR:",
          error?.response?.data || error?.message || error,
        );
      } finally {
        if (active) setSubCategoriesLoading(false);
      }
    };

    void loadSubCategories();
    return () => {
      active = false;
    };
  }, [selectedCategory, selectedCategoryId, selectedCategoryName]);

  const visibleProducts = useMemo(() => {
    let list = products;
    if (selectedCategory) {
      // Show only products assigned to the selected category.
      list = products.filter((product) =>
        belongsToCategory(product, selectedCategory),
      );
    } else if (selectedCategoryId || selectedCategoryName !== "All Products") {
      // Handle deep links while the category list is still loading.
      const wantedId = selectedCategoryId.trim().toLowerCase();
      const wantedName = selectedCategoryName.trim().toLowerCase();
      list = products.filter((product) => {
        const tokens = new Set<string>();
        [
          product.category,
          product.categoryId,
          product.category_id,
          product.categoryName,
          product.category_name,
          product.categories,
        ].forEach((value) => collectCategoryTokens(value, tokens));
        return (
          (!!wantedId && tokens.has(wantedId)) ||
          (!!wantedName && tokens.has(wantedName))
        );
      });
    }

    if (selectedSubCategoryId) {
      const activeSubCategory = subCategories.find(
        (item) => getId(item) === selectedSubCategoryId,
      );
      if (activeSubCategory) {
        list = list.filter((product) =>
          belongsToSubCategory(product, activeSubCategory),
        );
      }
    }

    const query = searchQuery.trim().toLowerCase();
    if (query) {
      list = list.filter((product) =>
        getProductName(product).toLowerCase().includes(query),
      );
    }
    return list;
  }, [
    products,
    selectedCategory,
    searchQuery,
    selectedCategoryId,
    selectedCategoryName,
    selectedSubCategoryId,
    subCategories,
  ]);

  const productsByBrand = useMemo(() => {
    if (!selectedBrand) return visibleProducts;
    return visibleProducts.filter(
      (product) => getBrandName(product) === selectedBrand,
    );
  }, [visibleProducts, selectedBrand]);

  const selectCategory = (category: Category | null) => {
    if (!category) {
      setSelectedCategoryId("");
      setSelectedCategoryName("All Products");
      setSelectedSubCategoryId("");
      setSelectedBrand("");
      return;
    }
    setSelectedCategoryId(getId(category));
    setSelectedCategoryName(getName(category));
    setSelectedSubCategoryId("");
    setSelectedBrand("");
  };

  const openProduct = (product: Product) => {
    const productId = String(product._id || product.id || "");
    if (!productId) return;
    router.push({
      pathname: "/product/[id]",
      params: { id: productId },
    });
  };

  const openCart = () => router.push("/cart" as any);

  if (loading && categories.length === 0 && products.length === 0) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <View pointerEvents="none" style={styles.pageShineLayer}>
          <ShineOverlay />
        </View>
        {/* Full-page cache-first skeleton: header, sidebar, heading, brands and products. */}
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <View
              style={[
                styles.skeletonLine,
                { width: 125, height: 17, borderRadius: 6 },
              ]}
            />
            <View
              style={[
                styles.skeletonLine,
                { width: 82, height: 9, borderRadius: 5, marginTop: 6 },
              ]}
            />
          </View>
          <View style={styles.headerActions}>
            <View
              style={[
                styles.skeletonLine,
                { width: 36, height: 36, borderRadius: 12 },
              ]}
            />
          </View>
        </View>
        <View style={[styles.searchBar, { borderColor: "#EEF0F6" }]}>
          <View
            style={[
              styles.skeletonLine,
              { width: 18, height: 18, borderRadius: 5 },
            ]}
          />
          <View style={[styles.skeletonLine, { flex: 1, height: 11 }]} />
        </View>
        <View style={styles.body}>
          <View style={styles.sidebar}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sidebarContent}
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <SkeletonCategoryItem
                  key={`full-page-category-${index}`}
                  active={index === 0}
                />
              ))}
            </ScrollView>
          </View>
          <View style={styles.productsPanel}>
            <CategoryHeadingSkeleton />
            <View style={{ marginBottom: 14 }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <View style={[styles.skeletonLine, { width: 92, height: 9 }]} />
                <View style={[styles.skeletonLine, { width: 65, height: 8 }]} />
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10 }}
              >
                {Array.from({ length: 5 }).map((_, index) => (
                  <View
                    key={`brand-skeleton-${index}`}
                    style={{ width: 60, alignItems: "center" }}
                  >
                    <View
                      style={[
                        styles.skeletonLine,
                        { width: 52, height: 52, borderRadius: 26 },
                      ]}
                    />
                    <View
                      style={[
                        styles.skeletonLine,
                        { width: 42, height: 7, marginTop: 7 },
                      ]}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.productListContent}
            >
              <ProductGridSkeleton />
            </ScrollView>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View pointerEvents="none" style={styles.pageShineLayer}>
        <ShineOverlay />
      </View>
      <View style={styles.header}>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerCategoryTitle} numberOfLines={1}>
            {selectedCategoryName || "Categories"}
          </Text>
          <Text style={styles.headerSubCategoryTitle} numberOfLines={1}>
            {selectedSubCategoryId
              ? getName(
                  subCategories.find(
                    (item) => getId(item) === selectedSubCategoryId,
                  ) || { name: "Subcategory" },
                )
              : "All subcategories"}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerIcon}
            onPress={() => router.push("/(tabs)/SearchPage" as any)}
            accessibilityLabel="Open search page"
          >
            <Ionicons name="search" size={22} color="#34405A" />
          </Pressable>
        </View>
      </View>

      {searchVisible ? (
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={19} color={COLORS.muted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search products..."
            placeholderTextColor="#9AA3B2"
            autoFocus
            style={styles.searchInput}
          />
          <Pressable
            onPress={() => {
              setSearchQuery("");
              setSearchVisible(false);
            }}
          >
            <Ionicons name="close-circle" size={20} color="#929BAD" />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.body}>
        <View style={styles.sidebar}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sidebarContent}
          >
            {selectedCategoryName !== "All Products" ? (
              <>
                <Pressable
                  style={[
                    styles.sidebarBackButton,
                    { borderColor: `${categoryAccent}35` },
                  ]}
                  onPress={() => selectCategory(null)}
                >
                  <Ionicons
                    name="grid-outline"
                    size={17}
                    color={categoryAccent}
                  />
                  <Text style={styles.sidebarBackText}>Categories</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setSelectedSubCategoryId("");
                    setSelectedBrand("");
                  }}
                  style={[
                    styles.sidebarItem,
                    !selectedSubCategoryId && [
                      styles.sidebarItemActive,
                      {
                        backgroundColor: `${categoryAccent}12`,
                        borderColor: `${categoryAccent}35`,
                      },
                    ],
                  ]}
                >
                  <View
                    style={[
                      styles.categoryThumb,
                      { backgroundColor: `${categoryAccent}12` },
                    ]}
                  >
                    <Ionicons
                      name="apps-outline"
                      size={22}
                      color={categoryAccent}
                    />
                  </View>
                  <Text
                    style={[
                      styles.sidebarLabel,
                      !selectedSubCategoryId && [
                        styles.sidebarLabelActive,
                        { color: categoryAccent },
                      ],
                    ]}
                  >
                    All
                  </Text>
                </Pressable>
                {subCategoriesLoading && subCategories.length === 0 ? (
                  <View style={styles.subCategorySidebarLoading}>
                    <Text style={styles.subCategoryLoadingText}>Loading…</Text>
                  </View>
                ) : (
                  subCategories.map((item, index) => {
                    const id = getId(item);
                    const active = selectedSubCategoryId === id;
                    return (
                      <Pressable
                        key={id || `${getName(item)}-${index}`}
                        onPress={() => {
                          setSelectedSubCategoryId(id);
                          setSelectedBrand("");
                        }}
                        style={[
                          styles.sidebarItem,
                          active && [
                            styles.sidebarItemActive,
                            {
                              backgroundColor: `${categoryAccent}12`,
                              borderColor: `${categoryAccent}35`,
                            },
                          ],
                        ]}
                      >
                        <SubCategoryThumb subCategory={item} index={index} />
                        <Text
                          style={[
                            styles.sidebarLabel,
                            active && [
                              styles.sidebarLabelActive,
                              { color: categoryAccent },
                            ],
                          ]}
                          numberOfLines={2}
                        >
                          {getName(item)}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </>
            ) : (
              <>
                {loading && categories.length === 0 ? (
                  <SkeletonCategoryItem active />
                ) : (
                  <Pressable
                    onPress={() => selectCategory(null)}
                    style={[
                      styles.sidebarItem,
                      !selectedCategoryId &&
                        selectedCategoryName === "All Products" &&
                        styles.sidebarItemActive,
                    ]}
                  >
                    <View style={[styles.categoryThumb, styles.allThumb]}>
                      <Ionicons
                        name="apps-outline"
                        size={22}
                        color={COLORS.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.sidebarLabel,
                        !selectedCategoryId &&
                          selectedCategoryName === "All Products" &&
                          styles.sidebarLabelActive,
                      ]}
                    >
                      All Products
                    </Text>
                  </Pressable>
                )}
                {loading && categories.length === 0
                  ? Array.from({ length: 5 }).map((_, index) => (
                      <SkeletonCategoryItem
                        key={`category-skeleton-${index}`}
                      />
                    ))
                  : categories.map((category, index) => {
                      const active =
                        (!!selectedCategoryId &&
                          getId(category) === selectedCategoryId) ||
                        getName(category).toLowerCase() ===
                          selectedCategoryName.toLowerCase();
                      return (
                        <Pressable
                          key={
                            getId(category) || `${getName(category)}-${index}`
                          }
                          onPress={() => selectCategory(category)}
                          style={[
                            styles.sidebarItem,
                            active && [
                              styles.sidebarItemActive,
                              {
                                backgroundColor: `${categoryAccent}12`,
                                borderColor: `${categoryAccent}35`,
                              },
                            ],
                          ]}
                        >
                          <View style={styles.categoryThumb}>
                            <CategoryThumb category={category} />
                          </View>
                          <Text
                            style={[
                              styles.sidebarLabel,
                              active && [
                                styles.sidebarLabelActive,
                                { color: categoryAccent },
                              ],
                            ]}
                          >
                            {getName(category)}
                          </Text>
                        </Pressable>
                      );
                    })}
              </>
            )}
          </ScrollView>
        </View>

        <View style={styles.productsPanel}>
          {loading && products.length === 0 ? (
            <CategoryHeadingSkeleton />
          ) : (
            <View style={styles.categoryHeading}>
              <View style={styles.headingTextWrap}>
                <Text numberOfLines={1} style={styles.eyebrow}>
                  {selectedCategoryName.toUpperCase()}
                </Text>
                <Text style={[styles.headingTitle, { color: categoryAccent }]}>
                  {selectedCategoryName === "All Products"
                    ? "All Products"
                    : selectedCategoryName}
                </Text>
              </View>
              <View style={styles.countPill}>
                <Text style={styles.countText}>
                  {productsByBrand.length} products
                </Text>
              </View>
            </View>
          )}

          {selectedCategoryName !== "All Products" ? (
            <View style={styles.brandShowcaseHeader}>
              <View style={styles.brandShowcaseTitleRow}>
                <Text style={styles.brandFilterLabel}>SHOP BY BRAND</Text>
                <Text style={styles.brandShowcaseHint}>Swipe to explore</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.brandFilterList}
              >
                {Array.from(
                  new Map(
                    visibleProducts
                      .map((product) => {
                        const name = getBrandName(product);
                        if (!name) return null;
                        const normalizedBrandKey = name
                          .toLowerCase()
                          .replace(/[’']/g, "")
                          .replace(/[^a-z0-9]+/g, " ")
                          .trim();
                        const compactBrandKey = normalizedBrandKey.replace(
                          /\s/g,
                          "",
                        );
                        const image =
                          getBrandImage(product) ||
                          brandLogoLookup[normalizedBrandKey] ||
                          brandLogoLookup[compactBrandKey];
                        return [name, { name, image }];
                      })
                      .filter(Boolean) as Array<
                      [string, { name: string; image: string }]
                    >,
                  ).values(),
                )
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((brand) => (
                    <Pressable
                      key={brand.name}
                      onPress={() => setSelectedBrand(brand.name)}
                      style={[
                        styles.brandImageCard,
                        selectedBrand === brand.name && [
                          styles.brandImageCardActive,
                          {
                            borderColor: categoryAccent,
                            backgroundColor: `${categoryAccent}08`,
                          },
                        ],
                      ]}
                    >
                      <View
                        style={[
                          styles.brandImageCircle,
                          selectedBrand === brand.name && {
                            borderColor: categoryAccent,
                          },
                        ]}
                      >
                        {brand.image ? (
                          <BrandLogo
                            uri={brand.image}
                            name={brand.name}
                            accent={categoryAccent}
                          />
                        ) : (
                          <Text
                            style={[
                              styles.brandInitials,
                              selectedBrand === brand.name && {
                                color: categoryAccent,
                              },
                            ]}
                          >
                            {brand.name.slice(0, 2).toUpperCase()}
                          </Text>
                        )}
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.brandImageCardName,
                          selectedBrand === brand.name && {
                            color: categoryAccent,
                          },
                        ]}
                      >
                        {brand.name}
                      </Text>
                    </Pressable>
                  ))}
              </ScrollView>
            </View>
          ) : null}

          {loading && products.length === 0 ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.productListContent}
            >
              <ProductGridSkeleton />
            </ScrollView>
          ) : (
            <FlatList
              key="product-grid"
              data={productsByBrand}
              numColumns={2}
              initialNumToRender={6}
              maxToRenderPerBatch={8}
              updateCellsBatchingPeriod={40}
              windowSize={5}
              removeClippedSubviews
              keyExtractor={(item, index) =>
                String(item._id || item.id || `product-${index}`)
              }
              columnWrapperStyle={styles.productRow}
              contentContainerStyle={styles.productListContent}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => loadData(true)}
                  tintColor={COLORS.blue}
                />
              }
              renderItem={({ item }) => (
                <ProductCard
                  product={item}
                  accentColor={categoryAccent}
                  onPress={() => openProduct(item)}
                  onWish={() => handleWishlist(item)}
                  wished={wishlistIds.includes(
                    String(item._id || item.id || ""),
                  )}
                  wishBusy={wishBusyId === String(item._id || item.id || "")}
                  quantity={
                    cartQuantities[String(item._id || item.id || "")] || 0
                  }
                  onAdd={() => openVariantPicker(item)}
                  onIncrease={() => changeCartQuantity(item, "increase")}
                  onDecrease={() => changeCartQuantity(item, "decrease")}
                />
              )}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Image
                    source={notFoundImage}
                    style={styles.notFoundImage}
                    resizeMode="contain"
                  />

                  <Text style={styles.emptyTitle}>Oops! Nothing here yet</Text>

                  <Text style={styles.emptySubtitle}>
                    We couldn't find any products in this category. Try another
                    category or check back soon.
                  </Text>

                  <Pressable
                    style={styles.exploreButton}
                    onPress={() => {
                      setSelectedCategoryId("");
                      setSelectedCategoryName("All Products");
                      setSearchQuery("");
                    }}
                  >
                    <Text style={styles.exploreButtonText}>
                      Explore Products
                    </Text>
                    <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>
              }
            />
          )}
        </View>
      </View>
      <Modal
        visible={!!variantModalProduct}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setVariantModalProduct(null)}
      >
        <View style={styles.variantModalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setVariantModalProduct(null)}
          />
          <View style={styles.variantModalCloseFloatWrap}>
            <Pressable
              onPress={() => setVariantModalProduct(null)}
              hitSlop={10}
              style={styles.variantModalCloseFloat}
            >
              <Ionicons name="close" size={24} color="#172033" />
            </Pressable>
          </View>
          <View style={styles.variantModalSheet}>
            <View style={styles.variantModalHandle} />
            <View style={styles.variantModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.variantModalTitle}>Choose your option</Text>
                <Text style={styles.variantModalSubtitle}>
                  Select the size or pack you want
                </Text>
              </View>
            </View>
            {variantModalProduct ? (
              <View style={styles.variantProductRow}>
                <Image
                  source={{ uri: getProductImage(variantModalProduct) }}
                  style={styles.variantProductImage}
                  resizeMode="contain"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.variantProductName} numberOfLines={2}>
                    {getProductName(variantModalProduct)}
                  </Text>
                  <Text style={styles.variantProductPrice}>
                    Starting from ₹
                    {getSellingPrice(variantModalProduct).toLocaleString(
                      "en-IN",
                    )}
                  </Text>
                </View>
              </View>
            ) : null}
            <Text style={styles.variantChooseLabel}>AVAILABLE OPTIONS</Text>
            <ScrollView
              style={styles.variantOptionsScroll}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.variantOptionsWrap}>
                {(variantModalProduct?.variants || []).map(
                  (variant: any, index: number) => {
                    const selected = selectedVariantIndex === index;
                    const variantPrice = firstPrice([
                      variant?.salePrice,
                      variant?.sellingPrice,
                      variant?.discountedPrice,
                      variant?.price,
                      variant?.pricing?.price,
                    ]);
                    const sku = String(variant?.sku || variant?.SKU || "");
                    const stock = variant?.stock ?? variant?.quantity;
                    const stockKnown = stock !== undefined && stock !== null;
                    const soldOut = stockKnown && Number(stock) <= 0;
                    return (
                      <Pressable
                        key={String(variant?.sku || variant?.id || index)}
                        onPress={() =>
                          !soldOut && setSelectedVariantIndex(index)
                        }
                        style={[
                          styles.variantOption,
                          selected && {
                            borderColor: categoryAccent,
                            backgroundColor: `${categoryAccent}10`,
                          },
                          soldOut && styles.variantOptionSoldOut,
                        ]}
                      >
                        <View
                          style={[
                            styles.variantRadio,
                            selected && { borderColor: categoryAccent },
                          ]}
                        >
                          {selected ? (
                            <View
                              style={[
                                styles.variantRadioDot,
                                { backgroundColor: categoryAccent },
                              ]}
                            />
                          ) : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.variantOptionName,
                              selected && { color: categoryAccent },
                            ]}
                          >
                            {variantLabel(variant, index)}
                          </Text>
                          <Text style={styles.variantOptionMeta}>
                            {sku ? `SKU: ${sku}` : "Standard option"}
                            {stockKnown
                              ? ` · ${soldOut ? "Out of stock" : `${stock} available`}`
                              : ""}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          {variantPrice > 0 ? (
                            <Text style={styles.variantOptionPrice}>
                              ₹{variantPrice.toLocaleString("en-IN")}
                            </Text>
                          ) : null}
                          {soldOut ? (
                            <Text style={styles.variantSoldOutText}>
                              Sold out
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  },
                )}
              </View>
            </ScrollView>
            <Pressable
              style={[
                styles.variantConfirmButton,
                { backgroundColor: categoryAccent },
              ]}
              onPress={confirmSelectedVariant}
            >
              <Ionicons name="cart-outline" size={19} color="#FFFFFF" />
              <Text style={styles.variantConfirmText}>ADD TO CART</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </Modal>

      <FloatingViewCart
        itemCount={cartCount}
        previewImages={cartPreviewImages}
        accentColor={categoryAccent}
        onPress={() => router.push("/cart")}
        reduceMotion={reduceMotion}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  videoLoadingScreen: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingVideo: {
    width: "100%",
    height: "100%",
  },
  safeArea: { flex: 1, backgroundColor: "#F7F8FC" },
  pageShineLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
    opacity: 0.16,
  },
  header: {
    zIndex: 1,
    minHeight: 48,
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 6,
    paddingHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerIcon: {
    width: 40,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
    paddingRight: 10,
  },
  headerCategoryTitle: {
    color: "#182238",
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  headerSubCategoryTitle: {
    color: "#7D8798",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 3,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
  },
  brandMark: {
    width: 25,
    height: 27,
    borderRadius: 8,
    backgroundColor: "#ECEBFF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 2,
  },
  brandText: {
    color: "#263B91",
    fontSize: 21,
    fontWeight: "900",
    letterSpacing: -1,
  },
  brandAccent: { color: "#7438CC" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 5 },
  cartBadge: {
    position: "absolute",
    top: 1,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: "#6D35D1",
    alignItems: "center",
    justifyContent: "center",
  },
  cartBadgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  searchBar: {
    height: 48,
    marginHorizontal: 14,
    marginBottom: 10,
    paddingHorizontal: 13,
    borderRadius: 15,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: COLORS.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  searchInput: { flex: 1, color: COLORS.ink, fontSize: 13, paddingVertical: 8 },
  body: {
    zIndex: 1,
    flex: 1,
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingBottom: 82,
  },
  sidebar: {
    width: 94,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderRightWidth: 1,
    borderRightColor: "#EEF0F6",
  },
  sidebarContent: { paddingTop: 9, paddingBottom: 25, alignItems: "center" },
  sidebarBackButton: {
    width: "94%",
    minHeight: 48,
    marginBottom: 8,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  sidebarBackText: { color: "#596477", fontSize: 9, fontWeight: "900" },
  subCategorySidebarLoading: { paddingVertical: 12, alignItems: "center" },
  sidebarItem: {
    width: "94%",
    minHeight: 108,
    marginBottom: 6,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "transparent",
  },
  sidebarItemActive: {
    backgroundColor: "#F0F0FF",
    borderColor: "#DCDDFB",
  },
  categoryThumb: {
    width: 66,
    height: 66,
    borderRadius: 20,
    backgroundColor: "#F3F4FB",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  categoryThumbImage: { width: "92%", height: "92%" },
  allThumb: { backgroundColor: "#EDEEFF" },
  sidebarLabel: {
    width: "100%",
    marginTop: 7,
    paddingHorizontal: 2,
    color: "#596477",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 14,
    flexShrink: 1,
  },
  sidebarLabelActive: { color: "#4639A8", fontWeight: "900" },
  productsPanel: { flex: 1, minWidth: 0, paddingLeft: 9, paddingRight: 2 },
  categoryHeading: {
    minHeight: 74,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  headingTextWrap: { flex: 1, minWidth: 0 },
  eyebrow: {
    color: "#8A91A5",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  headingTitle: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 13,
    backgroundColor: "#EEF0F8",
  },
  countText: { color: "#68748A", fontSize: 10, fontWeight: "800" },
  subCategorySection: {
    marginBottom: 10,
  },
  subCategoryList: {
    paddingVertical: 3,
    paddingRight: 8,
    gap: 7,
  },
  subCategoryChip: {
    minHeight: 58,
    minWidth: 68,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E5E7F0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  subCategoryThumbWrap: {
    width: 58,
    height: 58,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  subCategoryImage: {
    width: "100%",
    height: "100%",
    borderRadius: 12,
  },
  subCategoryChipActive: {
    backgroundColor: "#dfddf6",
    borderColor: "#4F46E5",
  },
  subCategoryChipText: {
    maxWidth: 86,
    color: "#68748A",
    fontSize: 9,
    fontWeight: "800",
    textAlign: "center",
  },
  subCategoryChipTextActive: {
    color: "#2e189a",
  },
  subCategoryGridContent: { paddingTop: 4, paddingBottom: 32 },
  subCategoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    paddingRight: 5,
  },
  subCategoryGridCard: {
    width: "48%",
    minHeight: 122,
    padding: 11,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "#E6EAF2",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: "#24345A",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 7,
    elevation: 1,
  },
  subCategoryGridTitle: {
    color: "#27344A",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
    flex: 1,
  },
  subCategoryLoading: { padding: 20, alignItems: "center" },
  subCategoryLoadingText: { color: "#7A8498", fontSize: 12, fontWeight: "700" },
  brandShowcaseHeader: { marginBottom: 10, paddingTop: 5 },
  brandShowcaseTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 7,
  },
  brandShowcaseHint: { color: "#9AA3B2", fontSize: 9, fontWeight: "700" },
  brandImageCard: {
    width: 66,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 5,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "transparent",
  },
  brandImageCardActive: { borderWidth: 1.5 },
  brandImageCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E8EBF3",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  brandLogoImage: { width: "84%", height: "84%" },
  brandInitials: { color: "#7D8798", fontSize: 14, fontWeight: "900" },
  brandImageCardName: {
    maxWidth: 64,
    color: "#667085",
    fontSize: 9,
    fontWeight: "800",
    textAlign: "center",
  },
  subCategoryBack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    paddingVertical: 7,
    paddingHorizontal: 9,
    backgroundColor: "#FFFFFF",
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#E7EAF2",
    marginBottom: 9,
  },
  subCategoryBackText: { color: "#35415C", fontSize: 10, fontWeight: "800" },
  brandFilterLabel: {
    color: "#7A8498",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  brandFilterList: { gap: 7, paddingBottom: 4 },
  brandFilterChip: {
    borderWidth: 1,
    borderColor: "#E2E7F0",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  brandFilterChipActive: { backgroundColor: "#283F98", borderColor: "#283F98" },
  brandFilterChipText: { color: "#566277", fontSize: 10, fontWeight: "800" },
  brandFilterChipTextActive: { color: "#FFFFFF" },
  variantModalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(12,18,35,0.50)",
  },
  variantModalCloseFloatWrap: {
    alignItems: "center",
    marginBottom: 12,
    zIndex: 5,
    elevation: 5,
  },
  variantModalCloseFloat: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
  variantModalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 26,
    maxHeight: "82%",
  },
  variantModalHandle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 5,
    backgroundColor: "#D9DDE7",
    marginBottom: 15,
  },
  variantModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  variantModalTitle: { fontSize: 19, fontWeight: "900", color: "#182238" },
  variantModalSubtitle: {
    color: "#7D8798",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 4,
  },
  variantProductRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: "#F7F8FC",
    marginBottom: 18,
  },
  variantProductImage: {
    width: 76,
    height: 76,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
  },
  variantProductName: { color: "#202B42", fontSize: 14, fontWeight: "800" },
  variantProductPrice: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 6,
  },
  variantChooseLabel: {
    color: "#647084",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },
  variantOptionsScroll: { maxHeight: 310 },
  variantOptionsWrap: { gap: 9, marginBottom: 12 },
  variantOption: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#E7EAF1",
    borderRadius: 15,
    paddingHorizontal: 13,
    paddingVertical: 13,
    gap: 10,
  },
  variantOptionSoldOut: { opacity: 0.5 },
  variantRadio: {
    width: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#CBD2DF",
    alignItems: "center",
    justifyContent: "center",
  },
  variantRadioDot: { width: 9, height: 9, borderRadius: 5 },
  variantOptionName: { color: "#344054", fontSize: 13, fontWeight: "800" },
  variantOptionMeta: {
    color: "#8993A5",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 4,
  },
  variantOptionPrice: { color: "#172033", fontSize: 14, fontWeight: "900" },
  variantSoldOutText: {
    color: "#D14343",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 3,
  },
  variantConfirmButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 8,
  },
  variantConfirmText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  productListContent: {
    paddingBottom: 90,
    paddingHorizontal: 6,
  },
  productRow: { gap: 8, marginBottom: 9 },
  productCard: {
    position: "relative",
    overflow: "hidden",
    flex: 1,
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E8ECF5",
    padding: 7,
    paddingBottom: 9,
    shadowColor: "#24345A",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 8,
    elevation: 2,
  },
  productPressed: { opacity: 0.92, transform: [{ scale: 0.98 }] },
  shineClip: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
    overflow: "hidden",
    borderRadius: 16,
  },
  shineBand: {
    position: "absolute",
    top: -35,
    bottom: -35,
    width: 48,
    backgroundColor: "rgba(255,255,255,0.34)",
  },
  productImageWrap: {
    width: "100%",
    aspectRatio: 1,
    minHeight: 0,
    borderRadius: 15,
    backgroundColor: "#F7F7FB",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  imageCarouselContainer: { width: "100%", height: "100%", overflow: "hidden" },
  imageCarouselContent: { alignItems: "stretch" },
  carouselCounter: {
    position: "absolute",
    bottom: 7,
    right: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(20,24,38,0.55)",
  },
  carouselCounterText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  productImage: { width: "100%", height: "100%" },
  imageFallback: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F0EEFF",
    overflow: "hidden",
  },
  fallbackGlow: {
    width: 76,
    height: 76,
    borderRadius: 25,
    backgroundColor: "#E3DFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
    borderWidth: 1,
    borderColor: "#D4CCFF",
  },
  fallbackTitle: {
    color: "#5145A5",
    fontSize: 10,
    fontWeight: "900",
    marginTop: 3,
  },
  fallbackSubtitle: {
    color: "#9292AA",
    fontSize: 8,
    marginTop: 4,
  },
  categoryFallback: {
    width: "100%",
    height: "100%",
    borderRadius: 21,
    backgroundColor: "#EDEBFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  discountBadge: {
    position: "absolute",
    left: 7,
    top: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#6338D6",
  },
  discountText: { color: "#FFFFFF", fontSize: 9, fontWeight: "900" },
  quickAction: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 33,
    height: 33,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.96)",
    alignItems: "center",
    justifyContent: "center",
    elevation: 2,
  },
  productInfo: { paddingHorizontal: 2, paddingTop: 1 },
  productName: {
    minHeight: 18,
    marginTop: 1,
    color: "#202A3D",
    fontSize: 11,
    lineHeight: 18,
    fontWeight: "800",
  },
  priceRow: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
    marginTop: 1,
  },
  priceDetails: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 5,
  },
  price: { color: "#172033", fontSize: 14, fontWeight: "900" },
  oldPrice: {
    color: "#A0A7B4",
    fontSize: 10,
    textDecorationLine: "line-through",
  },
  wishlistButton: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.97)",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  productMeta: { color: "#7D8798", fontSize: 10, marginTop: 3 },
  productDescription: {
    color: "#596477",
    fontSize: 10,
    lineHeight: 14,
    marginTop: 5,
  },
  ratingLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  ratingText: { color: "#49546A", fontSize: 10, fontWeight: "800" },
  stockText: { color: "#16865B", fontSize: 9, fontWeight: "700" },
  outOfStock: { color: "#D14343" },
  priceAddButton: {
    minWidth: 44,
    paddingHorizontal: 8,
    height: 32,
    flexShrink: 0,
    borderRadius: 10,
    backgroundColor: "#4F46E5",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#4F46E5",
    shadowOpacity: 0.22,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  priceAddButtonText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  priceQuantityStepper: {
    height: 32,
    minWidth: 83,
    flexShrink: 0,
    borderRadius: 10,
    backgroundColor: "#4F46E5",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    elevation: 3,
  },
  priceStepperAction: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  priceQuantityText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "900",
    paddingHorizontal: 4,
  },
  disabledButton: { backgroundColor: "#9CA3AF" },
  loadingBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  skeletonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 9,
  },
  skeletonGridItem: {
    width: "48.7%",
    minWidth: 0,
  },
  skeletonCategoryThumb: {
    width: 64,
    height: 64,
    borderRadius: 21,
    backgroundColor: "#E9ECF4",
    alignItems: "center",
    justifyContent: "center",
  },
  skeletonCategoryIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: "#DDE2ED",
  },
  skeletonCategoryLabel: {
    width: 52,
    height: 7,
    marginTop: 7,
    borderRadius: 5,
    backgroundColor: "#E6E9F1",
  },
  skeletonCategoryLabelShort: {
    width: 34,
    height: 6,
    marginTop: 4,
    borderRadius: 5,
    backgroundColor: "#ECEEF4",
  },
  skeletonEyebrow: {
    width: 92,
    height: 7,
    marginBottom: 7,
  },
  skeletonHeading: {
    width: 135,
    height: 19,
  },
  skeletonCountPill: {
    width: 65,
    height: 27,
    borderRadius: 13,
    backgroundColor: "#E6E9F1",
  },
  skeletonImage: {
    width: "100%",
    aspectRatio: 1,
    minHeight: 0,
    borderRadius: 15,
    backgroundColor: "#E9ECF4",
    overflow: "hidden",
    position: "relative",
  },
  skeletonHeart: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#DDE2ED",
  },
  skeletonOffer: {
    position: "absolute",
    top: 7,
    left: 7,
    width: 58,
    height: 23,
    borderRadius: 9,
    backgroundColor: "#D8D3F7",
  },
  skeletonAdd: {
    width: 34,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#D5D9E8",
  },
  skeletonLine: { height: 9, borderRadius: 6, backgroundColor: "#E6E9F1" },
  skeletonProductName: { width: "88%", height: 11, marginTop: 2 },
  skeletonProductMeta: { width: "48%", height: 8, marginTop: 5 },
  skeletonRatingRow: {
    height: 13,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  skeletonRatingStar: {
    width: 10,
    height: 10,
    borderRadius: 3,
    backgroundColor: "#E4E7EF",
  },
  skeletonRatingText: {
    width: 22,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#E6E9F1",
  },
  skeletonReviewText: {
    width: 28,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#ECEEF4",
  },
  skeletonPriceDetails: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  skeletonPrice: {
    width: "35%",
    height: 15,
    marginTop: 2,
    backgroundColor: "#DDE2ED",
  },
  skeletonOldPrice: { width: "22%", height: 8, backgroundColor: "#ECEEF4" },
  notFoundImage: {
    width: 190,
    height: 180,
    alignSelf: "center",
    marginBottom: 12,
  },

  exploreButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: "#4F46E5",
    elevation: 3,
  },

  exploreButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  emptyState: { alignItems: "center", paddingHorizontal: 15, paddingTop: 65 },
  emptyIllustration: {
    width: 110,
    height: 110,
    borderRadius: 35,
    backgroundColor: "#EEECFF",
    borderWidth: 1,
    borderColor: "#DCD6FF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#7662E8",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 5,
  },
  emptySparkleOne: { position: "absolute", top: 12, right: 13 },
  emptySparkleTwo: { position: "absolute", bottom: 16, left: 12 },
  emptyTitle: {
    color: "#242447",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 17,
  },
  emptySubtitle: {
    color: "#85869D",
    fontSize: 11,
    textAlign: "center",
    marginTop: 7,
    lineHeight: 18,
    maxWidth: 220,
  },
});
