import { homeColors, radius, space, TOUCH } from '@/components/home/theme';
import { resizeImageFileToJpegBase64 } from '@/utils/image-resize';
import { AiAuth, ParsedFoodEntry, analyzePhotoFood } from '@/utils/ai';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

interface PhotoAnalyzerProps {
  visible: boolean;
  isDark: boolean;
  apiKey: AiAuth | null;
  onAdd: (entries: ParsedFoodEntry[]) => void;
  onCancel: () => void;
}

export function PhotoAnalyzer({
  visible,
  isDark,
  apiKey,
  onAdd,
  onCancel,
}: PhotoAnalyzerProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const libraryInput = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<CameraView>(null);
  const [loading, setLoading] = useState(false);
  const [parsed, setParsed] = useState<ParsedFoodEntry[]>([]);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'camera' | 'confirm'>('camera');

  const reset = () => {
    setLoading(false);
    setParsed([]);
    setError('');
    setStep('camera');
  };

  const handleCancel = () => {
    reset();
    onCancel();
  };

  const handleAnalyze = async (base64: string, mimeType: string) => {
    if (!apiKey) {
      setError('No AI key yet. Add a free Gemini key (or an OpenAI key) in Goals → AI Settings.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await analyzePhotoFood(base64, mimeType, apiKey);
      if (result.length === 0) {
        setError('Could not identify food items. Try a clearer photo.');
      } else {
        setParsed(result);
        setStep('confirm');
      }
    } catch (e: any) {
      setError(e?.message ?? 'Analysis failed. Check your API key.');
    } finally {
      setLoading(false);
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current) return;
    setLoading(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.7 });
      if (photo?.base64) {
        await handleAnalyze(photo.base64, 'image/jpeg');
      } else {
        setError('Failed to capture photo. Please try again.');
        setLoading(false);
      }
    } catch (e: any) {
      setError('Failed to capture photo.');
      setLoading(false);
    }
  };

  const handleWebFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so picking the same photo again still fires
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      // Downscale to <=1280px JPEG: faster uploads, within free API limits
      const { base64, mimeType } = await resizeImageFileToJpegBase64(file);
      await handleAnalyze(base64, mimeType);
    } catch {
      // Could not decode (e.g. HEIC in some browsers): send the original
      const reader = new FileReader();
      reader.onload = async (evt) => {
        const dataUrl = evt.target?.result as string;
        const mimeMatch = dataUrl.match(/^data:([^;]+);/);
        await handleAnalyze(dataUrl.substring(dataUrl.indexOf(',') + 1), mimeMatch?.[1] ?? 'image/jpeg');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleConfirm = () => {
    onAdd(parsed);
    reset();
  };

  const c = homeColors(isDark);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleCancel}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={styles.grabber}>
            <View style={[styles.grabberBar, { backgroundColor: c.border }]} />
          </View>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.overline, { color: c.sub }]}>AI</Text>
              <Text style={[styles.title, { color: c.text }]}>Photo analysis</Text>
            </View>
            <Pressable onPress={handleCancel} style={[styles.closeBtn, { backgroundColor: c.quiet }]}>
              <Text style={[styles.closeText, { color: c.sub }]}>✕</Text>
            </Pressable>
          </View>

          {step === 'camera' ? (
            <>
              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="large" color={c.accent} />
                  <Text style={[styles.loadingText, { color: c.sub }]}>Analyzing your food…</Text>
                </View>
              ) : Platform.OS === 'web' ? (
                <View style={styles.webPickerBox}>
                  <Text style={[styles.label, { color: c.sub }]}>Take or upload a photo of your meal.</Text>
                  <Pressable
                    onPress={() => cameraInput.current?.click()}
                    style={({ pressed }) => [styles.btn, { backgroundColor: c.accent, opacity: pressed ? 0.85 : 1 }]}>
                    <Text style={[styles.btnText, { color: c.onAccent }]}>📷  Take photo</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => libraryInput.current?.click()}
                    style={({ pressed }) => [styles.btn, { backgroundColor: c.quiet, opacity: pressed ? 0.85 : 1, marginTop: space.sm }]}>
                    <Text style={[styles.btnText, { color: c.accentText }]}>Choose from library</Text>
                  </Pressable>
                  {/* @ts-ignore — hidden HTML inputs on web */}
                  <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={handleWebFilePick as any} style={{ display: 'none' }} />
                  {/* @ts-ignore */}
                  <input ref={libraryInput} type="file" accept="image/*" onChange={handleWebFilePick as any} style={{ display: 'none' }} />
                </View>
              ) : !permission?.granted ? (
                <View style={styles.permBox}>
                  <Text style={[styles.label, { color: c.text }]}>
                    Camera access is needed to take food photos.
                  </Text>
                  <Pressable style={[styles.btn, { backgroundColor: c.accent }]} onPress={requestPermission}>
                    <Text style={[styles.btnText, { color: c.onAccent }]}>Grant camera access</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.cameraContainer}>
                  <CameraView ref={cameraRef} style={styles.camera} facing="back" />
                  <Pressable style={styles.captureBtn} onPress={handleCapture}>
                    <View style={styles.captureRing}>
                      <View style={styles.captureInner} />
                    </View>
                  </Pressable>
                </View>
              )}
              {!!error && <Text style={[styles.error, { color: c.danger }]}>{error}</Text>}
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: c.sub }]}>
                Found {parsed.length} item{parsed.length !== 1 ? 's' : ''}. Review and confirm.
              </Text>
              <ScrollView style={styles.resultsList}>
                {parsed.map((item, i) => (
                  <View key={i} style={[styles.resultItem, { backgroundColor: c.bg, borderColor: c.border }]}>
                    <Text style={[styles.resultName, { color: c.text }]}>{item.name}</Text>
                    <Text style={[styles.resultMacros, { color: c.sub }]}>
                      {Math.round(item.calories)} cal · P {Math.round(item.protein)}g · C {Math.round(item.carbs)}g · F {Math.round(item.fat)}g
                    </Text>
                    <Text style={[styles.resultMeal, { color: c.accentText }]}>{item.mealType}</Text>
                  </View>
                ))}
              </ScrollView>
              <View style={styles.row}>
                <Pressable
                  style={[styles.btn, { backgroundColor: c.quiet }]}
                  onPress={() => setStep('camera')}>
                  <Text style={[styles.btnText, { color: c.text }]}>Retake</Text>
                </Pressable>
                <Pressable style={[styles.btn, { backgroundColor: c.accent }]} onPress={handleConfirm}>
                  <Text style={[styles.btnText, { color: c.onAccent }]}>Add all</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}


