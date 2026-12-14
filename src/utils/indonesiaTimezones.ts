import { INDONESIA_REGENCY_CITIES } from './indonesiaRegencies';

// Canonical 514 kabupaten/kota list is grouped by province in indonesiaRegencies.ts.
// Keep this mapping aligned with the source list; unknown city values fail closed.
const WITA_CITIES = new Set<string>([
  "Kabupaten Jembrana",
  "Kabupaten Tabanan",
  "Kabupaten Badung",
  "Kabupaten Gianyar",
  "Kabupaten Klungkung",
  "Kabupaten Bangli",
  "Kabupaten Karangasem",
  "Kabupaten Buleleng",
  "Kota Denpasar",
  "Kabupaten Lombok Barat",
  "Kabupaten Lombok Tengah",
  "Kabupaten Lombok Timur",
  "Kabupaten Sumbawa",
  "Kabupaten Dompu",
  "Kabupaten Bima",
  "Kabupaten Sumbawa Barat",
  "Kabupaten Lombok Utara",
  "Kota Mataram",
  "Kota Bima",
  "Kabupaten Kupang",
  "Kabupaten Timor Tengah Selatan",
  "Kabupaten Timor Tengah Utara",
  "Kabupaten Belu",
  "Kabupaten Alor",
  "Kabupaten Flores Timur",
  "Kabupaten Sikka",
  "Kabupaten Ende",
  "Kabupaten Ngada",
  "Kabupaten Manggarai",
  "Kabupaten Sumba Timur",
  "Kabupaten Sumba Barat",
  "Kabupaten Lembata",
  "Kabupaten Rote Ndao",
  "Kabupaten Manggarai Barat",
  "Kabupaten Nagekeo",
  "Kabupaten Sumba Tengah",
  "Kabupaten Sumba Barat Daya",
  "Kabupaten Manggarai Timur",
  "Kabupaten Sabu Raijua",
  "Kabupaten Malaka",
  "Kota Kupang",
  "Kabupaten Sambas",
  "Kabupaten Mempawah",
  "Kabupaten Sanggau",
  "Kabupaten Ketapang",
  "Kabupaten Sintang",
  "Kabupaten Kapuas Hulu",
  "Kabupaten Bengkayang",
  "Kabupaten Landak",
  "Kabupaten Sekadau",
  "Kabupaten Melawi",
  "Kabupaten Kayong Utara",
  "Kabupaten Kubu Raya",
  "Kota Pontianak",
  "Kota Singkawang",
  "Kabupaten Kotawaringin Barat",
  "Kabupaten Kotawaringin Timur",
  "Kabupaten Kapuas",
  "Kabupaten Barito Selatan",
  "Kabupaten Barito Utara",
  "Kabupaten Katingan",
  "Kabupaten Seruyan",
  "Kabupaten Sukamara",
  "Kabupaten Lamandau",
  "Kabupaten Gunung Mas",
  "Kabupaten Pulang Pisau",
  "Kabupaten Murung Raya",
  "Kabupaten Barito Timur",
  "Kota Palangkaraya",
  "Kabupaten Tanah Laut",
  "Kabupaten Kotabaru",
  "Kabupaten Banjar",
  "Kabupaten Barito Kuala",
  "Kabupaten Tapin",
  "Kabupaten Hulu Sungai Selatan",
  "Kabupaten Hulu Sungai Tengah",
  "Kabupaten Hulu Sungai Utara",
  "Kabupaten Tabalong",
  "Kabupaten Tanah Bumbu",
  "Kabupaten Balangan",
  "Kota Banjarmasin",
  "Kota Banjarbaru",
  "Kabupaten Paser",
  "Kabupaten Kutai Kartanegara",
  "Kabupaten Berau",
  "Kabupaten Kutai Barat",
  "Kabupaten Kutai Timur",
  "Kabupaten Penajam Paser Utara",
  "Kabupaten Mahakam Ulu",
  "Kota Balikpapan",
  "Kota Samarinda",
  "Kota Bontang",
  "Kabupaten Bulungan",
  "Kabupaten Malinau",
  "Kabupaten Nunukan",
  "Kabupaten Tana Tidung",
  "Kota Tarakan",
  "Kabupaten Bolaang Mongondow",
  "Kabupaten Minahasa",
  "Kabupaten Kepulauan Sangihe",
  "Kabupaten Kepulauan Talaud",
  "Kabupaten Minahasa Selatan",
  "Kabupaten Minahasa Utara",
  "Kabupaten Minahasa Tenggara",
  "Kabupaten Bolaang Mongondow Utara",
  "Kabupaten Kep. Siau Tagulandang Biaro",
  "Kabupaten Bolaang Mongondow Timur",
  "Kabupaten Bolaang Mongondow Selatan",
  "Kota Manado",
  "Kota Bitung",
  "Kota Tomohon",
  "Kota Kotamobagu",
  "Kabupaten Banggai",
  "Kabupaten Poso",
  "Kabupaten Donggala",
  "Kabupaten Toli-Toli",
  "Kabupaten Buol",
  "Kabupaten Morowali",
  "Kabupaten Banggai Kepulauan",
  "Kabupaten Parigi Moutong",
  "Kabupaten Tojo Una Una",
  "Kabupaten Sigi",
  "Kabupaten Banggai Laut",
  "Kabupaten Morowali Utara",
  "Kota Palu",
  "Kabupaten Kepulauan Selayar",
  "Kabupaten Bulukumba",
  "Kabupaten Bantaeng",
  "Kabupaten Jeneponto",
  "Kabupaten Takalar",
  "Kabupaten Gowa",
  "Kabupaten Sinjai",
  "Kabupaten Bone",
  "Kabupaten Maros",
  "Kabupaten Pangkajene dan Kepulauan",
  "Kabupaten Barru",
  "Kabupaten Soppeng",
  "Kabupaten Wajo",
  "Kabupaten Sidenreng Rappang",
  "Kabupaten Pinrang",
  "Kabupaten Enrekang",
  "Kabupaten Luwu",
  "Kabupaten Tana Toraja",
  "Kabupaten Luwu Utara",
  "Kabupaten Luwu Timur",
  "Kabupaten Toraja Utara",
  "Kota Makassar",
  "Kota Parepare",
  "Kota Palopo",
  "Kabupaten Kolaka",
  "Kabupaten Konawe",
  "Kabupaten Muna",
  "Kabupaten Buton",
  "Kabupaten Konawe Selatan",
  "Kabupaten Bombana",
  "Kabupaten Wakatobi",
  "Kabupaten Kolaka Utara",
  "Kabupaten Konawe Utara",
  "Kabupaten Buton Utara",
  "Kabupaten Kolaka Timur",
  "Kabupaten Konawe Kepulauan",
  "Kabupaten Muna Barat",
  "Kabupaten Buton Tengah",
  "Kabupaten Buton Selatan",
  "Kota Kendari",
  "Kota Bau Bau",
  "Kabupaten Gorontalo",
  "Kabupaten Boalemo",
  "Kabupaten Bone Bolango",
  "Kabupaten Pohuwato",
  "Kabupaten Gorontalo Utara",
  "Kota Gorontalo",
  "Kabupaten Pasangkayu",
  "Kabupaten Mamuju",
  "Kabupaten Mamasa",
  "Kabupaten Polewali Mandar",
  "Kabupaten Majene",
  "Kabupaten Mamuju Tengah"
]);
const WIT_CITIES = new Set<string>([
  "Kabupaten Maluku Tengah",
  "Kabupaten Maluku Tenggara",
  "Kabupaten Kepulauan Tanimbar",
  "Kabupaten Buru",
  "Kabupaten Seram Bagian Timur",
  "Kabupaten Seram Bagian Barat",
  "Kabupaten Kepulauan Aru",
  "Kabupaten Maluku Barat Daya",
  "Kabupaten Buru Selatan",
  "Kota Ambon",
  "Kota Tual",
  "Kabupaten Halmahera Barat",
  "Kabupaten Halmahera Tengah",
  "Kabupaten Halmahera Utara",
  "Kabupaten Halmahera Selatan",
  "Kabupaten Kepulauan Sula",
  "Kabupaten Halmahera Timur",
  "Kabupaten Pulau Morotai",
  "Kabupaten Pulau Taliabu",
  "Kota Ternate",
  "Kota Tidore Kepulauan",
  "Kabupaten Jayapura",
  "Kabupaten Kepulauan Yapen",
  "Kabupaten Biak Numfor",
  "Kabupaten Sarmi",
  "Kabupaten Keerom",
  "Kabupaten Waropen",
  "Kabupaten Supiori",
  "Kabupaten Mamberamo Raya",
  "Kota Jayapura",
  "Kabupaten Manokwari",
  "Kabupaten Fak Fak",
  "Kabupaten Teluk Bintuni",
  "Kabupaten Teluk Wondama",
  "Kabupaten Kaimana",
  "Kabupaten Manokwari Selatan",
  "Kabupaten Pegunungan Arfak",
  "Kabupaten Merauke",
  "Kabupaten Boven Digoel",
  "Kabupaten Mappi",
  "Kabupaten Asmat",
  "Kabupaten Nabire",
  "Kabupaten Puncak Jaya",
  "Kabupaten Paniai",
  "Kabupaten Mimika",
  "Kabupaten Puncak",
  "Kabupaten Dogiyai",
  "Kabupaten Intan Jaya",
  "Kabupaten Deiyai",
  "Kabupaten Jayawijaya",
  "Kabupaten Pegunungan Bintang",
  "Kabupaten Yahukimo",
  "Kabupaten Tolikara",
  "Kabupaten Mamberamo Tengah",
  "Kabupaten Yalimo",
  "Kabupaten Lanny Jaya",
  "Kabupaten Nduga",
  "Kabupaten Sorong",
  "Kabupaten Sorong Selatan",
  "Kabupaten Raja Ampat",
  "Kabupaten Tambrauw",
  "Kabupaten Maybrat",
  "Kota Sorong"
]);

