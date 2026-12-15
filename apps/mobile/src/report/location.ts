import * as Location from 'expo-location';

/** Where the photo was taken. accuracy = radius in metres (68% chance the real spot is inside). */
export type CapturedLocation = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

/** Above this radius, the screen suggests refreshing the location. */
export const GOOD_ACCURACY_M = 50;

export type LocationResult =
  | { kind: 'ok'; location: CapturedLocation }
  | { kind: 'denied' } // the citizen said no, we can ask again
  | { kind: 'blocked' } // must be allowed in the phone settings
  | { kind: 'off' } // GPS / location services are switched off
  | { kind: 'failed' };

/** Asks for the location permission (only while the app is open) and reads the GPS once. */
export async function captureLocation(): Promise<LocationResult> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    return { kind: permission.canAskAgain ? 'denied' : 'blocked' };
  }

  if (!(await Location.hasServicesEnabledAsync())) {
    return { kind: 'off' };
  }

  try {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      kind: 'ok',
      location: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      },
    };
  } catch {
    return { kind: 'failed' };
  }
}
