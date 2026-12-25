import { CheckinReadyCard } from '@/components/checkin/CheckinReadyCard';
import { DailyStatusCard } from '@/components/home/DailyStatusCard';
import { ProgressRing } from '@/components/home/ProgressRing';
import { UndoSnackbar } from '@/components/home/UndoSnackbar';
import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import { MacroSuggestion } from '@/components/ai/MacroSuggestion';
import { NaturalLanguageLogger } from '@/components/ai/NaturalLanguageLogger';
import { PhotoAnalyzer } from '@/components/ai/PhotoAnalyzer';
import { GroceryList } from '@/components/nutrition/GroceryList';
import { RecipeEditor, RecipeLogger, RecipesList } from '@/components/recipes';
import type { RecipeLogData } from '@/components/recipes/RecipeLogger';
import { ManualEntryModal } from '@/components/scan/ManualEntryModal';
import { EditEntryModal } from '@/components/ui/edit-entry-modal';
import { FoodEntryCard } from '@/components/ui/food-entry-card';
import { FoodEntry, useFoodManager } from '@/hooks/use-food-manager';
import { useHistoryManager, usePersistedState } from '@/hooks/use-persisted-state';
import { computeDailyStatus } from '@/utils/daily-status';
import { LAST_BACKUP_KEY } from '@/utils/backup';
import { useRecipes } from '@/hooks/use-recipes';
import { useAppTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { feedback } from '@/utils/feedback';
import { addIngredientToRecipe, createNewRecipe, Recipe, RecipeIngredient, setIngredientGrams } from '@/utils/recipes';
import { ParsedFoodEntry } from '@/utils/ai';
import { storage, STORAGE_KEYS, TEMP_SCANNED_INGREDIENT } from '@/utils/storage';
import { useFocusEffect } from '@react-navigation/native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const mealOrder: Array<'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Other'> = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Other',
];

// The web page is pre-rendered at build time, so the first render must not
// depend on the clock: it uses this fixed noon, then the real time takes over.
const PRERENDER_TIME = new Date(2026, 0, 1, 12).getTime();

