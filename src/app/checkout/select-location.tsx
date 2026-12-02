import * as Location from "expo-location";
import { router } from "expo-router";
import {
  ArrowLeft,
  Check,
  Crosshair,
  MapPin,
  Navigation2,
  Search,
} from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Region } from "react-native-maps";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

const DEFAULT_REGION: Region = {
  latitude: 20.2961,
  longitude: 85.8245,
  latitudeDelta: 0.012,
  longitudeDelta: 0.012,
};

export default function SelectLocationScreen() {
  const mapRef = useRef<MapView>(null);
  const insets = useSafeAreaInsets();
  const [bottomPanelHeight, setBottomPanelHeight] = useState(0);
  const reverseGeocodeTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const autoSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestId = useRef(0);
  const lastReverseGeocode = useRef<string>("");

  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  const [address, setAddress] = useState(
    "Move the map to choose your delivery spot",
  );
  const [loadingAddress, setLoadingAddress] = useState(false);
  const [loadingGPS, setLoadingGPS] = useState(false);
  const [search, setSearch] = useState("");

  const reverseGeocode = async (latitude: number, longitude: number) => {
    const coordinateKey = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    if (lastReverseGeocode.current === coordinateKey) return;

    try {
      setLoadingAddress(true);
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setAddress("Selected location. Turn on GPS to identify the address.");
        return;
      }

      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== "granted")
        permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setAddress(
          "Selected location. Allow location access to find the address.",
        );
        return;
      }

      const result = await Location.reverseGeocodeAsync({
        latitude,
        longitude,
      });
      lastReverseGeocode.current = coordinateKey;
      if (result.length) {
        const item = result[0];
        const formatted = [
          item.name,
          item.street,
          item.district,
          item.city,
          item.region,
          item.postalCode,
        ]
          .filter(Boolean)
          .filter((value, index, array) => array.indexOf(value) === index)
          .join(", ");
        setAddress(formatted || "Selected location");
      } else setAddress("Selected location");
    } catch (error) {
      console.log("REVERSE GEOCODE ERROR:", error);
      setAddress("Selected location. Address lookup unavailable.");
    } finally {
      setLoadingAddress(false);
    }
  };

  const handleRegionChangeComplete = (newRegion: Region) => {
    setRegion(newRegion);
    if (reverseGeocodeTimer.current) clearTimeout(reverseGeocodeTimer.current);
    reverseGeocodeTimer.current = setTimeout(
      () => reverseGeocode(newRegion.latitude, newRegion.longitude),
      650,
    );
  };

  const useCurrentLocation = async () => {
    try {
      setLoadingGPS(true);
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setAddress("Please turn on Location/GPS on your phone.");
        return;
      }
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== "granted")
        permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setAddress(
          "Location permission is needed to use your current location.",
        );
        return;
      }
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const newRegion: Region = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        latitudeDelta: 0.012,
        longitudeDelta: 0.012,
      };
      setRegion(newRegion);
      mapRef.current?.animateToRegion(newRegion, 700);
      reverseGeocode(location.coords.latitude, location.coords.longitude);
    } catch (error) {
      console.log("CURRENT LOCATION ERROR:", error);
      setAddress("Couldn't get your current location. Try again.");
    } finally {
      setLoadingGPS(false);
    }
  };

  const searchLocation = async (query = search) => {
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 3) return;
    const requestId = ++searchRequestId.current;
    try {
      setLoadingAddress(true);
      const results = await Location.geocodeAsync(trimmedQuery);
      // Ignore stale results if the user has already typed a newer query.
      if (requestId !== searchRequestId.current) return;
      if (!results.length) {
        setAddress("Location not found. Try a nearby landmark or area.");
        return;
      }
      const result = results[0];
      const newRegion: Region = {
        latitude: result.latitude,
        longitude: result.longitude,
        latitudeDelta: 0.012,
        longitudeDelta: 0.012,
      };
      setRegion(newRegion);
      lastReverseGeocode.current = "";
      mapRef.current?.animateToRegion(newRegion, 700);
      await reverseGeocode(result.latitude, result.longitude);
    } catch (error) {
      if (requestId === searchRequestId.current) {
        console.log("LOCATION SEARCH ERROR:", error);
        setAddress("Unable to search this location. Try again.");
      }
    } finally {
      if (requestId === searchRequestId.current) setLoadingAddress(false);
    }
  };

  const confirmLocation = () => {
    router.push({
      pathname: "/checkout/add-address",
      params: {
        latitude: String(region.latitude),
        longitude: String(region.longitude),
        selectedAddress: address,
      },
    });
  };

  useEffect(() => {
    reverseGeocode(DEFAULT_REGION.latitude, DEFAULT_REGION.longitude);
    return () => {
      if (reverseGeocodeTimer.current)
        clearTimeout(reverseGeocodeTimer.current);
      if (autoSearchTimer.current) clearTimeout(autoSearchTimer.current);
    };
  }, []);

  // Automatically search once the user pauses typing (no search-button tap needed).
  useEffect(() => {
    if (autoSearchTimer.current) clearTimeout(autoSearchTimer.current);
    const trimmed = search.trim();
    if (trimmed.length < 3) {
      searchRequestId.current += 1; // cancel any pending older result
      return;
    }
    autoSearchTimer.current = setTimeout(() => {
      searchLocation(trimmed);
    }, 750);

    return () => {
      if (autoSearchTimer.current) clearTimeout(autoSearchTimer.current);
    };
  }, [search]);

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={DEFAULT_REGION}
        mapType="standard"
        onRegionChangeComplete={handleRegionChangeComplete}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        showsScale={false}
        showsBuildings
        showsTraffic={false}
        toolbarEnabled={false}
        mapPadding={{ top: 115, bottom: 245, left: 0, right: 0 }}
      />

      {/* Floating header */}
      <View style={[styles.headerWrap, { top: insets.top + 8 }]}>
        <View style={styles.headerRow}>
          <Pressable style={styles.backButton} onPress={() => router.back()}>
            <ArrowLeft size={20} color="#172033" />
          </Pressable>
          <View style={styles.searchCard}>
            <View style={styles.searchIconWrap}>
              <Search size={18} color="#64748B" />
            </View>
            <TextInput
              value={search}
              onChangeText={setSearch}
              style={styles.searchInput}
              placeholder="Search area, street, landmark..."
              placeholderTextColor="#94A3B8"
              returnKeyType="search"
              autoCorrect
              spellCheck
            />
            {search.length > 0 && (
              <Pressable
                style={styles.clearButton}
                onPress={() => setSearch("")}
              >
                <Text style={styles.clearText}>×</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>

      {/* Odikart push-pin marker: glossy red ball with metallic needle */}
      <View pointerEvents="none" style={styles.pinContainer}>
        <View style={styles.pinBall}>
          <View style={styles.pinHighlight} />
          <View style={styles.pinGloss} />
        </View>
        <View style={styles.pinMetalStem}>
          <View style={styles.pinMetalHighlight} />
          <View style={styles.pinMetalShade} />
        </View>
        <View style={styles.pinPoint} />
        <View style={styles.pinGroundShadow} />
      </View>

      {/* Current location control */}
      <Pressable
        style={({ pressed }) => [
          styles.gpsButton,
          { bottom: bottomPanelHeight + 14 },
          pressed && styles.pressed,
        ]}
        onPress={useCurrentLocation}
        disabled={loadingGPS}
      >
        {loadingGPS ? (
          <ActivityIndicator color="#2563EB" />
        ) : (
          <Crosshair size={20} color="#1D4ED8" />
        )}
        <Text style={styles.gpsLabel}>Use Current location</Text>
      </Pressable>

      {/* Modern bottom card */}
      <View
        style={styles.bottomPanel}
        onLayout={(event) =>
          setBottomPanelHeight(event.nativeEvent.layout.height)
        }
      >
        <View style={styles.panelHandle} />
        <View style={styles.panelHeaderRow}>
          <View>
            <Text style={styles.panelEyebrow}>DELIVERY ADDRESS</Text>
            <Text style={styles.panelTitle}>Where should we deliver?</Text>
          </View>
          <View style={styles.panelBadge}>
            <Navigation2 size={15} color="#2563EB" />
          </View>
        </View>

        <View style={styles.addressCard}>
          <View style={styles.addressIconBox}>
            <MapPin size={21} color="#2563EB" />
          </View>
          <View style={styles.addressInfo}>
            <Text style={styles.addressLabel}>Selected spot</Text>
            {loadingAddress ? (
              <View style={styles.loadingLine}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.loadingText}>Finding your address…</Text>
              </View>
            ) : (
              <Text style={styles.addressText} numberOfLines={3}>
                {address}
              </Text>
            )}
            <Text style={styles.coordinates} numberOfLines={1}>
              {region.latitude.toFixed(5)} · {region.longitude.toFixed(5)}
            </Text>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.confirmButton,
            (loadingAddress || pressed) && styles.confirmButtonPressed,
            loadingAddress && styles.confirmDisabled,
          ]}
          onPress={confirmLocation}
          disabled={loadingAddress}
        >
          <Text style={styles.confirmButtonText}>Confirm & continue</Text>
          <Check size={18} color="#FFFFFF" strokeWidth={2.8} />
        </Pressable>
        <Text style={styles.bottomNote}>
          You can add flat number and landmark in the next step
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  headerWrap: { position: "absolute", left: 14, right: 14, zIndex: 20 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  backButton: {
    width: 44,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E8EDF5",
    elevation: 5,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 },
  },
  searchCard: {
    flex: 1,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 17,
    paddingLeft: 10,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: "#E8EDF5",
    gap: 8,
    elevation: 6,
    shadowColor: "#0F172A",
    shadowOpacity: 0.09,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  searchIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#172033",
    paddingVertical: 0,
    minWidth: 0,
  },
  clearButton: {
    width: 26,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  clearText: { fontSize: 23, color: "#64748B" },

  headerHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "center",
    backgroundColor: "#FFFFFFE8",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    marginTop: 9,
    borderWidth: 1,
    borderColor: "#E8EDF5",
  },
  headerHintText: { fontSize: 11, fontWeight: "600", color: "#475569" },
  pinContainer: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginLeft: -23,
    marginTop: -68,
    alignItems: "center",
    width: 46,
  },
  pinBall: {
    width: 27,
    height: 27,
    borderRadius: 22,
    backgroundColor: "#DC2626",
    borderWidth: 1,
    borderColor: "#B91C1C",
    overflow: "hidden",
    elevation: 9,
    shadowColor: "#7F1D1D",
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pinHighlight: {
    position: "absolute",
    top: 5,
    left: 7,
    width: 12,
    height: 9,
    borderRadius: 8,
    backgroundColor: "#FFFFFF80",
    transform: [{ rotate: "-28deg" }],
  },
  pinGloss: {
    position: "absolute",
    top: 1,
    left: 3,
    right: 3,
    height: 18,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: "#FFFFFF18",
  },
  pinMetalStem: {
    width: 8,
    height: 18,
    backgroundColor: "#9CA3AF",
    borderRadius: 3,
    marginTop: -1,
    overflow: "hidden",
    borderWidth: 0.5,
    borderColor: "#6B7280",
  },
  pinMetalHighlight: {
    position: "absolute",
    left: 1,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#F3F4F6",
  },
  pinMetalShade: {
    position: "absolute",
    right: 1,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#4B5563",
  },
  pinPoint: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 8,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#6B7280",
    marginTop: -1,
  },
  pinGroundShadow: {
    width: 22,
    height: 6,
    borderRadius: 6,
    backgroundColor: "#11182735",
    marginTop: 2,
  },
  gpsButton: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE7FF",
    elevation: 5,
    shadowColor: "#1D4ED8",
    shadowOpacity: 0.08,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 },
  },
  gpsLabel: { fontSize: 12, fontWeight: "800", color: "#1D4ED8" },
  pressed: { opacity: 0.82, transform: [{ scale: 0.98 }] },
  bottomPanel: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 16 : 12,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: "#EDF1F7",
    elevation: 18,
    shadowColor: "#0F172A",
    shadowOpacity: 0.13,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -5 },
  },
  panelHandle: {
    width: 36,
    height: 4,
    borderRadius: 4,
    backgroundColor: "#DCE3EC",
    alignSelf: "center",
    marginBottom: 9,
  },
  panelHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 9,
  },
  panelEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: "#2563EB",
    marginBottom: 5,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#172033",
    letterSpacing: -0.4,
  },
  panelBadge: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  addressCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#F8FAFD",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E9EEF5",
    padding: 10,
    marginBottom: 10,
  },
  addressIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#EAF2FF",
    alignItems: "center",
    justifyContent: "center",
  },
  addressInfo: { flex: 1, minWidth: 0 },
  addressLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#334155",
    marginBottom: 5,
  },
  addressText: {
    fontSize: 13,
    lineHeight: 19,
    color: "#64748B",
    fontWeight: "500",
  },
  coordinates: {
    fontSize: 10,
    color: "#94A3B8",
    marginTop: 7,
    fontVariant: ["tabular-nums"],
  },
  loadingLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  loadingText: { fontSize: 12, color: "#64748B" },
  confirmButton: {
    height: 48,
    borderRadius: 14,
    backgroundColor: "#4F46E5",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    shadowColor: "#4F46E5",
    shadowOpacity: 0.2,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  confirmButtonPressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  confirmDisabled: { opacity: 0.65 },
  confirmButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  bottomNote: {
    textAlign: "center",
    fontSize: 11,
    color: "#94A3B8",
    marginTop: 7,
  },
});
