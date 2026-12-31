import { userPrefs } from '@/modules/userPrefs'

/** One or two cities whose time stands under the clock. Chosen in Settings → Home screen; `name` is what is saved, so never rename one. */
export const MAX_CITIES = 2

const LIST = `Abu Dhabi, UAE=Asia/Dubai|Accra, Ghana=Africa/Accra|Addis Ababa, Ethiopia=Africa/Addis_Ababa|Adelaide, Australia=Australia/Adelaide|Almaty, Kazakhstan=Asia/Almaty|Amman, Jordan=Asia/Amman
Amsterdam, Netherlands=Europe/Amsterdam|Anchorage, USA=America/Anchorage|Athens, Greece=Europe/Athens|Atlanta, USA=America/New_York|Auckland, New Zealand=Pacific/Auckland|Austin, USA=America/Chicago
Baghdad, Iraq=Asia/Baghdad|Baku, Azerbaijan=Asia/Baku|Bangkok, Thailand=Asia/Bangkok|Barcelona, Spain=Europe/Madrid|Beijing, China=Asia/Shanghai|Beirut, Lebanon=Asia/Beirut|Belgrade, Serbia=Europe/Belgrade
Bengaluru, India=Asia/Kolkata|Berlin, Germany=Europe/Berlin|Bogotá, Colombia=America/Bogota|Boston, USA=America/New_York|Brisbane, Australia=Australia/Brisbane|Brussels, Belgium=Europe/Brussels
Bucharest, Romania=Europe/Bucharest|Budapest, Hungary=Europe/Budapest|Buenos Aires, Argentina=America/Argentina/Buenos_Aires|Cairo, Egypt=Africa/Cairo|Calgary, Canada=America/Edmonton
Cape Town, South Africa=Africa/Johannesburg|Caracas, Venezuela=America/Caracas|Casablanca, Morocco=Africa/Casablanca|Chennai, India=Asia/Kolkata|Chicago, USA=America/Chicago|Colombo, Sri Lanka=Asia/Colombo
Copenhagen, Denmark=Europe/Copenhagen|Dallas, USA=America/Chicago|Delhi, India=Asia/Kolkata|Denver, USA=America/Denver|Dhaka, Bangladesh=Asia/Dhaka|Doha, Qatar=Asia/Qatar|Dubai, UAE=Asia/Dubai
Dublin, Ireland=Europe/Dublin|Frankfurt, Germany=Europe/Berlin|Geneva, Switzerland=Europe/Zurich|Halifax, Canada=America/Halifax|Hanoi, Vietnam=Asia/Bangkok|Harare, Zimbabwe=Africa/Harare
Havana, Cuba=America/Havana|Helsinki, Finland=Europe/Helsinki|Ho Chi Minh City, Vietnam=Asia/Ho_Chi_Minh|Hong Kong=Asia/Hong_Kong|Honolulu, USA=Pacific/Honolulu|Houston, USA=America/Chicago
Islamabad, Pakistan=Asia/Karachi|Istanbul, Türkiye=Europe/Istanbul|Jakarta, Indonesia=Asia/Jakarta|Jerusalem=Asia/Jerusalem|Johannesburg, South Africa=Africa/Johannesburg|Kabul, Afghanistan=Asia/Kabul
Karachi, Pakistan=Asia/Karachi|Kathmandu, Nepal=Asia/Kathmandu|Kolkata, India=Asia/Kolkata|Kuala Lumpur, Malaysia=Asia/Kuala_Lumpur|Kuwait City, Kuwait=Asia/Kuwait|Kyiv, Ukraine=Europe/Kiev
Lagos, Nigeria=Africa/Lagos|Lahore, Pakistan=Asia/Karachi|Lima, Peru=America/Lima|Lisbon, Portugal=Europe/Lisbon|London, UK=Europe/London|Los Angeles, USA=America/Los_Angeles|Luxembourg=Europe/Luxembourg
Madrid, Spain=Europe/Madrid|Manila, Philippines=Asia/Manila|Melbourne, Australia=Australia/Melbourne|Mexico City, Mexico=America/Mexico_City|Miami, USA=America/New_York|Milan, Italy=Europe/Rome
Montevideo, Uruguay=America/Montevideo|Montreal, Canada=America/Toronto|Moscow, Russia=Europe/Moscow|Mumbai, India=Asia/Kolkata|Munich, Germany=Europe/Berlin|Muscat, Oman=Asia/Muscat|Nairobi, Kenya=Africa/Nairobi
New York, USA=America/New_York|Osaka, Japan=Asia/Tokyo|Oslo, Norway=Europe/Oslo|Panama City, Panama=America/Panama|Paris, France=Europe/Paris|Perth, Australia=Australia/Perth|Phoenix, USA=America/Phoenix
Prague, Czechia=Europe/Prague|Reykjavík, Iceland=Atlantic/Reykjavik|Riga, Latvia=Europe/Riga|Rio de Janeiro, Brazil=America/Sao_Paulo|Riyadh, Saudi Arabia=Asia/Riyadh|Rome, Italy=Europe/Rome
San Francisco, USA=America/Los_Angeles|San José, Costa Rica=America/Costa_Rica|Santiago, Chile=America/Santiago|São Paulo, Brazil=America/Sao_Paulo|Seattle, USA=America/Los_Angeles|Seoul, South Korea=Asia/Seoul
Shanghai, China=Asia/Shanghai|Singapore=Asia/Singapore|Sofia, Bulgaria=Europe/Sofia|St. John’s, Canada=America/St_Johns|Stockholm, Sweden=Europe/Stockholm|Sydney, Australia=Australia/Sydney|Taipei, Taiwan=Asia/Taipei
Tallinn, Estonia=Europe/Tallinn|Tashkent, Uzbekistan=Asia/Tashkent|Tbilisi, Georgia=Asia/Tbilisi|Tehran, Iran=Asia/Tehran|Tel Aviv, Israel=Asia/Jerusalem|Tokyo, Japan=Asia/Tokyo|Toronto, Canada=America/Toronto
Tunis, Tunisia=Africa/Tunis|Vancouver, Canada=America/Vancouver|Vienna, Austria=Europe/Vienna|Vilnius, Lithuania=Europe/Vilnius|Warsaw, Poland=Europe/Warsaw|Washington DC, USA=America/New_York
Yangon, Myanmar=Asia/Yangon|Yerevan, Armenia=Asia/Yerevan|Zagreb, Croatia=Europe/Zagreb|Zurich, Switzerland=Europe/Zurich`

