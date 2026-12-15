import { Image } from 'expo-image';
import { useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Category, Report } from '@/api/client';
import { useAuth } from '@/auth/auth-context';
import { CategoryPicker } from '@/components/category-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryLabel } from '@/report/categories';
import { captureLocation, GOOD_ACCURACY_M, type LocationResult } from '@/report/location';
import { preparePhoto, requestCameraPermission, takePhoto, type PreparedPhoto } from '@/report/photo';
import {
  emptyProgress,
  submitErrorMessage,
  submitReport,
  type SubmitProgress,
  type SubmitStep,
} from '@/report/submit';

/** Same limit as CreateReportRequest.description in the contract. */
const MAX_DESCRIPTION = 2000;

type Phase =
  | { kind: 'start'; camera: 'unknown' | 'denied' | 'blocked' }
  | { kind: 'preparing' } // compressing the photo
  | { kind: 'form' }
  | { kind: 'sending'; step: SubmitStep; fraction: number }
  | { kind: 'failed'; message: string; sessionExpired: boolean }
  | { kind: 'done'; report: Report };

type LocationState = { kind: 'idle' } | { kind: 'loading' } | LocationResult;

const STEP_LABELS: Record<SubmitStep, string> = {
  creating: 'Creating the report…',
  uploading: 'Sending the photo…',
  completing: 'Finishing…',
};

/** Overall progress bar: creating 0–10 %, uploading 10–90 %, completing 90–100 %. */
function overallFraction(step: SubmitStep, fraction: number): number {
  if (step === 'creating') return 0.1 * fraction;
  if (step === 'uploading') return 0.1 + 0.8 * fraction;
  return 0.9 + 0.1 * fraction;
}

