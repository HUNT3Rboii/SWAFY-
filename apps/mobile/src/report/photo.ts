import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { PhotoContentType } from '@/api/client';

/** The API refuses photos above 10 MB (10 485 760 bytes) with 413. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Longest side after resizing. Enough to see a pothole, small enough to upload fast. */
const MAX_SIDE_PX = 1600;

/** JPEG qualities tried in order until the file is small enough. */
const QUALITIES = [0.7, 0.5, 0.3];

/** A photo ready to upload: compressed JPEG on the phone, with its exact size. */
export type PreparedPhoto = {
  uri: string;
  width: number;
  height: number;
  filename: string;
  contentType: PhotoContentType;
  sizeBytes: number;
};

export type CameraPermission = 'granted' | 'denied' | 'blocked';

/**
 * Asks for the camera. "blocked" means Android/iOS will not show the dialog again:
 * the citizen must allow it in the phone settings.
 */
export async function requestCameraPermission(): Promise<CameraPermission> {
  const result = await ImagePicker.requestCameraPermissionsAsync();
  if (result.granted) return 'granted';
  return result.canAskAgain ? 'denied' : 'blocked';
}

/** Opens the phone camera. Returns null if the citizen closes it without a photo. */
export async function takePhoto(): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1, // we compress ourselves below, so we know the final size
    allowsEditing: false,
    exif: false,
  });
  if (result.canceled || result.assets.length === 0) return null;
  return result.assets[0];
}

/**
 * Resizes the photo (longest side 1600 px) and saves it as JPEG,
 * lowering the quality until it is under 10 MB.
 */
export async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > MAX_SIDE_PX) {
    context.resize(asset.width >= asset.height ? { width: MAX_SIDE_PX } : { height: MAX_SIDE_PX });
  }
  const image = await context.renderAsync();

  try {
    for (const quality of QUALITIES) {
      const saved = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
      const sizeBytes = new File(saved.uri).size;
      if (sizeBytes > 0 && sizeBytes <= MAX_PHOTO_BYTES) {
        return {
          uri: saved.uri,
          width: saved.width,
          height: saved.height,
          filename: `report-${Date.now()}.jpg`,
          contentType: 'image/jpeg',
          sizeBytes,
        };
      }
    }
  } finally {
    image.release();
    context.release();
  }

  throw new Error('PHOTO_TOO_LARGE');
}