const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingHorizontal: space.lg + space.xs,
    paddingBottom: space.xl + space.sm,
    maxHeight: '90%',
  },
  grabber: { alignItems: 'center', paddingTop: space.sm, paddingBottom: space.md },
  grabberBar: { width: 36, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.lg },
  headerText: { flex: 1, minWidth: 0 },
  overline: { fontSize: 13, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, marginTop: 2 },
  closeBtn: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, lineHeight: 20, marginBottom: space.sm },
  error: { fontSize: 13, marginTop: space.md },
  btn: {
    flex: 1,
    minHeight: TOUCH + 4,
    borderRadius: radius.md,
    paddingVertical: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontWeight: '700', fontSize: 16 },
  loadingBox: { alignItems: 'center', paddingVertical: space.xxl + space.lg, gap: space.md },
  loadingText: { fontSize: 15 },
  webPickerBox: { paddingBottom: space.sm },
  webHint: { fontSize: 12 },
  permBox: { paddingBottom: space.sm, gap: space.md },
  cameraContainer: { height: 340, borderRadius: radius.lg, overflow: 'hidden', position: 'relative' },
  camera: { flex: 1 },
  captureBtn: { position: 'absolute', bottom: 16, alignSelf: 'center' },
  captureRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff' },
  resultsList: { maxHeight: 320, marginBottom: space.md },
  resultItem: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md + 2,
    marginBottom: space.sm,
  },
  resultName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  resultMacros: { fontSize: 13, marginBottom: 2 },
  resultMeal: { fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', gap: space.md },
});
