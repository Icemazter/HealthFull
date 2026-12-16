import { ManualEntryModal } from '@/components/scan/ManualEntryModal';
import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import { useAppTheme } from '@/hooks/use-theme';
import { barcodePhotoAttempts, drawAttempt, loadImageFile } from '@/utils/image-resize';
import { feedback } from '@/utils/feedback';
import { convertAmount, VolumeUnit } from '@/utils/units';
import { defaultMealForNow } from '@/utils/meals';
import { findFoodByBarcode, rememberFood } from '@/utils/food-library';
import { makeIngredient } from '@/utils/recipes';
import { TEMP_SCANNED_INGREDIENT } from '@/utils/storage';
import { storage, STORAGE_KEYS } from '@/utils/storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Text, TextInput, TouchableWithoutFeedback, View } from 'react-native';
import { scanStyles as styles } from '@/components/scan/scan.styles';

interface NutrientData {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

interface FoodData {
  name: string;
  nutrients: NutrientData;
  imageUrl?: string;
  servingSize?: number; // in grams or ml depending on unit
  unit?: 'g' | 'ml'; // Whether nutrition is per 100g or 100ml
  barcode?: string;
}



const toNumber = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

export default function ScanScreen() {
  const { isDark } = useAppTheme();
  const params = useLocalSearchParams<{ mode?: string; recipeId?: string }>();
  const isRecipeMode = params?.mode === 'recipe';
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lastScanTime, setLastScanTime] = useState(0);
  const [cameraKey, setCameraKey] = useState(0);
  const [foodData, setFoodData] = useState<FoodData | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [customAmount, setCustomAmount] = useState('100');
  const [servingSize, setServingSize] = useState('100');
  const [showEnlargedImage, setShowEnlargedImage] = useState(false);
  const [panY] = useState(new Animated.Value(0));
  const [mealScales] = useState({
    Breakfast: new Animated.Value(1),
    Lunch: new Animated.Value(1),
    Dinner: new Animated.Value(1),
    Snack: new Animated.Value(1),
  });
  const [celebrationScale] = useState(new Animated.Value(1));
  const [imageScale] = useState(new Animated.Value(1));
  const [shimmerAnim] = useState(new Animated.Value(0));
  const [imageLoaded, setImageLoaded] = useState(false);
  const [unitType, setUnitType] = useState<VolumeUnit>('g'); // allow kitchen-friendly units
  const [mealType, setMealType] = useState<'Breakfast' | 'Lunch' | 'Dinner' | 'Snack'>(defaultMealForNow);
  const [torchOn, setTorchOn] = useState(false);
  // Synchronous lock: camera callbacks fire many times per second and React state
  // updates are async, so a state flag alone lets duplicate scans through.
  const scanLockRef = useRef(false);
  // Barcode that just came back "not found", so the camera doesn't loop on it
  const lastMissRef = useRef<{ code: string; at: number } | null>(null);
  const lastBarcodeRef = useRef<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const webScannerRef = useRef<any>(null);
  const webScannerRunningRef = useRef(false);
  const webScannerControlsRef = useRef<any>(null);
  const [webScannerActive, setWebScannerActive] = useState(false);
  // Live camera couldn't start (permission denied / no camera): photo scan becomes the main action
  const [webCamFailed, setWebCamFailed] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [isWeb] = useState(Platform.OS === 'web');
  const [showManualEntry, setShowManualEntry] = useState(false);

  const panResponder = React.useRef(
    PanResponder.create({
      // Only take over for a clear downward drag, so taps, inputs and
      // scrolling inside the sheet keep working
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 2,
      onPanResponderMove: Animated.event([null, { dy: panY }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dy > 100) {
          // Dragged down far enough, dismiss modal
          handleCancel();
          panY.setValue(0);
        } else {
          // Snap back
          Animated.spring(panY, {
            toValue: 0,
            useNativeDriver: false,
          }).start();
        }
      },
    })
  ).current;

  useEffect(() => {
    // Initialize web camera if on web platform
    if (isWeb) {
      initWebCamera();
    }

    // Start shimmer animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    ).start();

    return () => {
      if (isWeb) {
        stopWebScanner();
      }
    };
  }, [isWeb]);

  useEffect(() => {
    if (isWeb && permission?.granted) {
      initWebCamera();
    }
  }, [isWeb, permission?.granted]);

  // Reset scanned state when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      scanLockRef.current = false;
      setScanned(false);
      setLoading(false);
      setCameraKey((prev) => prev + 1);
      
      // Request camera permission only if not yet decided (not granted and not denied)
      // The permission hook caches the result, so we only ask once
      if (!isWeb && permission && permission.status !== 'granted' && permission.status !== 'denied') {
        requestPermission();
      }
      
      // Restart web scanning if needed
      if (isWeb && !webScannerRunningRef.current) {
        startBarcodeScanning();
      }
      
