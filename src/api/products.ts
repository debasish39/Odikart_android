import api from "./api";

export type ProductDiscoveryResponse<T = any> = {
  success?: boolean;
  type?: string;
  count?: number;
  products?: T[];
  message?: string;
};

const logRequest = async <T>(
  label: string,
  request: () => Promise<T>,
): Promise<T> => {
  const startedAt = Date.now();
  try {
    const result = await request();
    console.log(`[${label} API] ${Date.now() - startedAt}ms`);
    return result;
  } catch (error: any) {
    console.log(
      `[${label} API Error] ${Date.now() - startedAt}ms`,
      error?.response?.status ?? error?.message,
    );
    throw error;
  }
};
// ============================================
// PRODUCTS CACHE
// ============================================

const PRODUCTS_CACHE_TTL = 2 * 60 * 1000; // 2 minutes

type ProductsCacheEntry = {
  data: any;
  timestamp: number;
};

const productsCache = new Map<string, ProductsCacheEntry>();

// Avoid duplicate requests for the same search
const productsRequests = new Map<string, Promise<any>>();

const getProductsCacheKey = (search: string) =>
  `products:${search.trim().toLowerCase()}`;

// Clear cache after product changes
export const clearProductsCache = (search?: string) => {
  if (search !== undefined) {
    productsCache.delete(getProductsCacheKey(search));
    return;
  }

  productsCache.clear();
};
export const getProducts = async (search = "") => {
  const normalizedSearch = search.trim();
  const cacheKey = getProductsCacheKey(normalizedSearch);

  // 1. Return valid cache immediately
  const cached = productsCache.get(cacheKey);

  if (cached && Date.now() - cached.timestamp < PRODUCTS_CACHE_TTL) {
    console.log("[Products Cache] Hit ⚡");

    return cached.data;
  }

  // 2. Reuse an already-running request
  const existingRequest = productsRequests.get(cacheKey);

  if (existingRequest) {
    console.log("[Products API] Reusing existing request");

    return existingRequest;
  }

  // 3. Fetch all product pages
  const request = logRequest("Products", async () => {
    const params = normalizedSearch
      ? { search: normalizedSearch, page: 1 }
      : { page: 1 };

    const firstResponse = await api.get("/products", { params });
    const firstData = firstResponse.data;

    const firstProducts = firstData?.products ?? [];
    const totalPages = Number(firstData?.totalPages || 1);

    // No more pages to fetch
    if (totalPages <= 1) {
      const result = {
        ...firstData,
        products: firstProducts,
      };

      productsCache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      return result;
    }

    // Fetch remaining pages in parallel
    const pageRequests = Array.from({ length: totalPages - 1 }, (_, index) =>
      api.get("/products", {
        params: {
          ...(normalizedSearch ? { search: normalizedSearch } : {}),
          page: index + 2,
        },
      }),
    );

    const pageResponses = await Promise.all(pageRequests);

    // Merge products from every page
    const allProducts = [
      ...firstProducts,
      ...pageResponses.flatMap((response) => response.data?.products ?? []),
    ];

    // Remove duplicate products
    const uniqueProducts = Array.from(
      new Map(
        allProducts.map((product: any) => [product._id, product]),
      ).values(),
    );

    const result = {
      ...firstData,
      products: uniqueProducts,
      count: uniqueProducts.length,
      total: uniqueProducts.length,
    };

    // 4. Store in cache
    productsCache.set(cacheKey, {
      data: result,
      timestamp: Date.now(),
    });

    console.log(`[Products Cache] Saved ${uniqueProducts.length} products`);

    return result;
  });

  productsRequests.set(cacheKey, request);

  try {
    return await request;
  } finally {
    productsRequests.delete(cacheKey);
  }
};
// These public discovery endpoints are defined in the existing Express product router.
const getDiscoveryProducts = (path: string, label: string) =>
  logRequest<ProductDiscoveryResponse>(label, async () => {
    const response = await api.get(path);
    return response.data;
  });

export const getTrendingProducts = () =>
  getDiscoveryProducts("/products/trending", "Trending Products");

export const getBestSellerProducts = () =>
  getDiscoveryProducts("/products/best-sellers", "Best Seller Products");

export const getPopularProducts = () =>
  getDiscoveryProducts("/products/popular", "Popular Products");

export const getTopRatedProducts = () =>
  getDiscoveryProducts("/products/top-rated", "Top Rated Products");

export const getNewArrivalProducts = () =>
  getDiscoveryProducts("/products/new-arrivals", "New Arrival Products");

export const getFeaturedProducts = () =>
  getDiscoveryProducts("/products/featured", "Featured Products");

export const getRecommendedProducts = () =>
  getDiscoveryProducts("/products/recommended", "Recommended Products");

export const getFlashSaleProducts = () =>
  getDiscoveryProducts("/products/flash-sales", "Flash Sale Products");

export const getDealProducts = () =>
  getDiscoveryProducts("/products/deals", "Deal Products");

export const getLowStockProducts = () =>
  getDiscoveryProducts("/products/low-stock", "Low Stock Products");

/**
 * Recently Viewed Products
 *
 * Note: These endpoints rely on the backend's visitor-cookie
 * mechanism. React Native may need cookie persistence or a
 * visitor-ID based approach for reliable tracking.
 */

export const getRecentlyViewedProducts = async () =>
  logRequest<ProductDiscoveryResponse>("Recently Viewed Products", async () => {
    const response = await api.get("/products/recently-viewed");
    return response.data;
  });

export const addRecentlyViewedProduct = async (productId: string) =>
  logRequest("Add Recently Viewed Product", async () => {
    const response = await api.post(`/products/recently-viewed/${productId}`);
    return response.data;
  });

export const removeRecentlyViewedProduct = async (productId: string) =>
  logRequest("Remove Recently Viewed Product", async () => {
    const response = await api.delete(`/products/recently-viewed/${productId}`);
    return response.data;
  });

export const clearRecentlyViewedProducts = async () =>
  logRequest("Clear Recently Viewed Products", async () => {
    const response = await api.delete("/products/recently-viewed");
    return response.data;
  });

/**
 * Product event tracking
 * Supported events: view, wishlist, cart, sale, order
 */
export type ProductEvent = "view" | "wishlist" | "cart" | "sale" | "order";

export const trackProductEvent = async (
  productId: string,
  event: ProductEvent,
) =>
  logRequest("Product Event", async () => {
    const response = await api.post(`/products/${productId}/track-event`, {
      event,
    });
    return response.data;
  });