export default function ReportScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();

  const [phase, setPhase] = useState<Phase>({ kind: 'start', camera: 'unknown' });
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [location, setLocation] = useState<LocationState>({ kind: 'idle' });
  const [category, setCategory] = useState<Category | null>(null);
  const [description, setDescription] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);

  // What the server already has for this report, so "Try again" does not create it twice.
  const progress = useRef<SubmitProgress>(emptyProgress());

  const busy = phase.kind === 'sending' || phase.kind === 'preparing';

  /**
   * Called when the citizen edits the report after a failed attempt. A report already created
   * on the server has the old values, so the next attempt creates a fresh one.
   * (The old one never had its photo completed, so it never becomes public.)
   */
  function draftChanged() {
    if (progress.current.report) {
      progress.current = emptyProgress();
    }
    if (phase.kind === 'failed') setPhase({ kind: 'form' });
  }

  function changeCategory(value: Category) {
    setCategory(value);
    draftChanged();
  }

  function changeDescription(value: string) {
    setDescription(value);
    draftChanged();
  }

  async function updateLocation() {
    draftChanged();
    await readLocation();
  }

  async function readLocation() {
    setLocation({ kind: 'loading' });
    setLocation(await captureLocation());
  }

  async function openCamera() {
    setPhotoError(null);
    const permission = await requestCameraPermission();
    if (permission !== 'granted') {
      setPhase({ kind: 'start', camera: permission });
      return;
    }

    const asset = await takePhoto();
    if (!asset) {
      // Closed the camera without a photo: stay where we were.
      setPhase(photo ? { kind: 'form' } : { kind: 'start', camera: 'unknown' });
      return;
    }

    setPhase({ kind: 'preparing' });
    // The photo changed, so anything already sent to the server is for the old photo.
    progress.current = emptyProgress();
    // Read the GPS at the same time as the photo is compressed.
    const locationPromise = readLocation();
    try {
      setPhoto(await preparePhoto(asset));
    } catch {
      setPhoto(null);
      setPhotoError('This photo could not be prepared. Please take it again.');
    }
    await locationPromise;
    setPhase({ kind: 'form' });
  }

  async function send() {
    if (!photo || location.kind !== 'ok' || !category) return;
    setPhase({ kind: 'sending', step: 'creating', fraction: 0 });
    try {
      const report = await submitReport(
        { photo, location: location.location, category, description },
        progress.current,
        (step, fraction) => setPhase({ kind: 'sending', step, fraction })
      );
      setPhase({ kind: 'done', report });
    } catch (error) {
      setPhase({ kind: 'failed', ...submitErrorMessage(error) });
    }
  }

  function startOver() {
    progress.current = emptyProgress();
    setPhoto(null);
    setLocation({ kind: 'idle' });
    setCategory(null);
    setDescription('');
    setPhotoError(null);
    setPhase({ kind: 'start', camera: 'unknown' });
  }

  // ---------- Screens ----------

  if (phase.kind === 'start') {
    return (
      <Screen>
        <ThemedText type="subtitle">Report a problem</ThemedText>
        <ThemedText themeColor="textSecondary">
          Take a photo of a pothole, trash, graffiti or a broken light. We send it with the place
          where you are, so the city can find it.
        </ThemedText>

        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">SWAFY will ask for:</ThemedText>
          <ThemedText type="small">
            📷 Camera: to take the photo of the problem. Only the photo you take is used.
          </ThemedText>
          <ThemedText type="small">
            📍 Location, only while the app is open: to place your report on the map.
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Your photo is checked before anyone else can see it.
          </ThemedText>
        </View>

        {phase.camera === 'denied' && (
          <ThemedText type="small" style={styles.error}>
            SWAFY needs the camera to take the photo of the problem. Tap the button again and choose
            “Allow”.
          </ThemedText>
        )}
        {phase.camera === 'blocked' && (
          <>
            <ThemedText type="small" style={styles.error}>
              The camera is blocked for SWAFY. Open the settings, go to Permissions and allow the camera.
            </ThemedText>
            <SecondaryButton label="Open settings" onPress={() => Linking.openSettings()} />
          </>
        )}

        <PrimaryButton label="Take a photo" onPress={openCamera} />
      </Screen>
    );
  }

  if (phase.kind === 'preparing') {
    return (
      <Screen center>
        <ActivityIndicator size="large" />
        <ThemedText themeColor="textSecondary">Preparing the photo and finding your location…</ThemedText>
      </Screen>
    );
  }

  if (phase.kind === 'done') {
    return (
      <Screen center>
        <ThemedText type="subtitle" style={styles.centerText}>
          Thank you!
        </ThemedText>
        <ThemedText style={styles.centerText}>
          Your {categoryLabel(phase.report.category).toLowerCase()} report was sent.
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.centerText}>
          We are checking the photo now. Once it is approved, your report appears on the map.
        </ThemedText>
        <PrimaryButton label="Report another problem" onPress={startOver} />
      </Screen>
    );
  }

  // form, sending and failed share the same screen.
  const canSend = photo !== null && location.kind === 'ok' && category !== null && !busy;

  return (
    <Screen>
      <ThemedText type="subtitle">New report</ThemedText>

      {/* Photo preview and retake */}
      {photo ? (
        <Image
          source={{ uri: photo.uri }}
          style={[styles.preview, { aspectRatio: photo.width / photo.height }]}
          contentFit="cover"
          accessibilityLabel="Photo of the problem"
        />
      ) : (
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" style={styles.error}>
            {photoError ?? 'No photo yet.'}
          </ThemedText>
        </View>
      )}
      <SecondaryButton label={photo ? 'Retake photo' : 'Take a photo'} onPress={openCamera} disabled={busy} />

      {/* Location */}
      <Section title="Location">
        <LocationInfo state={location} onRetry={updateLocation} disabled={busy} />
      </Section>

      {/* Category */}
      <Section title="What is the problem?">
        <CategoryPicker value={category} onChange={changeCategory} disabled={busy} />
      </Section>

      {/* Description */}
      <Section title="Description (optional)">
        <TextInput
          style={[
            styles.input,
            { backgroundColor: theme.backgroundElement, color: theme.text, borderColor: theme.backgroundSelected },
          ]}
          placeholder="For example: deep hole next to the bus stop"
          placeholderTextColor={theme.textSecondary}
          value={description}
          onChangeText={changeDescription}
          maxLength={MAX_DESCRIPTION}
          multiline
          editable={!busy}
        />
        <ThemedText type="small" themeColor="textSecondary" style={styles.counter}>
          {description.length} / {MAX_DESCRIPTION}
        </ThemedText>
      </Section>

      {/* Sending, error, send button */}
      {phase.kind === 'sending' && (
        <View style={styles.progressBlock}>
          <ThemedText type="small">{STEP_LABELS[phase.step]}</ThemedText>
          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundSelected }]}>
            <View
              style={[styles.progressFill, { width: `${Math.round(overallFraction(phase.step, phase.fraction) * 100)}%` }]}
            />
          </View>
        </View>
      )}

      {phase.kind === 'failed' && (
        <ThemedText type="small" style={styles.error}>
          {phase.message}
        </ThemedText>
      )}

      {phase.kind === 'failed' && phase.sessionExpired ? (
        <PrimaryButton label="Log in again" onPress={signOut} />
      ) : (
        <PrimaryButton
          label={phase.kind === 'failed' ? 'Try again' : 'Send report'}
          onPress={send}
          disabled={!canSend}
          loading={phase.kind === 'sending'}
        />
      )}
      {!canSend && !busy && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          {missingHint(photo, location, category)}
        </ThemedText>
      )}
      <SecondaryButton label="Cancel" onPress={startOver} disabled={busy} />
    </Screen>
  );
}