      return () => {
        // Cleanup when losing focus
        if (isWeb) {
          stopWebScanner();
        }
      };
    }, [isWeb, permission, requestPermission])
  );

  // Utility to ensure nutrition data has valid defaults
  const ensureNutritionDefaults = (nutrients: Partial<NutrientData>): NutrientData => {
    return {
      calories: nutrients.calories ?? 0,
      protein: nutrients.protein ?? 0,
      carbs: nutrients.carbs ?? 0,
      fat: nutrients.fat ?? 0,
      fiber: nutrients.fiber ?? 0,
    };
  };

  // Format amount for display (remove decimals if whole number)
  const formatAmount = (value: string | number | undefined) => {
    if (value === undefined || value === null) return '';
    const num = typeof value === 'number' ? value : parseFloat(String(value));
    if (isNaN(num)) return String(value);
    return Number.isInteger(num) ? String(Math.round(num)) : String(num);
  };

  const convertServingSize = (value: string, from: VolumeUnit, to: VolumeUnit): string =>
    convertAmount(value, from, to, foodData?.name || '');

  const animateMealChip = (meal: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack') => {
    if (!isWeb) {
      Haptics.selectionAsync();
    }
    
    // Spring scale animation
    Animated.sequence([
      Animated.spring(mealScales[meal], {
        toValue: 0.92,
        useNativeDriver: true,
        speed: 20,
      }),
      Animated.spring(mealScales[meal], {
        toValue: 1,
        useNativeDriver: true,
        speed: 15,
      }),
    ]).start();
    
    setMealType(meal);
  };

  const celebrateSuccess = () => {
    if (!isWeb) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    // Enhanced celebration pulse animation
    Animated.sequence([
      Animated.spring(celebrationScale, {
        toValue: 1.12,
        useNativeDriver: true,
        speed: 18,
        bounciness: 8,
      }),
      Animated.spring(celebrationScale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 14,
        bounciness: 6,
      }),
    ]).start();
  };

  const animateImageTap = () => {
    if (!isWeb) {
      Haptics.selectionAsync();
    }

    // Image scale animation on tap
    Animated.sequence([
      Animated.spring(imageScale, {
        toValue: 0.95,
        useNativeDriver: true,
        speed: 25,
      }),
      Animated.spring(imageScale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 20,
      }),
    ]).start();

    setShowEnlargedImage(true);
  };

  const initWebCamera = async () => {
    if (!isWeb) return;
    
    try {
      // Check if permission is already granted
      const permissionStatus = navigator.permissions?.query
        ? await navigator.permissions.query({ name: 'camera' as PermissionName })
        : null;
      
      if (permissionStatus?.state === 'denied') {
        setWebCamFailed(true);
        await feedback.alert('Camera Access Denied', 'Please enable camera access in your browser settings to scan barcodes.');
        return;
      }
      // Start scanning for barcodes (web)
      startBarcodeScanning();
    } catch (error) {
      setWebCamFailed(true);
      await feedback.alert('Camera Error', 'Could not access camera. Please check permissions in your browser settings.');
    }
  };

  const startBarcodeScanning = () => {
    if (!isWeb || webScannerRunningRef.current) return;

    const startWebScanner = async () => {
      try {
        const module = await import('@zxing/library');
        const { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } = module as typeof import('@zxing/library');

        if (!videoRef.current) {
          return;
        }

        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
        ]);

        const codeReader = new BrowserMultiFormatReader(hints, 500);
        webScannerRef.current = codeReader;
        webScannerRunningRef.current = true;

        const constraints = {
          video: {
            facingMode: 'environment',
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        };

        const controls = await codeReader.decodeFromConstraints(
          constraints,
          videoRef.current,
          (result, err) => {
            if (result) {
              const decodedText = result.getText();
              if (scanLockRef.current) return;
              handleBarCodeScanned({ type: 'ean13', data: decodedText });
              return;
            }
          }
        );

        webScannerControlsRef.current = controls;
        setWebScannerActive(true);
        setWebCamFailed(false);
      } catch (err) {
        webScannerRunningRef.current = false;
        setWebScannerActive(false);
        setWebCamFailed(true);
      }
    };

    startWebScanner();
  };

  const stopWebScanner = async () => {
    if (!isWeb || !webScannerRef.current) return;

    try {
      if (webScannerControlsRef.current?.stop) {
        await webScannerControlsRef.current.stop();
      }
      if (webScannerRef.current?.reset) {
        webScannerRef.current.reset();
      }
    } catch (err) {
    } finally {
      webScannerRef.current = null;
      webScannerControlsRef.current = null;
      webScannerRunningRef.current = false;
      setWebScannerActive(false);
    }
  };

  // Web: scan a barcode from a photo. The system camera opened by a file input
  // needs no permission prompt, which iOS home-screen apps forget every launch.
  const decodeBarcodeFromPhoto = async (file: Blob): Promise<string | null> => {
    const { MultiFormatReader, BarcodeFormat, DecodeHintType, BinaryBitmap, HybridBinarizer, HTMLCanvasElementLuminanceSource } =
      (await import('@zxing/library')) as typeof import('@zxing/library');
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new MultiFormatReader();
    reader.setHints(hints);
    const { img, release } = await loadImageFile(file);
    try {
      for (const attempt of barcodePhotoAttempts()) {
        const canvas = drawAttempt(img, attempt);
        try {
          const bitmap = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)));
          return reader.decode(bitmap).getText();
        } catch {
          // not found at this size/rotation; try the next attempt
        }
      }
      return null;
    } finally {
      release();
    }
  };

  async function handlePhotoPicked(e: { target: HTMLInputElement }) {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setPhotoMsg(null);
    setPhotoBusy(true);
    try {
      const code = await decodeBarcodeFromPhoto(file);
      if (code) {
        // Same path as a live scan, but a re-pick of the same missed code is allowed
        lastMissRef.current = null;
        await handleBarCodeScanned({ type: 'ean13', data: code });
      } else {
        setPhotoMsg("Couldn't read a barcode in that photo. Get closer and keep it sharp, or type it in.");
      }
    } catch {
      setPhotoMsg("Couldn't read a barcode in that photo. Get closer and keep it sharp, or type it in.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const hc = homeColors(isDark);
  const photoPrimary = webCamFailed || !permission?.granted;
  // Web only: hidden camera-capture input + the "Scan from photo" button and any message
  const photoScan = !isWeb ? null : (
    <View style={{ width: '100%', paddingHorizontal: permission?.granted ? space.xl : 0, marginTop: space.md, gap: space.sm }}>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        data-testid="scan-photo-input"
        style={{ display: 'none' }}
        onChange={handlePhotoPicked as any}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => photoInputRef.current?.click()}
        disabled={photoBusy}
        style={{
          minHeight: TOUCH,
          borderRadius: radius.md,
          paddingHorizontal: space.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: photoPrimary ? hc.accent : hc.tonal,
          opacity: photoBusy ? 0.6 : 1,
        }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: photoPrimary ? hc.onAccent : hc.tonalText }}>
          {photoBusy ? 'Reading photo…' : '📷 Scan from photo'}
        </Text>
      </Pressable>
      {photoMsg && (
        <Text style={{ fontSize: 14, textAlign: 'center', color: hc.warnText, backgroundColor: hc.warnBg, borderColor: hc.warnBorder, borderWidth: 1, borderRadius: radius.sm, padding: space.md }}>
          {photoMsg}
        </Text>
      )}
    </View>
  );

  const handleBarCodeScanned = async (result: { type: string; data: string }) => {
    // Prevent multiple simultaneous scans (ref is updated synchronously)
    if (scanLockRef.current) {
      return;
    }
    const miss = lastMissRef.current;
    if (miss && miss.code === result.data && Date.now() - miss.at < 8000) {
      return;
    }
    scanLockRef.current = true;
    setScanned(true);
    setLoading(true);

    if (isWeb) {
      stopWebScanner();
    }

    try {
      // Haptics only work on native
      if (!isWeb) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      
      const data = result.data;
      lastBarcodeRef.current = data;

      // Known product (scanned or typed in before): instant, works offline
      const known = await findFoodByBarcode(data);
      if (known) {
        const food: FoodData = {
          name: known.name,
          nutrients: { ...known.per100 },
          imageUrl: known.imageUrl,
          servingSize: known.servingSize ?? 100,
          unit: known.unit,
          barcode: data,
        };
        setFoodData(food);
        setServingSize(formatAmount(food.servingSize || 100));
        setCustomAmount(formatAmount(food.servingSize || 100));
        setUnitType(known.unit);
        setShowOptions(true);
        rememberFood({ ...known });
        return;
      }

      // Fetch from OpenFoodFacts API with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
      
      let response;
      try {
        const fields = 'product_name,product_name_en,brands,nutriments,image_front_url,image_url,serving_quantity,categories_tags';
        response = await fetch(
          `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(data)}.json?fields=${fields}`,
          { signal: controller.signal },
        );
      } catch (fetchError) {
        clearTimeout(timeoutId);
        if (fetchError instanceof Error && fetchError.name === 'AbortError') {
          if (!isWeb) {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          }
          await feedback.alert('Timeout', 'Could not fetch data. Check your connection and try again.');
        } else {
          throw fetchError;
        }
        scanLockRef.current = false;
        setScanned(false);
        setLoading(false);
        if (isWeb) {
          startBarcodeScanning();
        }
        return;
      } finally {
        clearTimeout(timeoutId);
      }
      
      if (!response.ok) {
        if (!isWeb) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        }
        await feedback.alert('Error', `Server error (${response.status}). Please try again.`);
        scanLockRef.current = false;
        setScanned(false);
        setLoading(false);
        if (isWeb) {
          startBarcodeScanning();
        }
        return;
      }

      const json = await response.json();

      if (json.status === 1 && json.product) {
        const product = json.product;
        const nutrients = product.nutriments || {};
        
        // Detect if product is liquid (milk, juice, etc.)
        const categories = (product.categories_tags || []).join('|').toLowerCase();
        const isLiquid = categories.includes('milk') || 
                        categories.includes('juice') || 
                        categories.includes('beverage') ||
                        categories.includes('drink') ||
                        categories.includes('yogurt') ||
                        categories.includes('liquid') ||
                        product.product_name?.toLowerCase().includes('milk') ||
                        product.product_name?.toLowerCase().includes('juice') ||
                        product.product_name?.toLowerCase().includes('drink');
        
        const productUnit = isLiquid ? 'ml' : 'g';

        // Only trust per-100g/ml values; the un-suffixed fields can be per serving.
        // Many EU products only list energy in kJ, so fall back to converting it.
        const kcal100 =
          toNumber(nutrients['energy-kcal_100g']) ||
          Math.round(toNumber(nutrients['energy-kj_100g'] ?? nutrients['energy_100g']) / 4.184);

        const servingQty = toNumber(product.serving_quantity);
        const name = [product.product_name || product.product_name_en, product.brands?.split(',')[0]]
          .filter(Boolean)
          .join(' · ');

        const food: FoodData = {
          name: name || 'Unknown Product',
          nutrients: {
            calories: kcal100,
            protein: toNumber(nutrients['proteins_100g']),
            carbs: toNumber(nutrients['carbohydrates_100g']),
            fat: toNumber(nutrients['fat_100g']),
            fiber: toNumber(nutrients['fiber_100g'] ?? nutrients['fibers_100g']),
          },
          imageUrl: product.image_front_url || product.image_url,
          servingSize: servingQty > 0 ? servingQty : 100,
          unit: productUnit, // Track if nutrition is per 100g or 100ml
          barcode: data,
        };
        rememberFood({
          name: food.name,
          per100: food.nutrients,
          unit: productUnit,
          servingSize: servingQty > 0 ? servingQty : undefined,
          barcode: data,
          imageUrl: food.imageUrl,
        });

        setFoodData(food);
        setServingSize(formatAmount(food.servingSize || 100));
        // Default the logged amount to one serving instead of a fixed 100
        setCustomAmount(formatAmount(food.servingSize || 100));
        setUnitType(productUnit); // Set initial unit based on product type
        setShowOptions(true);
      } else {
        // Error feedback
        if (!isWeb) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        }
        lastMissRef.current = { code: data, at: Date.now() };
        setLoading(false);
        // Offer manual entry instead of a dead end. Scanning stays paused
        // (lock held) until the user decides.
        feedback.confirm(
          'Product Not Found',
          'This barcode isn\'t in the OpenFoodFacts database. Enter the nutrition label manually?',
          () => setShowManualEntry(true),
          () => resumeScanning(),
        );
      }
    } catch (error) {
      // Error feedback
      if (!isWeb) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      await feedback.alert('Error', 'Failed to fetch product data. Please try again.');
      scanLockRef.current = false;
      setScanned(false);
      setLoading(false);
      // Restart scanning on web
      if (isWeb) {
        startBarcodeScanning();
      }
    } finally {
      setLoading(false);
    }
  };

  const saveFood = async (totalGrams: number = 0) => {
    if (!foodData) return;

    try {
      const totalWeight = totalGrams > 0 ? totalGrams : parseFloat(customAmount) || 100;
      const multiplier = totalWeight / 100; // Convert grams to 100g units

      if (isRecipeMode) {
        // In recipe mode, pass ingredient back to recipe builder
        const ingredient = makeIngredient(foodData.name, ensureNutritionDefaults(foodData.nutrients), totalWeight);
        
        // Store temp ingredient data BEFORE navigating back, so the recipe
        // builder's focus handler finds it when it re-renders
        await storage.set(TEMP_SCANNED_INGREDIENT, ingredient);
        router.back();
        if (!isWeb) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
      } else {
        // Normal nutrition mode - add to daily food log
        const nutrients = ensureNutritionDefaults(foodData.nutrients);
        const entries = (await storage.get<any[]>(STORAGE_KEYS.FOOD_ENTRIES, [])) ?? [];
        
        entries.push({
          id: Date.now().toString(),
          name: foodData.name,
          calories: nutrients.calories * multiplier,
          protein: nutrients.protein * multiplier,
          carbs: nutrients.carbs * multiplier,
          fat: nutrients.fat * multiplier,
          fiber: nutrients.fiber * multiplier,
          timestamp: Date.now(),
          mealType: mealType,
        });
        await storage.set(STORAGE_KEYS.FOOD_ENTRIES, entries);
        
        // Success haptic and feedback
        if (!isWeb) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        
        // Reset state
        scanLockRef.current = false;
        setScanned(false);
        setLoading(false);
        setShowOptions(false);
        setFoodData(null);
        handleCancel();
      }
    } catch (error) {
      // Error haptic
      if (!isWeb) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      await feedback.alert('Error', 'Failed to process scanned item.');
      // Reset state on error too
      scanLockRef.current = false;
      setScanned(false);
      setLoading(false);
    }
  };

  const handleCustomAmount = () => {
    const amount = parseFloat(customAmount);
    if (isNaN(amount) || amount <= 0) {
      if (!isWeb) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      feedback.alert('Invalid Amount', `Please enter a valid weight in ${unitType}.`);
      return;
    }
    if (!isWeb) {
      Haptics.selectionAsync();
    }
    
    // Nutrition is per 100g or per 100ml; convert the entered amount into that
    // same basis (density-aware for g <-> volume) before scaling.
    const baseUnit: VolumeUnit = foodData?.unit === 'ml' ? 'ml' : 'g';
    const amountInBase = parseFloat(convertServingSize(String(amount), unitType, baseUnit));

    saveFood(Number.isFinite(amountInBase) && amountInBase > 0 ? amountInBase : amount);
  };

  const resumeScanning = () => {
    scanLockRef.current = false;
    setScanned(false);
    if (isWeb) startBarcodeScanning();
  };

  const handleCancel = () => {
    scanLockRef.current = false;
    setScanned(false);
    setLoading(false);
    setShowOptions(false);
    setFoodData(null);
    setCustomAmount('100');
    setServingSize('100');
    setShowEnlargedImage(false);
    setImageLoaded(false);
    // Restart scanning - increment camera key to force re-render
    setCameraKey((prev) => prev + 1);
    // Restart scanning on web
    if (isWeb) {
      startBarcodeScanning();
    }
  };

  // Shown instead of the camera until permission is granted. Rendered inside the
  // main view (not an early return) so the result modals still mount for photo scans.
  const permissionGate = !permission ? (
    <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
      <Text style={styles.message}>Loading...</Text>
    </View>
  ) : !permission.granted ? (
    <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
      <Text style={[styles.message, { marginBottom: 20, textAlign: 'center', fontSize: 16, fontWeight: '600' }]}>
        📷 Camera Permission Required
      </Text>
      <Text style={[styles.message, { marginBottom: 30, textAlign: 'center', fontSize: 14, opacity: 0.7 }]}>
        HealthFull needs camera access to scan product barcodes and look up nutrition information.
      </Text>
      {photoPrimary && photoScan}
      <Pressable
        style={[styles.button, { backgroundColor: photoPrimary ? hc.tonal : '#FF3B30', paddingVertical: 14, width: '100%', alignItems: 'center', borderRadius: radius.md, marginTop: photoPrimary ? space.md : 0 }]}
        onPress={requestPermission}>
        <Text style={[styles.buttonText, { fontSize: 16, fontWeight: 'bold', color: photoPrimary ? hc.tonalText : '#fff' }]}>✓ Grant Camera Access</Text>
      </Pressable>
      {!photoPrimary && photoScan}
      <Pressable style={{ minHeight: TOUCH, justifyContent: 'center', marginTop: space.md }} onPress={() => setShowManualEntry(true)}>
        <Text style={[styles.message, { fontSize: 15, fontWeight: '600' }]}>✏️ Type it in</Text>
      </Pressable>
      <Text style={[styles.message, { marginTop: 8, textAlign: 'center', fontSize: 12, opacity: 0.6 }]}>
        You can change this later in Settings
      </Text>
    </View>
  ) : null;

  // What will actually be logged for the entered amount (not per 100)
  const loggedPreview = (() => {
    if (!foodData) return '';
    const amount = parseFloat(customAmount);
    if (!Number.isFinite(amount) || amount <= 0) return '';
    const base = parseFloat(convertServingSize(String(amount), unitType, foodData.unit === 'ml' ? 'ml' : 'g'));
    if (!Number.isFinite(base)) return '';
    const m = base / 100;
    return `${Math.round(foodData.nutrients.calories * m)} kcal, ${Math.round(foodData.nutrients.protein * m)}g P`;
  })();

  return (
    <View style={styles.container}>
      {permissionGate ? (
        permissionGate
      ) : isWeb ? (
        <View style={styles.webCameraContainer}>
          <video
            ref={videoRef}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
            playsInline
            autoPlay
            muted
          />
          <View style={styles.webOverlay}>
            <View style={styles.scanFrame}>
              {loading && <ActivityIndicator size="large" color="#fff" style={styles.scanAreaLoader} />}
            </View>
            <Text style={[styles.instruction, { fontSize: 22, marginBottom: 12 }]}>
              {loading ? 'Looking it up...' : scanned ? 'Got it! Let\'s customize' : 'Point at barcode'}
            </Text>
            {loading && <Text style={[styles.loadingText, { fontSize: 14 }]}>Finding nutrition info...</Text>}
            {!webScannerActive && !loading && (
              <Pressable
                style={[styles.footerButton, styles.footerPrimaryButton, { marginTop: 8, marginBottom: 4 }]}
                onPress={() => startBarcodeScanning()}>
                <Text style={styles.footerButtonText}>▶ Start Camera</Text>
              </Pressable>
            )}
            {!loading && photoScan}
            
            
          </View>
        </View>
      ) : (
        <>
          <CameraView
            key={cameraKey}
            style={styles.camera}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={{
              barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
            }}
            onBarcodeScanned={!scanned ? handleBarCodeScanned : undefined}
          />
          <View style={styles.overlayContainer}>
            {/* Top dark overlay */}
            <View style={styles.topDarkArea} />
            
            {/* Middle section with side darks */}
            <View style={styles.middleSection}>
              <View style={styles.sideDarkArea} />
              <View style={styles.scanFrame}>
                {loading && <ActivityIndicator size="large" color="#fff" style={styles.scanAreaLoader} />}
              </View>
              <View style={styles.sideDarkArea} />
            </View>
            
            {/* Bottom dark overlay */}
            <View style={styles.bottomDarkArea} />
          </View>
          <View style={styles.scanOverlay}>
            <Text style={[styles.instruction, { marginBottom: 20, textAlign: 'center', paddingHorizontal: 20, fontSize: 22 }]}>
              {loading ? 'Looking it up...' : scanned ? 'Got it! Let\'s customize' : 'Point at barcode'}
            </Text>
            
            {loading && <Text style={[styles.loadingText, { fontSize: 14 }]}>Finding nutrition info...</Text>}
            
            <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 20, marginBottom: 10 }}>
              
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                style={[styles.footerButton, styles.footerPrimaryButton, { flex: 1, opacity: torchOn ? 1 : 0.85 }]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setTorchOn((on) => !on);
                }}>
                <Text style={styles.footerButtonText}>{torchOn ? '🔦 Light On' : '🔦 Light'}</Text>
              </Pressable>
              <Pressable
                style={[styles.footerButton, styles.footerPrimaryButton, { flex: 1 }]}
                onPress={() => setShowManualEntry(true)}>
                <Text style={styles.footerButtonText}>✏️ Manual</Text>
              </Pressable>
            </View>
          </View>
        </>
      )}

      <Modal
        visible={showOptions}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          Keyboard.dismiss();
          handleCancel();
        }}>
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.modalOverlay}>
              <TouchableWithoutFeedback>
                <Animated.View 
                  style={[
                    styles.modalScrollView,
                    {
                      transform: [{ translateY: panY }],
                    }
                  ]}
                  {...panResponder.panHandlers}>
                  <ScrollView 
                    contentContainerStyle={styles.modalContentContainer}
                    keyboardShouldPersistTaps="handled">
                  <View style={styles.modalContent}>
                <View style={styles.dragHandle} />
            <View style={styles.modalHeader}>
              <Pressable 
                style={styles.closeButton}
                onPress={handleCancel}>
                <Text style={styles.closeButtonText}>✕</Text>
              </Pressable>
              <View style={styles.headerContent}>
                <Text style={styles.modalTitle}>🎉 Product Found</Text>
                <Text style={styles.productName}>{foodData?.name}</Text>
                {foodData && foodData.nutrients.protein > 15 && (
                  <View style={styles.achievementBadge}>
                    <Text style={styles.achievementBadgeText}>💪 High Protein</Text>
                  </View>
                )}
              </View>
            </View>
            
            {foodData?.imageUrl && (
              <Animated.View style={[{ transform: [{ scale: imageScale }] }]}>
                <Pressable 
                  style={styles.imageContainer}
                  onPress={animateImageTap}>
                  {!imageLoaded && (
                    <Animated.View 
                      style={[
                        styles.imageSkeleton,
                        {
                          opacity: shimmerAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.3, 0.7],
                          }),
                        },
                      ]}
                    />
                  )}
                  <Image 
                    source={{ uri: foodData.imageUrl }} 
                    style={[styles.productImage, { opacity: imageLoaded ? 1 : 0 }]}
                    resizeMode="cover"
                    onLoad={() => setImageLoaded(true)}
                    onError={() => {
                      setImageLoaded(true); // Still show UI even if image fails
                    }}
                  />
                  {imageLoaded && (
                    <>
                      <View style={styles.imagePinIcon}>
                        <Text style={styles.imagePinText}>📌</Text>
                      </View>
                      <Text style={styles.tapToEnlarge}>Tap to enlarge</Text>
                    </>
                  )}
                </Pressable>
              </Animated.View>
            )}
            
            <View style={styles.nutritionBox}>
              <Text style={styles.nutritionTitle}>📊 Nutrition per 100{foodData?.unit === 'ml' ? 'ml' : 'g'}</Text>
              <Text style={styles.nutritionCalories}>
                {Math.round(foodData?.nutrients.calories || 0)} kcal
              </Text>
              <View style={styles.macrosGrid}>
                <View style={styles.macroItem}>
                  <Text style={styles.macroLabel}>PROTEIN</Text>
                  <Text style={styles.macroValue}>{(parseFloat(foodData?.nutrients.protein?.toFixed(1) || '0'))}g</Text>
                </View>
                <View style={styles.macroItem}>
                  <Text style={styles.macroLabel}>CARBS</Text>
                  <Text style={styles.macroValue}>{(parseFloat(foodData?.nutrients.carbs?.toFixed(1) || '0'))}g</Text>
                </View>
                <View style={styles.macroItem}>
                  <Text style={styles.macroLabel}>FAT</Text>
                  <Text style={styles.macroValue}>{(parseFloat(foodData?.nutrients.fat?.toFixed(1) || '0'))}g</Text>
                </View>
                <View style={styles.macroItem}>
                  <Text style={styles.macroLabel}>FIBER</Text>
                  <Text style={styles.macroValue}>{(parseFloat(foodData?.nutrients.fiber?.toFixed(1) || '0'))}g</Text>
                </View>
              </View>
            </View>

            <View style={styles.mealContainer}>
              <Text style={styles.quantityLabel}>🍽️ Meal</Text>
              <View style={styles.mealChips}>
                {(['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const).map((meal) => (
                  <Animated.View
                    key={meal}
                    style={[
                      styles.mealChip,
                      mealType === meal && styles.mealChipActive,
                      { transform: [{ scale: mealScales[meal] }] }
                    ]}>
                    <Pressable
                      onPress={() => animateMealChip(meal)}>
                      <Text style={[styles.mealChipText, mealType === meal && styles.mealChipTextActive]}>
                        {meal}
                      </Text>
                    </Pressable>
                  </Animated.View>
                ))}
              </View>
            </View>

            {isRecipeMode ? (
              <View style={styles.amountSection}>
                <Text style={styles.quantityLabel}>🔢 Total Amount Added</Text>
                <View style={styles.unitSelector}>
                  {['g', 'ml', 'dl', 'tbsp', 'tsp'].map((unit) => (
                    <Pressable
                      key={unit}
                      style={[styles.unitButton, unitType === unit && styles.unitButtonActive]}
                      onPress={() => {
                        if (!isWeb) {
                          Haptics.selectionAsync();
                        }
                        const converted = convertServingSize(customAmount, unitType, unit as 'g' | 'ml' | 'dl' | 'tbsp' | 'tsp');
                        setCustomAmount(converted);
                        setUnitType(unit as 'g' | 'ml' | 'dl' | 'tbsp' | 'tsp');
                      }}>
                      <Text style={[styles.unitButtonText, unitType === unit && styles.unitButtonTextActive]}>
                        {unit}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.quantityInputRow}>
                  <TextInput
                    accessibilityLabel={`Amount for recipe in ${unitType}`}
                    style={styles.quantityInput}
                    value={customAmount}
                    onChangeText={setCustomAmount}
                    onSubmitEditing={(e) => setCustomAmount(e.nativeEvent.text || customAmount)}
                    keyboardType="decimal-pad"
                    placeholder="100"
                    placeholderTextColor="#999"
                  />
                  <Text style={styles.servingSizeUnit}>{unitType}</Text>
                </View>
                <Text style={styles.servingSizeHint}>
                  Total added to recipe
                </Text>
              </View>
            ) : (
              <View style={styles.unifiedAmountContainer}>
                <View style={styles.amountSection}>
                  <Text style={styles.quantityLabel}>⚖️ Serving Size per Item</Text>
                  <View style={styles.unitSelector}>
                    {['g', 'ml', 'dl', 'tbsp', 'tsp'].map((unit) => (
                      <Pressable
                        key={unit}
                        style={[styles.unitButton, unitType === unit && styles.unitButtonActive]}
                        onPress={() => {
                          if (!isWeb) {
                            Haptics.selectionAsync();
                          }
                            const nextUnit = unit as VolumeUnit;
                            setServingSize(convertServingSize(servingSize, unitType, nextUnit));
                            setCustomAmount(convertServingSize(customAmount, unitType, nextUnit));
                          setUnitType(unit as 'g' | 'ml' | 'dl' | 'tbsp' | 'tsp');
                        }}>
                        <Text style={[styles.unitButtonText, unitType === unit && styles.unitButtonTextActive]}>
                          {unit}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.servingSizeInputRow}>
                    <TextInput
                      accessibilityLabel={`Serving size in ${unitType}`}
                      style={styles.servingSizeInput}
                      value={servingSize}
                      onChangeText={setServingSize}
                      onSubmitEditing={(e) => setServingSize(e.nativeEvent.text || servingSize)}
                      keyboardType="decimal-pad"
                      placeholder="100"
                      placeholderTextColor="#999"
                    />
                    <Text style={styles.servingSizeUnit}>{unitType}</Text>
                  </View>
                  <Text style={styles.servingSizeHint}>
                    Each item: {formatAmount(servingSize) || 100}{unitType}
                  </Text>
                </View>

                <View style={styles.dividerLine} />

                <View style={styles.amountSection}>
                  <Text style={styles.quantityLabel}>🔢 Total Amount Consumed</Text>
                  <View style={styles.quantityInputRow}>
                    <TextInput
                      accessibilityLabel={`Total amount in ${unitType}`}
                      style={styles.quantityInput}
                      value={customAmount}
                      onChangeText={setCustomAmount}
                      onSubmitEditing={(e) => setCustomAmount(e.nativeEvent.text || customAmount)}
                      keyboardType="decimal-pad"
                      placeholder="100"
                      placeholderTextColor="#999"
                    />
                    <Text style={styles.servingSizeUnit}>{unitType}</Text>
                  </View>
                  <View style={[styles.unitSelector, { marginTop: 8 }]}>
                    {[0.5, 1, 2].map((mult) => {
                      const total = formatAmount(Math.round((parseFloat(servingSize) || 0) * mult * 10) / 10);
                      const active = total === formatAmount(customAmount);
                      return (
                        <Pressable
                          key={mult}
                          style={[styles.unitButton, active && styles.unitButtonActive]}
                          onPress={() => {
                            if (!isWeb) Haptics.selectionAsync();
                            setCustomAmount(total);
                          }}>
                          <Text style={[styles.unitButtonText, active && styles.unitButtonTextActive]}>
                            {mult === 0.5 ? '½' : mult}× serving
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.servingSizeHint}>
                    Total you consumed
                  </Text>
                </View>
              </View>
            )}

            <Animated.View style={[{ transform: [{ scale: celebrationScale }] }]}>
              <Pressable 
                style={styles.optionButton} 
                onPress={() => {
                  celebrateSuccess();
                  handleCustomAmount();
                }}>
                <Text style={styles.optionButtonText}>
                  {isRecipeMode
                    ? `✓ Add ${customAmount || '100'}${unitType} to Recipe`
                    : `✓ Add ${customAmount || '100'}${unitType}`}
                  {loggedPreview ? ` · ${loggedPreview}` : ''}
                </Text>
              </Pressable>
            </Animated.View>

            <Pressable style={styles.cancelOptionButton} onPress={handleCancel}>
              <Text style={styles.cancelOptionText}>✗ Put Back on Shelf</Text>
            </Pressable>
              </View>
                </ScrollView>
                </Animated.View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={showEnlargedImage}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setShowEnlargedImage(false)}>
        <Pressable 
          style={styles.enlargedImageOverlay}
          onPress={() => setShowEnlargedImage(false)}>
          <View style={styles.enlargedImageContainer}>
            {foodData?.imageUrl && (
              <Image 
                source={{ uri: foodData.imageUrl }} 
                style={styles.enlargedImage}
                resizeMode="contain"
                onError={() => {
                }}
              />
            )}
            <Text style={styles.closeText}>Tap anywhere to close</Text>
          </View>
        </Pressable>
      </Modal>

      <ManualEntryModal
        visible={showManualEntry}
        onCancel={() => {
          setShowManualEntry(false);
          if (scanLockRef.current) resumeScanning();
        }}
        forRecipe={isRecipeMode}
        onAdd={async (entry) => {
          setShowManualEntry(false);
          // A barcode that wasn't in the database: remember what was typed in
          const code = lastMissRef.current?.code;
          if (code && entry.per100) {
            const baseName = entry.name.replace(/ \([\d.,]+ (g|ml)\)$/, '');
            await rememberFood({ name: baseName, per100: entry.per100, unit: entry.unit ?? 'g', barcode: code });
          }
          if (isRecipeMode) {
            if (entry.per100 && entry.amount) {
              const baseName = entry.name.replace(/ \([\d.,]+ (g|ml)\)$/, '');
              await storage.set(TEMP_SCANNED_INGREDIENT, makeIngredient(baseName, entry.per100, entry.amount));
            }
            router.back();
            return;
          }
          const newEntry = {
            id: `food_${Date.now()}`,
            name: entry.name,
            calories: entry.calories,
            protein: entry.protein,
            carbs: entry.carbs,
            fat: entry.fat,
            fiber: entry.fiber,
            timestamp: Date.now(),
            mealType: entry.mealType,
          };

          const entries = (await storage.get<any[]>(STORAGE_KEYS.FOOD_ENTRIES, [])) || [];
          await storage.set(STORAGE_KEYS.FOOD_ENTRIES, [...entries, newEntry]);

          await feedback.success();
          router.back();
        }}
      />
    </View>
  );
}