export type IndonesiaTimezone = 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';
export type IndonesiaTimeLabel = 'WIB' | 'WITA' | 'WIT';

export function getIndonesiaTimezone(city?: string | null): IndonesiaTimezone | null {
  const value = city?.trim() ?? '';
  if (WITA_CITIES.has(value)) return 'Asia/Makassar';
  if (WIT_CITIES.has(value)) return 'Asia/Jayapura';
  if (INDONESIA_REGENCY_CITIES.includes(value)) return 'Asia/Jakarta';
  return null;
}

export function getIndonesiaTimeLabel(city?: string | null): IndonesiaTimeLabel | null {
  const timezone = getIndonesiaTimezone(city);
  return timezone === 'Asia/Makassar' ? 'WITA' : timezone === 'Asia/Jayapura' ? 'WIT' : timezone === 'Asia/Jakarta' ? 'WIB' : null;
}

function getZonedParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { year: values.year, month: values.month, day: values.day, hour: values.hour, minute: values.minute };
}

export function getZonedDateString(date: Date, timezone: string): string {
  const p = getZonedParts(date, timezone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function getZonedMinutes(date: Date, timezone: string): number {
  const p = getZonedParts(date, timezone);
  return Number(p.hour) * 60 + Number(p.minute);
}

export function getDateStringDayOfWeek(dateString: string): number {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return Number.NaN;
  return date.getUTCDay();
}

/** Convert a Talent-local wall-clock date/time into an absolute UTC instant. */
export function zonedDateTimeToIso(dateString: string, timeString: string, timezone: string): string {
  const [year, month, day] = dateString.split('-').map(Number);
  const [hour, minute] = timeString.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) throw new Error('Tanggal atau jam tidak valid.');
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = targetUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const p = getZonedParts(new Date(candidate), timezone);
    const representedUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
    const correction = targetUtc - representedUtc;
    candidate += correction;
    if (correction === 0) break;
  }
  const result = new Date(candidate);
  if (Number.isNaN(result.getTime())) throw new Error('Tanggal atau jam tidak valid.');
  return result.toISOString();
}


/** Format an absolute booking instant in the Talent service location timezone. */
export function formatZonedDateTime(value: string | Date, timezone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : '';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date);
}