export default function HomeScreen() {
  const { isDark, colorScheme, toggleTheme } = useAppTheme();
  const foodManager = useFoodManager();
  const { recipes, saveRecipe, deleteRecipe, restoreRecipe } = useRecipes();
  const [goals, setGoals] = usePersistedState(STORAGE_KEYS.MACRO_GOALS, { calories: 2000, protein: 150, carbs: 200, fat: 65, fiber: 30 });
  const [diabetesMode] = usePersistedState(STORAGE_KEYS.DIABETES_MODE, false);
  const [lastBackupAt] = usePersistedState<number | null>(LAST_BACKUP_KEY, null);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [showEditEntry, setShowEditEntry] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FoodEntry | null>(null);
  const [showNLLogger, setShowNLLogger] = useState(false);
  const [showPhotoAnalyzer, setShowPhotoAnalyzer] = useState(false);
  const [showMacroSuggestion, setShowMacroSuggestion] = useState(false);
  const [showGroceryList, setShowGroceryList] = useState(false);
  const [aiAuth, setAiAuth] = useState<string | null>(null);
  const insets = useSafeAreaInsets();

  const [refreshKey, setRefreshKey] = useState(0);
  const today = useToday();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const weightHistory = useHistoryManager<{ date: string; weight: string; timestamp: number }>(STORAGE_KEYS.WEIGHT_HISTORY);

  // A home-screen web app resumes without a navigation focus: refresh then too
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setRefreshKey((k) => k + 1);
    });
    return () => sub.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      setRefreshKey(k => k + 1);
      // Load the Gemini key when the screen is focused
      storage.get<string>(STORAGE_KEYS.GEMINI_API_KEY).then((key) => setAiAuth(key?.trim() || null));
      // AI is Gemini-only now: drop any OpenAI key or provider choice left from before
      storage.remove(STORAGE_KEYS.OPENAI_API_KEY);
      storage.remove(STORAGE_KEYS.AI_PROVIDER);
    }, [])
  );

  // Normalize goals in case legacy data is missing fiber or values are stored as strings
  const normalizedGoals = useMemo(() => {
    const fallbackFiber = (goals as any).fiber ?? 30;
    return {
      calories: Number((goals as any).calories ?? goals.calories) || 0,
      protein: Number((goals as any).protein ?? goals.protein) || 0,
      carbs: Number((goals as any).carbs ?? goals.carbs) || 0,
      fat: Number((goals as any).fat ?? goals.fat) || 0,
      fiber: Number(fallbackFiber) || 0,
    };
  }, [goals]);

  const macroBars = useMemo(() => ([
    { key: 'protein' as const, label: 'Protein', value: foodManager.totals.protein, goal: normalizedGoals.protein },
    { key: 'carbs' as const, label: 'Carbs', value: foodManager.totals.carbs, goal: normalizedGoals.carbs },
    { key: 'fat' as const, label: 'Fat', value: foodManager.totals.fat, goal: normalizedGoals.fat },
    { key: 'fiber' as const, label: 'Fiber', value: foodManager.totals.fiber ?? 0, goal: normalizedGoals.fiber },
  ]), [foodManager.totals, normalizedGoals]);

  // Nudge to back up once there's real history and no backup for 14+ days
  const backupOverdue = useMemo(() => {
    const all = foodManager.allEntries;
    if (all.length < 10) return false;
    const oldest = Math.min(...all.map((e) => e.timestamp));
    const twoWeeks = 14 * 24 * 60 * 60 * 1000;
    if (Date.now() - oldest < 3 * 24 * 60 * 60 * 1000) return false;
    return !lastBackupAt || Date.now() - lastBackupAt > twoWeeks;
  }, [foodManager.allEntries, lastBackupAt]);

  const dailyStatus = useMemo(
    () => computeDailyStatus(foodManager.allEntries, weightHistory.history, normalizedGoals, hydrated ? Date.now() : PRERENDER_TIME),
    // refreshKey/today: re-evaluate time-of-day nudges when the app comes back
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [foodManager.allEntries, weightHistory.history, normalizedGoals, refreshKey, today, hydrated]
  );

  const saveTodaysWeight = useCallback(
    async (kg: number) => {
      await weightHistory.add({ date: new Date().toLocaleDateString(), weight: String(kg), timestamp: Date.now() });
      feedback.success();
    },
    [weightHistory]
  );

  const groupedEntries = useMemo(() => {
    const groups: Record<string, FoodEntry[]> = {};
    foodManager.entries.forEach((entry) => {
      const key = entry.mealType && mealOrder.includes(entry.mealType) ? entry.mealType : 'Other';
      if (!groups[key]) groups[key] = [];
      groups[key].push(entry);
    });

    return mealOrder
      .map((meal) => {
        const items = groups[meal] || [];
        const kcal = items.reduce((sum, e) => sum + (Number(e.calories) || 0), 0);
        return { meal, items, kcal };
      })
      .filter((section) => section.items.length > 0);
  }, [foodManager.entries]);

  const handleClearToday = useCallback(() => {
    feedback.confirm(
      'Clear Today\'s Entries',
      'Delete all food entries for today?',
      () => foodManager.clearToday()
    );
  }, [foodManager]);

  const handleAIEntries = useCallback(async (entries: ParsedFoodEntry[]) => {
    const now = Date.now();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const newEntry: FoodEntry = {
        id: `ai_${now}_${i}`,
        name: e.name,
        calories: e.calories,
        protein: e.protein,
        carbs: e.carbs,
        fat: e.fat,
        fiber: e.fiber ?? 0,
        timestamp: now + i,
        mealType: e.mealType ?? 'Snack',
      };
      await foodManager.addEntry(newEntry);
    }
    setRefreshKey(k => k + 1);
    await feedback.success(`${entries.length} item${entries.length > 1 ? 's' : ''} logged!`);
  }, [foodManager]);

  const handleCopyYesterday = useCallback(async () => {
    const count = await foodManager.copyFromYesterday();
    if (count === 0) {
      feedback.alert('Nothing to copy', 'No food entries found for yesterday.');
    } else {
      setRefreshKey(k => k + 1);
      await feedback.success(`Copied ${count} item${count > 1 ? 's' : ''} from yesterday!`);
    }
  }, [foodManager]);

  // ---- Recipes ----------------------------------------------------------
  type EditorState = { recipe: Recipe; isNew: boolean; openPicker?: boolean };
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [loggingRecipe, setLoggingRecipe] = useState<Recipe | null>(null);
  const editorRef = useRef<EditorState | null>(null);
  editorRef.current = editor;

  const handleCreateRecipe = useCallback(() => {
    setEditor({ recipe: createNewRecipe(''), isNew: true });
    setShowEditor(true);
  }, []);

  const handleEditRecipe = useCallback((recipe: Recipe) => {
    setLoggingRecipe(null);
    setEditor({ recipe, isNew: false });
    setShowEditor(true);
  }, []);

  const closeEditor = useCallback(() => {
    setShowEditor(false);
    setEditor(null);
  }, []);

  const handleSaveRecipe = useCallback(
    async (recipe: Recipe) => {
      await saveRecipe(recipe);
      closeEditor();
      feedback.selection();
    },
    [saveRecipe, closeEditor]
  );

  const handleDeleteRecipe = useCallback(
    async (recipeId: string) => {
      await deleteRecipe(recipeId);
      closeEditor();
    },
    [deleteRecipe, closeEditor]
  );

  // Swipe-to-delete: gone at once, with a few seconds to undo (one at a time:
  // a new delete replaces the snackbar and the earlier delete stays done)
  const [undoDelete, setUndoDelete] = useState<{ recipe: Recipe; index: number; id: number } | null>(null);
  const [restoredId, setRestoredId] = useState<string | null>(null);

  const handleSwipeDelete = useCallback(
    async (recipe: Recipe) => {
      const removed = await deleteRecipe(recipe.id);
      if (removed) setUndoDelete({ ...removed, id: Date.now() });
    },
    [deleteRecipe]
  );

  const handleUndoDelete = useCallback(async () => {
    if (!undoDelete) return;
    setUndoDelete(null);
    setRestoredId(undoDelete.recipe.id);
    await restoreRecipe(undoDelete.recipe, undoDelete.index);
  }, [undoDelete, restoreRecipe]);

  const dismissUndo = useCallback(() => setUndoDelete(null), []);

  // Scanning an ingredient leaves this screen; keep the draft and reopen after
  const handleScanIngredient = useCallback((draft: Recipe) => {
    setEditor((e) => (e ? { ...e, recipe: draft, openPicker: false } : e));
    setShowEditor(false);
    router.push({ pathname: '/scan', params: { mode: 'recipe' } });
  }, []);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const scanned = await storage.get<RecipeIngredient | null>(TEMP_SCANNED_INGREDIENT, null);
        const current = editorRef.current;
        if (!current) return;
        if (scanned) {
          await storage.remove(TEMP_SCANNED_INGREDIENT);
          const ing = setIngredientGrams(scanned, scanned.weightInGrams);
          const recipe = addIngredientToRecipe(current.recipe, ing);
          setEditor({ ...current, recipe: { ...recipe, mealpreps: undefined } });
        }
        // Back from the scanner (added or cancelled): reopen the editor
        setShowEditor(true);
      })();
    }, [])
  );

  const handleRemoveEntry = useCallback((id: string) => {
    feedback.confirm(
      'Remove Entry',
      'Remove this food item?',
      () => foodManager.removeEntry(id)
    );
  }, [foodManager]);

  const handleToggleFavorite = useCallback((item: FoodEntry) => {
    foodManager.toggleFavorite(item);
  }, [foodManager]);

  const handleEditEntry = useCallback((item: FoodEntry) => {
    setEditingEntry(item);
    setShowEditEntry(true);
  }, []);

  const handleSaveEditedEntry = useCallback(async (updatedEntry: FoodEntry) => {
    // Remove old entry and add updated one
    foodManager.removeEntry(updatedEntry.id);
    await foodManager.addEntry(updatedEntry);
    setShowEditEntry(false);
    setEditingEntry(null);
    setRefreshKey(k => k + 1);
    await feedback.success('Entry updated!');
  }, [foodManager]);

  const handleLogRecipe = useCallback(
    async (data: RecipeLogData) => {
      const entry: FoodEntry = {
        id: `recipe_${Date.now()}`,
        name: data.name,
        calories: data.calories,
        protein: data.protein,
        carbs: data.carbs,
        fat: data.fat,
        fiber: data.fiber,
        timestamp: Date.now(),
        mealType: data.mealType,
      };
      await foodManager.addEntry(entry);
      setLoggingRecipe(null);
      setRefreshKey((k) => k + 1);
      feedback.success();
    },
    [foodManager]
  );

  const c = homeColors(isDark);
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = windowWidth < 360;
  const isWide = windowWidth >= 600;
  const ringSize = isNarrow ? 120 : isWide ? 152 : 140;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dateLabel = useMemo(() => (hydrated ? formatToday(new Date()) : '\u00a0'), [refreshKey, today, hydrated]);
  const themeIcon = colorScheme === 'dark' ? 'weather-night' : colorScheme === 'light' ? 'white-balance-sunny' : 'theme-light-dark';
  const themeName = colorScheme === 'dark' ? 'Dark' : colorScheme === 'light' ? 'Light' : 'System';

  const kcalEaten = Math.round(foodManager.totals.calories);
  const kcalGoal = Math.round(normalizedGoals.calories);
  const kcalLeft = kcalGoal - kcalEaten;
  const over = kcalGoal > 0 && kcalLeft < 0;

  const secondaryActions = [
    { key: 'ai', label: 'AI log', a11y: 'AI log: describe what you ate', icon: 'creation' as const, onPress: () => setShowNLLogger(true) },
    { key: 'photo', label: 'Photo', a11y: 'Photo: log food from a picture', icon: 'camera-outline' as const, onPress: () => setShowPhotoAnalyzer(true) },
    { key: 'yesterday', label: 'Yesterday', a11y: "Yesterday: copy yesterday's food", icon: 'content-copy' as const, onPress: handleCopyYesterday },
    { key: 'suggest', label: 'Suggest', a11y: "Suggest: ideas for what's left today", icon: 'lightbulb-on-outline' as const, onPress: () => setShowMacroSuggestion(true) },
  ];

  const cardStyle = [styles.card, { backgroundColor: c.card, borderColor: c.border }];

  const macroGrid = (
    <View style={[styles.macroGrid, isWide && styles.macroGridWide]}>
      {macroBars.map((m) => {
        const pct = m.goal ? Math.min(m.value / m.goal, 1) : 0;
        return (
          <View
            key={m.key}
            style={styles.macroCell}
            accessible
            accessibilityLabel={`${m.label}: ${Math.round(m.value)} of ${m.goal} g`}>
            <View style={styles.macroTop}>
              <Text style={[styles.macroLabel, { color: c.sub }]}>{m.label}</Text>
              <Text style={[styles.macroValue, { color: c.text }]}>
                {Math.round(m.value)}
                <Text style={[styles.macroGoal, { color: c.sub }]}> / {m.goal} g</Text>
              </Text>
            </View>
            <View style={[styles.barTrack, { backgroundColor: c.track }]}>
              <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: c.macro[m.key] }]} />
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <>
      <ScrollView
        style={[styles.container, { backgroundColor: c.bg }]}
        contentContainerStyle={{
          paddingTop: Math.max(insets.top, 12) + space.sm,
          paddingBottom: space.xxl + insets.bottom,
          paddingLeft: Math.max(insets.left, space.lg),
          paddingRight: Math.max(insets.right, space.lg),
        }}>
        <View style={styles.column}>
          {/* ---- Header ---- */}
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.overline, { color: c.sub }]}>Today</Text>
              <Text accessibilityRole="header" style={[styles.date, isNarrow && styles.dateNarrow, { color: c.text }]}>
                {dateLabel}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Theme: ${themeName}. Change theme`}
              onPress={toggleTheme}
              style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? c.border : c.quiet }]}>
              <MaterialCommunityIcons name={themeIcon} size={20} color={c.sub} />
            </Pressable>
          </View>

          {/* ---- Today at a glance ---- */}
          <View style={styles.stack}>
            <DailyStatusCard
              status={dailyStatus}
              isDark={isDark}
              onLog={() => setShowManualEntry(true)}
              onSaveWeight={saveTodaysWeight}
            />

            <CheckinReadyCard isDark={isDark} refreshKey={refreshKey} />

            {backupOverdue && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [styles.banner, { backgroundColor: c.warnBg, borderColor: c.warnBorder, opacity: pressed ? 0.85 : 1 }]}
                onPress={() => router.push('/goals')}>
                <MaterialCommunityIcons name="shield-alert-outline" size={20} color={c.warnText} />
                <Text style={[styles.bannerText, { color: c.warnText }]}>
                  {lastBackupAt ? 'No backup in over 2 weeks.' : 'Your history has never been backed up.'}{' '}
                  <Text style={styles.bannerLink}>Back up in Goals</Text>
                </Text>
                <MaterialCommunityIcons name="chevron-right" size={20} color={c.warnText} />
              </Pressable>
            )}

            <View style={cardStyle} accessibilityLabel="Today's nutrition">
              <View style={[styles.heroRow, isWide && styles.heroRowWide]}>
                <ProgressRing
                  size={ringSize}
                  thickness={12}
                  progress={kcalGoal ? kcalEaten / kcalGoal : 0}
                  color={over ? c.over : c.ring}
                  trackColor={c.track}>
                  <Text style={[styles.heroNumber, { color: over ? c.over : c.text }]}>{Math.abs(kcalLeft)}</Text>
                  <Text style={[styles.heroCaption, { color: c.sub }]}>{over ? 'kcal over' : 'kcal left'}</Text>
                </ProgressRing>
                <View style={styles.heroSide}>
                  <View style={[styles.heroStats, isWide && styles.heroStatsWide]}>
                    <View style={isWide && styles.statWide}>
                      <Text style={[styles.statLabel, { color: c.sub }]}>Eaten</Text>
                      <Text style={[styles.statValue, { color: c.text }]}>
                        {kcalEaten}
                        <Text style={[styles.statUnit, { color: c.sub }]}> kcal</Text>
                      </Text>
                    </View>
                    <View style={[isWide ? styles.statDividerV : styles.statDivider, { backgroundColor: c.border }]} />
                    <View style={isWide && styles.statWide}>
                      <Text style={[styles.statLabel, { color: c.sub }]}>Goal</Text>
                      <Text style={[styles.statValue, { color: c.text }]}>
                        {kcalGoal}
                        <Text style={[styles.statUnit, { color: c.sub }]}> kcal</Text>
                      </Text>
                    </View>
                  </View>
                  {isWide && macroGrid}
                </View>
              </View>
              {!isWide && macroGrid}
            </View>
          </View>

          {/* ---- Log food ---- */}
          <View style={styles.stack}>
            <View style={styles.primaryRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Scan barcode"
                onPress={() => router.push('/scan')}
                style={({ pressed }) => [styles.primaryButton, { backgroundColor: c.accent, opacity: pressed ? 0.88 : 1 }]}>
                <MaterialCommunityIcons name="barcode-scan" size={22} color={c.onAccent} />
                <Text style={[styles.primaryButtonText, { color: c.onAccent }]}>Scan barcode</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="+ Add food by search or by hand"
                onPress={() => setShowManualEntry(true)}
                style={({ pressed }) => [styles.addButton, { backgroundColor: c.tonal, opacity: pressed ? 0.8 : 1 }]}>
                <Text style={[styles.primaryButtonText, { color: c.tonalText }]}>+ Add</Text>
              </Pressable>
            </View>
            <View style={[styles.actionGrid, isNarrow && styles.actionGridNarrow]}>
              {secondaryActions.map((a) => (
                <Pressable
                  key={a.key}
                  accessibilityRole="button"
                  accessibilityLabel={a.a11y}
                  onPress={a.onPress}
                  style={({ pressed }) => [
                    styles.actionTile,
                    { backgroundColor: pressed ? c.quiet : c.card, borderColor: c.border },
                  ]}>
                  <MaterialCommunityIcons name={a.icon} size={22} color={c.accentText} />
                  <Text style={[styles.actionLabel, isNarrow && styles.actionLabelNarrow, { color: c.text }]} numberOfLines={1}>{a.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* ---- Favorites ---- */}
          {foodManager.favorites.length > 0 && (
            <View style={styles.stack}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>Favorites</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipScroll}
                contentContainerStyle={styles.chipScrollContent}>
                {foodManager.favorites.map((fav) => (
                  <Pressable
                    key={fav.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Quick add ${fav.name}, ${Math.round(fav.calories)} kcal`}
                    style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? c.quiet : c.card, borderColor: c.border }]}
                    onPress={() => foodManager.addFavoriteToday(fav)}>
                    <View style={[styles.chipPlus, { backgroundColor: c.tonal }]}>
                      <MaterialCommunityIcons name="plus" size={16} color={c.tonalText} />
                    </View>
                    <View style={styles.chipText}>
                      <Text style={[styles.chipName, { color: c.text }]} numberOfLines={1}>{fav.name}</Text>
                      <Text style={[styles.chipKcal, { color: c.sub }]}>{Math.round(fav.calories)} kcal</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          {/* ---- Food log ---- */}
          <View style={styles.stack}>
            <View style={styles.sectionHeader}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: c.text }]}>Food log</Text>
              {foodManager.entries.length > 0 && (
                <Text style={[styles.sectionMeta, { color: c.sub }]}>
                  {foodManager.entries.length} item{foodManager.entries.length > 1 ? 's' : ''}
                </Text>
              )}
            </View>
            {foodManager.entries.length === 0 ? (
              <View style={[cardStyle, styles.empty]}>
                <MaterialCommunityIcons name="food-apple-outline" size={28} color={c.faint} />
                <Text style={[styles.emptyTitle, { color: c.text }]}>Nothing logged yet today</Text>
                <Text style={[styles.emptyText, { color: c.sub }]}>Scan a barcode or tap Add to log your first meal.</Text>
              </View>
            ) : (
              groupedEntries.map((section) => (
                <View key={section.meal} style={[styles.group, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={styles.groupHeader}>
                    <Text accessibilityRole="header" style={[styles.groupTitle, { color: c.text }]}>{section.meal}</Text>
                    <Text style={[styles.groupKcal, { color: c.sub }]}>{Math.round(section.kcal)} kcal</Text>
                  </View>
                  {section.items.map((item) => (
                    <FoodEntryCard
                      key={item.id}
                      item={item}
                      divider
                      isDark={isDark}
                      diabetesMode={diabetesMode}
                      isFavorite={foodManager.isFavorite(item)}
                      onRemove={handleRemoveEntry}
                      onToggleFavorite={handleToggleFavorite}
                      onEdit={handleEditEntry}
                    />
                  ))}
                </View>
              ))
            )}
            {foodManager.entries.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={handleClearToday}
                style={({ pressed }) => [styles.clearButton, pressed && { opacity: 0.6 }]}>
                <Text style={[styles.clearButtonText, { color: c.danger }]}>Clear today&apos;s entries</Text>
              </Pressable>
            )}
          </View>

          {/* ---- Recipes & groceries ---- */}
          <View style={styles.stack}>
            <RecipesList
              recipes={recipes}
              isDark={isDark}
              onEditRecipe={handleEditRecipe}
              onLogRecipe={setLoggingRecipe}
              onCreateNew={handleCreateRecipe}
              onDeleteRecipe={handleSwipeDelete}
              restoredId={restoredId}
            />
            {recipes.length > 0 && (
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [styles.listRow, { backgroundColor: pressed ? c.quiet : c.card, borderColor: c.border }]}
                onPress={() => setShowGroceryList(true)}>
                <View style={[styles.listRowIcon, { backgroundColor: c.quiet }]}>
                  <MaterialCommunityIcons name="cart-outline" size={20} color={c.accentText} />
                </View>
                <Text style={[styles.listRowText, { color: c.text }]}>Grocery list</Text>
                <MaterialCommunityIcons name="chevron-right" size={22} color={c.faint} />
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>

      {undoDelete && (
        <UndoSnackbar
          id={undoDelete.id}
          isDark={isDark}
          message={`Deleted “${undoDelete.recipe.name}”`}
          onUndo={handleUndoDelete}
          onDismiss={dismissUndo}
        />
      )}

      <ManualEntryModal
        visible={showManualEntry}
        onCancel={() => setShowManualEntry(false)}
        onAdd={async (entry) => {
          const newEntry: FoodEntry = {
            id: `manual_${Date.now()}`,
            name: entry.name,
            calories: entry.calories,
            protein: entry.protein,
            carbs: entry.carbs,
            fat: entry.fat,
            fiber: entry.fiber,
            timestamp: Date.now(),
            mealType: entry.mealType,
          };

          await foodManager.addEntry(newEntry);
          setShowManualEntry(false);
          setRefreshKey(k => k + 1); // Trigger refresh to show new entry
          feedback.success();
        }}
      />
      <EditEntryModal
        visible={showEditEntry}
        entry={editingEntry}
        onCancel={() => {
          setShowEditEntry(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEditedEntry}
      />

      <NaturalLanguageLogger
        visible={showNLLogger}
        isDark={isDark}
        apiKey={aiAuth}
        onAdd={async (entries) => {
          setShowNLLogger(false);
          await handleAIEntries(entries);
        }}
        onCancel={() => setShowNLLogger(false)}
      />

      <PhotoAnalyzer
        visible={showPhotoAnalyzer}
        isDark={isDark}
        apiKey={aiAuth}
        onAdd={async (entries) => {
          setShowPhotoAnalyzer(false);
          await handleAIEntries(entries);
        }}
        onCancel={() => setShowPhotoAnalyzer(false)}
      />

      <MacroSuggestion
        visible={showMacroSuggestion}
        isDark={isDark}
        apiKey={aiAuth}
        remaining={{
          calories: Math.max(0, normalizedGoals.calories - foodManager.totals.calories),
          protein: Math.max(0, normalizedGoals.protein - foodManager.totals.protein),
          carbs: Math.max(0, normalizedGoals.carbs - foodManager.totals.carbs),
          fat: Math.max(0, normalizedGoals.fat - foodManager.totals.fat),
          fiber: Math.max(0, normalizedGoals.fiber - (foodManager.totals.fiber ?? 0)),
        }}
        onAdd={async (entries) => {
          setShowMacroSuggestion(false);
          await handleAIEntries(entries);
        }}
        onCancel={() => setShowMacroSuggestion(false)}
      />

      {editor && (
        <RecipeEditor
          visible={showEditor}
          recipe={editor.recipe}
          isNew={editor.isNew}
          isDark={isDark}
          recipes={recipes}
          openPicker={editor.openPicker}
          onSave={handleSaveRecipe}
          onClose={closeEditor}
          onDelete={handleDeleteRecipe}
          onScanIngredient={handleScanIngredient}
        />
      )}
      {loggingRecipe && (
        <RecipeLogger
          visible
          recipe={loggingRecipe}
          isDark={isDark}
          onLog={handleLogRecipe}
          onCancel={() => setLoggingRecipe(null)}
          onEdit={() => handleEditRecipe(loggingRecipe)}
        />
      )}

      <GroceryList
        visible={showGroceryList}
        isDark={isDark}
        recipes={recipes}
        onClose={() => setShowGroceryList(false)}
      />
    </>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Wednesday, 16 Dec" */
const formatToday = (d: Date) => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;

const styles = StyleSheet.create({
  container: { flex: 1 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.xl + space.xs },
  stack: { gap: space.md },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  headerText: { flex: 1, minWidth: 0 },
  overline: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  date: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5, marginTop: 2 },
  dateNarrow: { fontSize: 24 },
  iconButton: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: TOUCH / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Cards
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg + space.xs },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: TOUCH,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 20 },
  bannerLink: { fontWeight: '700' },

  // Hero
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.xl },
  heroRowWide: { gap: space.xxl },
  heroSide: { flex: 1, minWidth: 0 },
  heroNumber: { fontSize: 34, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  heroCaption: { fontSize: 13, fontWeight: '600', marginTop: -2 },
  heroStats: { gap: space.md },
  heroStatsWide: { flexDirection: 'row', alignItems: 'stretch', gap: space.xl },
  statWide: { flex: 1 },
  statDividerV: { width: StyleSheet.hairlineWidth },
  statLabel: { fontSize: 13, fontWeight: '600' },
  statValue: { fontSize: 22, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },
  statUnit: { fontSize: 14, fontWeight: '500' },
  statDivider: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  macroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.xl,
    rowGap: space.lg,
    marginTop: space.xl,
  },
  macroGridWide: { marginTop: space.xl, columnGap: space.xl },
  macroCell: { flexGrow: 1, flexBasis: '40%', minWidth: 132, gap: space.sm },
  macroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.xs },
  macroLabel: { fontSize: 13, fontWeight: '600' },
  macroValue: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  macroGoal: { fontWeight: '500' },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },

  // Log food
  primaryRow: { flexDirection: 'row', gap: space.md },
  primaryButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  addButton: {
    minHeight: 52,
    minWidth: 96,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  primaryButtonText: { fontSize: 16, fontWeight: '700' },
  actionGrid: { flexDirection: 'row', gap: space.sm },
  actionGridNarrow: { gap: 6 },
  actionTile: {
    flex: 1,
    minWidth: 0,
    minHeight: 68,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  actionLabel: { fontSize: 12, fontWeight: '600' },
  actionLabelNarrow: { fontSize: 11 },

  // Sections
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  sectionMeta: { fontSize: 14, fontWeight: '500' },

  // Favorites
  chipScroll: { marginHorizontal: -space.lg },
  chipScrollContent: { paddingHorizontal: space.lg, gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    minHeight: 56,
    maxWidth: 220,
    paddingLeft: space.md,
    paddingRight: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipPlus: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { flexShrink: 1 },
  chipName: { fontSize: 14, fontWeight: '600' },
  chipKcal: { fontSize: 12, marginTop: 1 },

  // Food log
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.md + 2,
    paddingBottom: space.sm + 2,
  },
  groupTitle: { fontSize: 15, fontWeight: '700' },
  groupKcal: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', gap: space.xs + 2, paddingVertical: space.xl + space.sm },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: space.xs },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  clearButton: { alignSelf: 'center', minHeight: TOUCH, paddingHorizontal: space.lg, justifyContent: 'center' },
  clearButtonText: { fontSize: 14, fontWeight: '600' },

  // Grocery
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingLeft: space.md,
    paddingRight: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listRowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  listRowText: { flex: 1, fontSize: 16, fontWeight: '600' },
});