export interface City { name: string; label: string; zone: string }
export const CITIES: City[] = LIST.split(/[|\n]/).map(x => { const [label, zone] = x.split('='); return { label, zone, name: label.split(', ')[0] } })

export interface CityTime { name: string; time: string; day: '' | 'tomorrow' | 'yesterday' }

const readers = new Map<string, Intl.DateTimeFormat>()
const DAY = 86_400_000

/** Hour, minute and date in a time zone. Chrome knows the zones and their summer time. */
function read(zone: string, now: Date): Record<string, number> {
  let f = readers.get(zone)
  if (!f) readers.set(zone, f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
  return Object.fromEntries(f.formatToParts(now).map(p => [p.type, Number(p.value)]))
}

/** The saved choice, one entry per place, '' = none. */
export const chosenCities = (): string[] => {
  const saved: unknown = userPrefs.get().worldClocks
  return Array.from({ length: MAX_CITIES }, (_, i) => (Array.isArray(saved) && typeof saved[i] === 'string' ? saved[i] : ''))
}

export function cityTime(city: City, now: Date): CityTime {
  const t = read(city.zone, now), mm = String(t.minute).padStart(2, '0')
  const days = Math.round((Date.UTC(t.year, t.month - 1, t.day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY)
  return { name: city.name, day: days > 0 ? 'tomorrow' : days < 0 ? 'yesterday' : '',
    time: userPrefs.get().clock24 ? `${String(t.hour).padStart(2, '0')}:${mm}` : `${t.hour % 12 || 12}:${mm} ${t.hour < 12 ? 'AM' : 'PM'}` }      // always with AM or PM: over there it may be night
}

export function cityTimes(now = new Date()): CityTime[] {
  return chosenCities().flatMap(name => {
    const city = CITIES.find(c => c.name === name)
    return city ? [cityTime(city, now)] : []                                   // empty, or from a newer version
  })
}

/** Other words people type for a place. */
const ALSO: Record<string, string> = {
  USA: 'united states of america us', UK: 'united kingdom england great britain', UAE: 'united arab emirates', Czechia: 'czech republic', Türkiye: 'turkey', Netherlands: 'holland',
  Mumbai: 'bombay', Bengaluru: 'bangalore', Kolkata: 'calcutta', Chennai: 'madras', Delhi: 'new delhi', Kyiv: 'kiev', 'Ho Chi Minh City': 'saigon', 'New York': 'nyc', 'Los Angeles': 'la', 'San Francisco': 'sf', Yangon: 'rangoon', Beijing: 'peking',
}
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/ +/g, ' ').trim()
const WORDS = CITIES.map(c => ({ city: c, name: plain(c.name), all: ` ${plain([c.label, ...c.label.split(', ').map(x => ALSO[x] ?? '')].join(' '))}` }))

/** Cities whose name, country or other name has words that start with what was typed; those whose own name starts with it come first. */
export function findCities(typed: string): City[] {
  const q = plain(typed)
  if (!q) return typed.trim() ? [] : CITIES
  const hits = WORDS.filter(w => q.split(' ').every(x => w.all.includes(` ${x}`)))
  return [...hits.filter(w => w.name.startsWith(q)), ...hits.filter(w => !w.name.startsWith(q))].map(w => w.city)
}
