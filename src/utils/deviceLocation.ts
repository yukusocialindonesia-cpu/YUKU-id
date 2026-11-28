import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

export interface DeviceLocation {
  latitude: number;
  longitude: number;
}

/** Request native location permission and read the device position. */
export async function getDeviceLocation(): Promise<DeviceLocation> {
  if (Capacitor.isNativePlatform()) {
    let permission = await Geolocation.checkPermissions();
    if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
      permission = await Geolocation.requestPermissions();
    }
    if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
      throw new Error('Izin lokasi belum diberikan. Buka Pengaturan HP > Aplikasi > YUKU > Izin > Lokasi, lalu izinkan saat aplikasi digunakan.');
    }
  }

  try {
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      maximumAge: 60_000,
      timeout: 15_000,
    });
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch (error: any) {
    const message = String(error?.message || '').toLowerCase();
    if (message.includes('permission')) {
      throw new Error('Izin lokasi ditolak. Aktifkan izin Lokasi untuk YUKU melalui Pengaturan HP.');
    }
    if (message.includes('timeout')) {
      throw new Error('Lokasi belum ditemukan. Aktifkan GPS dan coba lagi di area terbuka.');
    }
    throw new Error(error?.message || 'Lokasi tidak berhasil didapatkan. Periksa GPS dan izin lokasi perangkat.');
  }
}