/** Tells the citizen what is still missing before they can send. */
function missingHint(photo: PreparedPhoto | null, location: LocationState, category: Category | null): string {
  if (!photo) return 'Take a photo first.';
  if (location.kind === 'loading') return 'Waiting for your location…';
  if (location.kind !== 'ok') return 'Your location is needed to send the report.';
  if (!category) return 'Choose what the problem is.';
  return '';
}

// ---------- Small building blocks ----------

function LocationInfo({
  state,
  onRetry,
  disabled,
}: {
  state: LocationState;
  onRetry: () => void;
  disabled: boolean;
}) {
  switch (state.kind) {
    case 'idle':
    case 'loading':
      return (
        <View style={styles.inline}>
          <ActivityIndicator />
          <ThemedText type="small" themeColor="textSecondary">
            Finding your location…
          </ThemedText>
        </View>
      );
    case 'ok': {
      const { latitude, longitude, accuracy } = state.location;
      const rounded = accuracy === null ? null : Math.round(accuracy);
      return (
        <>
          <ThemedText type="small">
            {latitude.toFixed(5)}, {longitude.toFixed(5)}
            {rounded !== null && `  (± ${rounded} m)`}
          </ThemedText>
          {rounded !== null && rounded > GOOD_ACCURACY_M && (
            <ThemedText type="small" themeColor="textSecondary">
              The location is not very precise. Go outside or wait a few seconds, then update it.
            </ThemedText>
          )}
          <SecondaryButton label="Update location" onPress={onRetry} disabled={disabled} />
        </>
      );
    }
    case 'denied':
      return (
        <>
          <ThemedText type="small" style={styles.error}>
            SWAFY needs your location to put the report on the map. Tap below and choose “Allow”.
          </ThemedText>
          <SecondaryButton label="Allow location" onPress={onRetry} disabled={disabled} />
        </>
      );
    case 'blocked':
      return (
        <>
          <ThemedText type="small" style={styles.error}>
            Location is blocked for SWAFY. Open the settings, go to Permissions and allow location.
          </ThemedText>
          <SecondaryButton label="Open settings" onPress={() => Linking.openSettings()} />
          <SecondaryButton label="I allowed it, try again" onPress={onRetry} disabled={disabled} />
        </>
      );
    case 'off':
      return (
        <>
          <ThemedText type="small" style={styles.error}>
            Location (GPS) is switched off on your phone. Turn it on, then try again.
          </ThemedText>
          <SecondaryButton label="Try again" onPress={onRetry} disabled={disabled} />
        </>
      );
    case 'failed':
      return (
        <>
          <ThemedText type="small" style={styles.error}>
            Your location could not be found. Try again, ideally outside.
          </ThemedText>
          <SecondaryButton label="Try again" onPress={onRetry} disabled={disabled} />
        </>
      );
  }
}

function Screen({ children, center }: { children: ReactNode; center?: boolean }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[styles.content, center && styles.contentCenter]}
            keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {children}
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, (pressed || disabled || loading) && styles.dimmed]}>
      {loading ? <ActivityIndicator color="#FFFFFF" /> : <ThemedText style={styles.buttonText}>{label}</ThemedText>}
    </Pressable>
  );
}

function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button">
      {({ pressed }) => (
        <ThemedText type="linkPrimary" style={[styles.centerText, (pressed || disabled) && styles.dimmed]}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    gap: Spacing.three,
    padding: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  contentCenter: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.two,
  },
  section: {
    gap: Spacing.two,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  preview: {
    width: '100%',
    maxHeight: 360,
    borderRadius: Spacing.two,
  },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    fontSize: 16,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  counter: {
    textAlign: 'right',
  },
  progressBlock: {
    gap: Spacing.two,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#208AEF',
  },
  error: {
    color: '#E5484D',
  },
  button: {
    backgroundColor: '#208AEF',
    borderRadius: Spacing.two,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  dimmed: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: 700,
  },
  centerText: {
    textAlign: 'center',
  },
});
