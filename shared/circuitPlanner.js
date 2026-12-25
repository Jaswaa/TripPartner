// Shared deterministic multi-destination circuit planning & feasibility engine.
// NOTE: Travel distance/duration estimates use haversine distance × conservative road
// winding factor and average India road speeds when exact curated route data is absent.
// Budget figures model realistic budget group travel (public sleeper bus/train for long
// hauls, shared rooms, local food). All values are explicitly labelled approximate estimates.

const DESTINATION_ALIAS_ENTRIES = [
  ['bangalore', 'Bengaluru'],
  ['bengaluru', 'Bengaluru'],
  ['madras', 'Chennai'],
  ['chennai', 'Chennai'],
  ['bombay', 'Mumbai'],
  ['mumbai', 'Mumbai'],
  ['calcutta', 'Kolkata'],
  ['kolkata', 'Kolkata'],
  ['cochin', 'Kochi'],
  ['kochi', 'Kochi'],
  ['pondicherry', 'Puducherry'],
  ['puducherry', 'Puducherry'],
  ['mysore', 'Mysuru'],
  ['mysuru', 'Mysuru'],
  ['srirangapatna', 'Srirangapatna'],
  ['srirangapattana', 'Srirangapatna'],
  ['chikkamagaluru', 'Chikmagalur'],
  ['chikmagalur', 'Chikmagalur'],
  ['chikamagalur', 'Chikmagalur'],
  ['kodagu', 'Coorg'],
  ['madikeri', 'Coorg'],
  ['coorg', 'Coorg'],
  ['kushalnagar', 'Kushalnagar'],
  ['bylakuppe', 'Kushalnagar'],
  ['dubare', 'Kushalnagar'],
  ['honnavar', 'Honnavar'],
  ['honavar', 'Honnavar'],
  ['udhagamandalam', 'Ooty'],
  ['udagamandalam', 'Ooty'],
  ['ooty', 'Ooty'],
  ['coonor', 'Coonoor'],
  ['coonoor', 'Coonoor'],
  ['alappuzha', 'Alleppey'],
  ['alleppey', 'Alleppey'],
  ['vizag', 'Visakhapatnam'],
  ['visakhapatnam', 'Visakhapatnam'],
  ['trivandrum', 'Thiruvananthapuram'],
  ['thiruvananthapuram', 'Thiruvananthapuram'],
  ['trichy', 'Tiruchirappalli'],
  ['tiruchirappalli', 'Tiruchirappalli'],
  ['gurgaon', 'Gurugram'],
  ['gurugram', 'Gurugram'],
  ['murdeshwar', 'Murudeshwar'],
  ['murudeshwar', 'Murudeshwar'],
  ['bandipur national park', 'Bandipur'],
  ['bandipur', 'Bandipur'],
  ['rameshwaram', 'Rameswaram'],
  ['rameswaram', 'Rameswaram'],
  ['kanyakumari', 'Kanyakumari'],
  ['kanniyakumari', 'Kanyakumari'],
  ['kodaikanal', 'Kodaikanal'],
  ['munnar', 'Munnar'],
  ['thekkady', 'Thekkady'],
  ['periyar', 'Thekkady'],
  ['varkala', 'Varkala'],
  ['vagamon', 'Vagamon'],
  ['wayanad', 'Wayanad'],
  ['wynaad', 'Wayanad'],
  ['dandeli', 'Dandeli'],
  ['gokarna', 'Gokarna'],
  ['belur', 'Belur and Halebidu'],
  ['halebidu', 'Belur and Halebidu'],
  ['belur and halebidu', 'Belur and Halebidu'],
  ['kanchipuram', 'Kanchipuram'],
  ['mahabalipuram', 'Mahabalipuram'],
  ['mamallapuram', 'Mahabalipuram'],
  ['cherrapunji', 'Cherrapunji'],
  ['sohra', 'Cherrapunji'],
  ['banaras', 'Varanasi'],
  ['kashi', 'Varanasi'],
  ['varanasi', 'Varanasi'],
  ['kaziranga', 'Kaziranga National Park'],
  ['kaziranga national park', 'Kaziranga National Park'],
  ['gir', 'Gir National Park'],
  ['gir national park', 'Gir National Park'],
  ['shimla', 'Shimla'],
  ['manali', 'Manali'],
  ['leh', 'Leh'],
  ['ladakh', 'Leh'],
  ['panaji', 'Panaji'],
  ['panjim', 'Panaji'],
]

const ALIAS_CANONICAL_NAME = new Map(DESTINATION_ALIAS_ENTRIES)

export const normalizeCityDisplayName = (value) => {
  const cleaned = String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  const canonical = getCanonicalDestinationName(cleaned)
  if (canonical && canonical.toLocaleLowerCase('en-IN') !== cleaned.toLocaleLowerCase('en-IN')) {
    return canonical
  }
  return cleaned
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLocaleLowerCase('en-IN')
      if (idx > 0 && ['to', 'and', 'of', 'in'].includes(lower)) return lower
      return word.length > 0 ? word[0].toLocaleUpperCase('en-IN') + word.slice(1) : ''
    })
    .join(' ')
}

export const isGenericAccommodationLocation = (location = '', title = '') => {
  const loc = String(location ?? '').trim().toLocaleLowerCase('en-IN')
  const ttl = String(title ?? '').trim().toLocaleLowerCase('en-IN')
  if (!loc) return true
  if (/^(en route|on the way|overnight return|overnight transit|local stay|budget stay|budget hotel|city centre|town center|town centre|hotel|homestay|accommodation|resort|lodge)$/.test(loc)) {
    return true
  }
  if (/^[a-z\s]{2,24}\s+(hotel|homestay|lodge|resort|guesthouse|stay|accommodation|restaurant|diner|eatery|cafe)$/.test(loc)) {
    return true
  }
  if (/check-in|check in|check-out|check out|checkout|return to hotel|overnight stay/.test(ttl) && /hotel|homestay|stay|lodge|resort|accommodation/.test(loc)) {
    return true
  }
  return false
}

export const normalizeDestinationText = (value) => String(value ?? '')
  .normalize('NFKC')
  .replace(/\s*\([^)]*\)/g, ' ')
  .split(/[,;|]/, 1)[0]
  .toLocaleLowerCase('en-IN')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

export const getCanonicalDestinationName = (value) => {
  const cleaned = String(value ?? '')
    .normalize('NFKC')
    .replace(/\s*\([^)]*\)/g, ' ')
    .split(/[,;|]/, 1)[0]
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''
  const norm = normalizeDestinationText(cleaned)
  return ALIAS_CANONICAL_NAME.get(norm) ?? cleaned
}

export const canonicalDestinationKey = (value) => (
  normalizeDestinationText(getCanonicalDestinationName(value))
)

export const dedupeDestinations = (list = []) => {
  const seen = new Set()
  const unique = []
  const duplicates = []

  for (const raw of Array.isArray(list) ? list : []) {
    const name = getCanonicalDestinationName(raw)
    if (!name) continue
    const key = canonicalDestinationKey(name)
    if (seen.has(key)) {
      duplicates.push(name)
      continue
    }
    seen.add(key)
    unique.push(name)
  }

  return { unique, duplicates }
}

export const formatCircuitDestinationLabel = (destinations = [], maxLength = 120) => {
  const { unique } = dedupeDestinations(destinations)
  if (unique.length === 0) return ''
  const joined = unique.join(' → ')
  if (joined.length <= maxLength) return joined
  const shortJoined = unique.join(' - ')
  return shortJoined.length <= maxLength ? shortJoined : shortJoined.slice(0, maxLength - 1).trimEnd() + '…'
}

export const parseCircuitDestinations = (destinationLabel) => {
  const text = String(destinationLabel ?? '').trim()
  if (!text) return []
  const parts = text.includes('→')
    ? text.split('→')
    : text.includes(' -> ')
      ? text.split(' -> ')
      : [text]
  return dedupeDestinations(parts).unique
}

// Reference coordinates (approximate city/town centres for conservative distance estimation).
export const DESTINATION_GEO = Object.freeze({
  // Major hubs / boarding cities
  chennai: { name: 'Chennai', lat: 13.0827, lng: 80.2707, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },
  bengaluru: { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },
  hyderabad: { name: 'Hyderabad', lat: 17.385, lng: 78.4867, state: 'Telangana', hill: false, minDays: 2, maxDays: 3, tier: 'hub' },
  mumbai: { name: 'Mumbai', lat: 19.076, lng: 72.8777, state: 'Maharashtra', hill: false, minDays: 2, maxDays: 3, tier: 'hub' },
  delhi: { name: 'Delhi', lat: 28.6139, lng: 77.209, state: 'Delhi', hill: false, minDays: 2, maxDays: 3, tier: 'hub' },
  kolkata: { name: 'Kolkata', lat: 22.5726, lng: 88.3639, state: 'West Bengal', hill: false, minDays: 2, maxDays: 3, tier: 'hub' },
  coimbatore: { name: 'Coimbatore', lat: 11.0168, lng: 76.9558, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },
  mangaluru: { name: 'Mangaluru', lat: 12.9141, lng: 74.856, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },
  hubballi: { name: 'Hubballi', lat: 15.3647, lng: 75.124, state: 'Karnataka', hill: false, minDays: 1, maxDays: 1, tier: 'hub' },
  pune: { name: 'Pune', lat: 18.5204, lng: 73.8567, state: 'Maharashtra', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },
  kumbakonam: { name: 'Kumbakonam', lat: 10.9617, lng: 79.3881, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  tiruchirappalli: { name: 'Tiruchirappalli', lat: 10.7905, lng: 78.7047, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'hub' },

  // Karnataka (major + genuine nearby heritage/nature towns)
  chikmagalur: { name: 'Chikmagalur', lat: 13.3161, lng: 75.772, state: 'Karnataka', hill: true, minDays: 1, maxDays: 3, tier: 'major' },
  coorg: { name: 'Coorg', lat: 12.4244, lng: 75.7382, state: 'Karnataka', hill: true, minDays: 1, maxDays: 3, tier: 'major' },
  kushalnagar: { name: 'Kushalnagar', lat: 12.4602, lng: 75.9598, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  mysuru: { name: 'Mysuru', lat: 12.2958, lng: 76.6394, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  srirangapatna: { name: 'Srirangapatna', lat: 12.4216, lng: 76.6931, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  sakleshpur: { name: 'Sakleshpur', lat: 12.9442, lng: 75.7866, state: 'Karnataka', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  'belur and halebidu': { name: 'Belur and Halebidu', lat: 13.1623, lng: 75.8648, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  'nandi hills': { name: 'Nandi Hills', lat: 13.3702, lng: 77.6835, state: 'Karnataka', hill: true, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  hampi: { name: 'Hampi', lat: 15.335, lng: 76.46, state: 'Karnataka', hill: false, minDays: 2, maxDays: 3, tier: 'major' },
  badami: { name: 'Badami', lat: 15.9149, lng: 75.6768, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  dandeli: { name: 'Dandeli', lat: 15.2468, lng: 74.618, state: 'Karnataka', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  gokarna: { name: 'Gokarna', lat: 14.5479, lng: 74.3188, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  honnavar: { name: 'Honnavar', lat: 14.2797, lng: 74.4439, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  murudeshwar: { name: 'Murudeshwar', lat: 14.0942, lng: 74.4846, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  udupi: { name: 'Udupi', lat: 13.3409, lng: 74.7421, state: 'Karnataka', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  'jog falls': { name: 'Jog Falls', lat: 14.2294, lng: 74.8125, state: 'Karnataka', hill: true, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  bandipur: { name: 'Bandipur', lat: 11.6664, lng: 76.6291, state: 'Karnataka', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  shivanasamudra: { name: 'Shivanasamudra', lat: 12.2995, lng: 77.1774, state: 'Karnataka', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },

  // Tamil Nadu
  ooty: { name: 'Ooty', lat: 11.4102, lng: 76.695, state: 'Tamil Nadu', hill: true, minDays: 1, maxDays: 3, tier: 'major' },
  coonoor: { name: 'Coonoor', lat: 11.353, lng: 76.7959, state: 'Tamil Nadu', hill: true, minDays: 0.5, maxDays: 1.5, tier: 'nearby' },
  kodaikanal: { name: 'Kodaikanal', lat: 10.2381, lng: 77.4892, state: 'Tamil Nadu', hill: true, minDays: 1.5, maxDays: 3, tier: 'major' },
  yercaud: { name: 'Yercaud', lat: 11.7753, lng: 78.2093, state: 'Tamil Nadu', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  yelagiri: { name: 'Yelagiri', lat: 12.5856, lng: 78.6345, state: 'Tamil Nadu', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  vellore: { name: 'Vellore', lat: 12.9165, lng: 79.1325, state: 'Tamil Nadu', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  valparai: { name: 'Valparai', lat: 10.3269, lng: 76.951, state: 'Tamil Nadu', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  madurai: { name: 'Madurai', lat: 9.9252, lng: 78.1198, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  rameswaram: { name: 'Rameswaram', lat: 9.2876, lng: 79.3129, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  kanyakumari: { name: 'Kanyakumari', lat: 8.0883, lng: 77.5385, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  mahabalipuram: { name: 'Mahabalipuram', lat: 12.6208, lng: 80.1945, state: 'Tamil Nadu', hill: false, minDays: 0.5, maxDays: 1, tier: 'major' },
  kanchipuram: { name: 'Kanchipuram', lat: 12.8342, lng: 79.7036, state: 'Tamil Nadu', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  tiruvannamalai: { name: 'Tiruvannamalai', lat: 12.2253, lng: 79.0747, state: 'Tamil Nadu', hill: false, minDays: 1, maxDays: 1.5, tier: 'major' },
  thanjavur: { name: 'Thanjavur', lat: 10.787, lng: 79.1378, state: 'Tamil Nadu', hill: false, minDays: 0.5, maxDays: 1.5, tier: 'major' },
  hogenakkal: { name: 'Hogenakkal', lat: 12.1182, lng: 77.777, state: 'Tamil Nadu', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  puducherry: { name: 'Puducherry', lat: 11.9416, lng: 79.8083, state: 'Puducherry', hill: false, minDays: 1, maxDays: 2, tier: 'major' },

  // Kerala
  munnar: { name: 'Munnar', lat: 10.0889, lng: 77.0595, state: 'Kerala', hill: true, minDays: 1.5, maxDays: 3, tier: 'major' },
  thekkady: { name: 'Thekkady', lat: 9.6031, lng: 77.1615, state: 'Kerala', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  alleppey: { name: 'Alleppey', lat: 9.4981, lng: 76.3388, state: 'Kerala', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  kumarakom: { name: 'Kumarakom', lat: 9.6175, lng: 76.4301, state: 'Kerala', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  kochi: { name: 'Kochi', lat: 9.9312, lng: 76.2673, state: 'Kerala', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  athirappilly: { name: 'Athirappilly', lat: 10.2851, lng: 76.5698, state: 'Kerala', hill: true, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  varkala: { name: 'Varkala', lat: 8.7379, lng: 76.7163, state: 'Kerala', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  kovalam: { name: 'Kovalam', lat: 8.4004, lng: 76.9787, state: 'Kerala', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  vagamon: { name: 'Vagamon', lat: 9.6862, lng: 76.9052, state: 'Kerala', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  wayanad: { name: 'Wayanad', lat: 11.6854, lng: 76.132, state: 'Kerala', hill: true, minDays: 1.5, maxDays: 3, tier: 'major' },
  thiruvananthapuram: { name: 'Thiruvananthapuram', lat: 8.5241, lng: 76.9366, state: 'Kerala', hill: false, minDays: 1, maxDays: 2, tier: 'major' },

  // North / West / East / NE
  jaipur: { name: 'Jaipur', lat: 26.9124, lng: 75.7873, state: 'Rajasthan', hill: false, minDays: 2, maxDays: 3, tier: 'major' },
  jodhpur: { name: 'Jodhpur', lat: 26.2389, lng: 73.0243, state: 'Rajasthan', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  udaipur: { name: 'Udaipur', lat: 24.5854, lng: 73.7125, state: 'Rajasthan', hill: false, minDays: 2, maxDays: 3, tier: 'major' },
  jaisalmer: { name: 'Jaisalmer', lat: 26.9157, lng: 70.9083, state: 'Rajasthan', hill: false, minDays: 2, maxDays: 3, tier: 'major' },
  agra: { name: 'Agra', lat: 27.1767, lng: 78.0081, state: 'Uttar Pradesh', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  varanasi: { name: 'Varanasi', lat: 25.3176, lng: 82.9739, state: 'Uttar Pradesh', hill: false, minDays: 2, maxDays: 3, tier: 'major' },
  shimla: { name: 'Shimla', lat: 31.1048, lng: 77.1734, state: 'Himachal Pradesh', hill: true, minDays: 2, maxDays: 3, tier: 'major' },
  kullu: { name: 'Kullu', lat: 31.9579, lng: 77.1095, state: 'Himachal Pradesh', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  manali: { name: 'Manali', lat: 32.2432, lng: 77.1892, state: 'Himachal Pradesh', hill: true, minDays: 2, maxDays: 4, tier: 'major' },
  rishikesh: { name: 'Rishikesh', lat: 30.0869, lng: 78.2676, state: 'Uttarakhand', hill: false, minDays: 1.5, maxDays: 3, tier: 'major' },
  mussoorie: { name: 'Mussoorie', lat: 30.4598, lng: 78.0644, state: 'Uttarakhand', hill: true, minDays: 1.5, maxDays: 3, tier: 'major' },
  panaji: { name: 'Panaji', lat: 15.4909, lng: 73.8278, state: 'Goa', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  'old goa': { name: 'Old Goa', lat: 15.5009, lng: 73.9116, state: 'Goa', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  palolem: { name: 'Palolem', lat: 15.01, lng: 74.0232, state: 'Goa', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  darjeeling: { name: 'Darjeeling', lat: 27.041, lng: 88.2663, state: 'West Bengal', hill: true, minDays: 2, maxDays: 3, tier: 'major' },
  kalimpong: { name: 'Kalimpong', lat: 27.0594, lng: 88.4695, state: 'West Bengal', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  gangtok: { name: 'Gangtok', lat: 27.3389, lng: 88.6065, state: 'Sikkim', hill: true, minDays: 2, maxDays: 3, tier: 'major' },
  pelling: { name: 'Pelling', lat: 27.3019, lng: 88.2377, state: 'Sikkim', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  shillong: { name: 'Shillong', lat: 25.5788, lng: 91.8933, state: 'Meghalaya', hill: true, minDays: 1.5, maxDays: 3, tier: 'major' },
  cherrapunji: { name: 'Cherrapunji', lat: 25.2702, lng: 91.7323, state: 'Meghalaya', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  bhubaneswar: { name: 'Bhubaneswar', lat: 20.2961, lng: 85.8245, state: 'Odisha', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  puri: { name: 'Puri', lat: 19.8135, lng: 85.8312, state: 'Odisha', hill: false, minDays: 1, maxDays: 2, tier: 'major' },
  konark: { name: 'Konark', lat: 19.8876, lng: 86.0945, state: 'Odisha', hill: false, minDays: 0.5, maxDays: 1, tier: 'nearby' },
  leh: { name: 'Leh', lat: 34.1526, lng: 77.5771, state: 'Ladakh', hill: true, minDays: 3, maxDays: 5, tier: 'major' },
  'nubra valley': { name: 'Nubra Valley', lat: 34.6863, lng: 77.5673, state: 'Ladakh', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  'pangong lake': { name: 'Pangong Lake', lat: 33.7595, lng: 78.6674, state: 'Ladakh', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  srinagar: { name: 'Srinagar', lat: 34.0837, lng: 74.7973, state: 'Jammu and Kashmir', hill: true, minDays: 2, maxDays: 3, tier: 'major' },
  gulmarg: { name: 'Gulmarg', lat: 34.0484, lng: 74.3805, state: 'Jammu and Kashmir', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
  pahalgam: { name: 'Pahalgam', lat: 34.0161, lng: 75.315, state: 'Jammu and Kashmir', hill: true, minDays: 1, maxDays: 2, tier: 'major' },
})

export const getDestinationGeo = (name) => {
  const key = canonicalDestinationKey(name)
  return key ? DESTINATION_GEO[key] ?? null : null
}

const toRad = (deg) => (deg * Math.PI) / 180
const haversineKm = (a, b) => {
  const earthKm = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  return 2 * earthKm * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const estimateRoadLeg = (from, to) => {
  const fromKey = canonicalDestinationKey(from)
  const toKey = canonicalDestinationKey(to)
  const fromLabel = getCanonicalDestinationName(from)
  const toLabel = getCanonicalDestinationName(to)

  if (!fromKey || !toKey) {
    return {
      from: fromLabel,
      to: toLabel,
      approxDistanceKm: null,
      estimatedHours: null,
      dataSource: 'unavailable',
      note: 'Route estimate unavailable.',
    }
  }
  if (fromKey === toKey) {
    return {
      from: fromLabel,
      to: toLabel,
      approxDistanceKm: { min: 0, max: 0 },
      estimatedHours: { min: 0, max: 0 },
      dataSource: 'same_city',
      note: 'Same location.',
    }
  }

  const a = DESTINATION_GEO[fromKey]
  const b = DESTINATION_GEO[toKey]
  if (!a || !b) {
    return {
      from: fromLabel,
      to: toLabel,
      approxDistanceKm: null,
      estimatedHours: null,
      dataSource: 'unavailable',
      note: 'No reference coordinates available; confirm route in Google Maps.',
    }
  }

  const straightKm = haversineKm(a, b)
  const bothHill = Boolean(a.hill && b.hill)
  const eitherHill = Boolean(a.hill || b.hill)
  const isGhatLeg = bothHill || (eitherHill && straightKm < 160)
  const isMixedLongLeg = eitherHill && !isGhatLeg
  const windingFactor = isGhatLeg ? 1.42 : isMixedLongLeg ? 1.26 : 1.22
  const roadKm = straightKm * windingFactor
  const speedMin = isGhatLeg ? 30 : isMixedLongLeg ? 45 : 50
  const speedMax = isGhatLeg ? 42 : isMixedLongLeg ? 58 : 65

  const distMin = Math.max(10, Math.round((roadKm * 0.92) / 5) * 5)
  const distMax = Math.max(distMin + 5, Math.round((roadKm * 1.1) / 5) * 5)
  const hoursMin = Math.max(0.5, Math.round((distMin / speedMax) * 2) / 2)
  const hoursMax = Math.max(hoursMin + 0.5, Math.round((distMax / speedMin) * 2) / 2)

  return {
    from: fromLabel,
    to: toLabel,
    approxDistanceKm: { min: distMin, max: distMax },
    estimatedHours: { min: hoursMin, max: hoursMax },
    dataSource: 'conservative_estimate',
    note: 'Conservative approximate estimate (not live navigation data).',
  }
}

export const CURATED_CIRCUITS = Object.freeze([
  // Karnataka (compact base-stay & classic circuits)
  { id: 'ka-mys-sriranga', name: 'Royal Mysuru & Srirangapatna', destinations: ['Mysuru', 'Srirangapatna'], states: ['Karnataka'], summary: 'Single base stay in Mysuru covering palaces, markets, and historic Srirangapatna (~20 km apart).' },
  { id: 'ka-coorg-kushal', name: 'Coorg & Kushalnagar Loop', destinations: ['Coorg', 'Kushalnagar'], states: ['Karnataka'], summary: 'Base stay near Madikeri combining misty hills with Golden Temple and Dubare area (~30 km apart).' },
  { id: 'ka-chik-belur', name: 'Hoysala & Hills Circuit', destinations: ['Chikmagalur', 'Belur and Halebidu'], states: ['Karnataka'], summary: 'Single base stay in Chikmagalur pairing hill viewpoints with intricate Hoysala temples.' },
  { id: 'ka-chik-sak', name: 'Coffee Estates Weekend', destinations: ['Chikmagalur', 'Sakleshpur'], states: ['Karnataka'], summary: 'Compact Malnad hill loop with short intercity transfers and quiet trails.' },
  { id: 'ka-mys-coorg', name: 'Palace to Mist Circuit', destinations: ['Mysuru', 'Coorg'], states: ['Karnataka'], summary: 'Popular heritage-and-hills getaway linked by a scenic ~3–4h road transfer.' },
  { id: 'ka-chik-coorg', name: 'Western Ghats Coffee Loop', destinations: ['Chikmagalur', 'Coorg'], states: ['Karnataka'], summary: 'Misty coffee peaks, waterfalls, and estate stays across Karnataka’s twin hill stations.' },
  { id: 'ka-gok-hon-mur', name: 'Coastal Konkan Mini Loop', destinations: ['Gokarna', 'Honnavar', 'Murudeshwar'], states: ['Karnataka'], summary: 'Arabian Sea beaches, Honnavar backwaters, and Murudeshwar’s seaside temple along NH66.' },
  { id: 'ka-gok-mur', name: 'Karwar Coast Escape', destinations: ['Gokarna', 'Murudeshwar'], states: ['Karnataka'], summary: 'Relaxed Arabian Sea beaches paired with Murudeshwar’s cliffside temple.' },
  { id: 'ka-hampi-badami', name: 'Deccan Heritage Circuit', destinations: ['Hampi', 'Badami'], states: ['Karnataka'], summary: 'Vijayanagara boulders and Chalukyan rock-cut cave temples.' },
  { id: 'ka-dan-gok-mur', name: 'Forest & Coast Circuit', destinations: ['Dandeli', 'Gokarna', 'Murudeshwar'], states: ['Karnataka'], summary: 'Kali River adventure, coastal beaches, and Murudeshwar’s iconic seaside temple.' },
  { id: 'ka-chik-coorg-mys', name: 'Hills & Heritage Circuit', destinations: ['Chikmagalur', 'Coorg', 'Mysuru'], states: ['Karnataka'], summary: 'Pair Mullayanagiri hills and Coorg coffee estates with Mysuru’s royal heritage.' },

  // Tamil Nadu
  { id: 'tn-mah-kan', name: 'Pallava Heritage Loop', destinations: ['Mahabalipuram', 'Kanchipuram'], states: ['Tamil Nadu'], summary: 'Easy coastal & temple loop near Chennai with short plains drives.' },
  { id: 'tn-yel-vel', name: 'Yelagiri Hills & Vellore Fort', destinations: ['Yelagiri', 'Vellore'], states: ['Tamil Nadu'], summary: 'Compact weekend pairing cool Yelagiri hills with Vellore Fort heritage.' },
  { id: 'tn-tha-kum', name: 'Chola Temple Trail', destinations: ['Thanjavur', 'Kumbakonam'], states: ['Tamil Nadu'], summary: 'Single base stay exploring Brihadisvara and Chola river-delta temples.' },
  { id: 'tn-ooty-coonoor', name: 'Nilgiri Tea Circuit', destinations: ['Ooty', 'Coonoor'], states: ['Tamil Nadu'], summary: 'Two neighbouring Nilgiri hill towns linked by scenic tea-estate roads.' },
  { id: 'tn-mad-kodai', name: 'Temple City & Hills', destinations: ['Madurai', 'Kodaikanal'], states: ['Tamil Nadu'], summary: 'Meenakshi heritage followed by Kodaikanal’s cool pine forests and lake.' },
  { id: 'tn-ooty-valparai', name: 'Anamalai & Nilgiri Loop', destinations: ['Ooty', 'Valparai'], states: ['Tamil Nadu'], summary: 'High-altitude tea estates across two tranquil Western Ghats hill regions.' },
  { id: 'tn-mad-ram-kan', name: 'Temple & Three Seas Circuit', destinations: ['Madurai', 'Rameswaram', 'Kanyakumari'], states: ['Tamil Nadu'], summary: 'Iconic Dravidian temples, Pamban island bridge, and southern tip sunrise.' },

  // Kerala
  { id: 'kl-koc-ath', name: 'Kochi & Athirappilly Falls', destinations: ['Kochi', 'Athirappilly'], states: ['Kerala'], summary: 'Heritage Fort Kochi paired with Kerala’s iconic monsoon waterfall (~2h apart).' },
  { id: 'kl-all-kum', name: 'Backwaters Twin Escape', destinations: ['Alleppey', 'Kumarakom'], states: ['Kerala'], summary: 'Serene Vembanad canals and bird sanctuary with minimal road transfers.' },
  { id: 'kl-tvm-kov-var', name: 'South Kerala Coast Trio', destinations: ['Thiruvananthapuram', 'Kovalam', 'Varkala'], states: ['Kerala'], summary: 'Compact coastal strip connecting capital heritage, Kovalam bay, and Varkala cliffs.' },
  { id: 'kl-koc-all', name: 'Fort Kochi & Backwaters', destinations: ['Kochi', 'Alleppey'], states: ['Kerala'], summary: 'Compact coastal getaway combining colonial heritage with serene canals.' },
  { id: 'kl-mun-vag', name: 'High Range Meadows', destinations: ['Munnar', 'Vagamon'], states: ['Kerala'], summary: 'Tea plantations and breezy pine-and-meadow ridges with moderate transfers.' },
  { id: 'kl-koc-all-var', name: 'Kerala Coast & Backwaters', destinations: ['Kochi', 'Alleppey', 'Varkala'], states: ['Kerala'], summary: 'Heritage Fort Kochi, tranquil lagoons, and Varkala’s red-cliff beaches.' },
  { id: 'kl-mun-thek-all', name: 'Spice, Hills & Backwaters', destinations: ['Munnar', 'Thekkady', 'Alleppey'], states: ['Kerala'], summary: 'Kerala’s classic trio from misty tea slopes to spice forests and backwater cruises.' },

  // Interstate Circuits
  { id: 'int-mah-pon', name: 'East Coast Escape', destinations: ['Mahabalipuram', 'Puducherry'], states: ['Tamil Nadu', 'Puducherry'], summary: 'Scenic ECR drive linking Shore Temple heritage with Puducherry’s seaside boulevard.' },
  { id: 'int-mys-ban-ooty', name: 'Palace, Safari & Hills', destinations: ['Mysuru', 'Bandipur', 'Ooty'], states: ['Karnataka', 'Tamil Nadu'], summary: 'Royal Mysuru through Bandipur forest reserves climbing up into Nilgiri tea hills.' },
  { id: 'int-kodai-munnar', name: 'Western Ghats Twin Hills', destinations: ['Kodaikanal', 'Munnar'], states: ['Tamil Nadu', 'Kerala'], summary: 'Two classic misty hill stations across the Tamil Nadu–Kerala border.' },
  { id: 'int-way-coorg', name: 'Mist & Forest Border Loop', destinations: ['Wayanad', 'Coorg'], states: ['Kerala', 'Karnataka'], summary: 'Lush wildlife corridors and coffee estates spanning Kerala and Karnataka.' },
  { id: 'int-agra-jaipur', name: 'Heritage Duo Circuit', destinations: ['Agra', 'Jaipur'], states: ['Uttar Pradesh', 'Rajasthan'], summary: 'Iconic Mughal and Rajput forts connected by an easy highway corridor.' },

  // Other Indian Regions
  { id: 'rj-jai-jod-uda', name: 'Royal Rajasthan Circuit', destinations: ['Jaipur', 'Jodhpur', 'Udaipur'], states: ['Rajasthan'], summary: 'Pink, Blue, and Lake cities showcasing Rajasthan’s grand forts and palaces.' },
  { id: 'hp-shi-kul-man', name: 'Himachal Valley Circuit', destinations: ['Shimla', 'Kullu', 'Manali'], states: ['Himachal Pradesh'], summary: 'Colonial ridge walks leading up through river valleys into snow-framed Manali.' },
  { id: 'uk-ris-mus', name: 'Garhwal River & Hills', destinations: ['Rishikesh', 'Mussoorie'], states: ['Uttarakhand'], summary: 'Ganga riverfront adventure paired with cool Mussoorie hill viewpoints.' },
  { id: 'ga-pan-old-pal', name: 'Goa Heritage & Beach Loop', destinations: ['Panaji', 'Old Goa', 'Palolem'], states: ['Goa'], summary: 'Latin Quarter lanes, UNESCO churches, and South Goa’s serene shoreline.' },
  { id: 'wb-dar-kal', name: 'Eastern Himalaya Tea Trail', destinations: ['Darjeeling', 'Kalimpong'], states: ['West Bengal'], summary: 'Himalayan tea estates, monasteries, and panoramic mountain viewpoints.' },
  { id: 'sk-gan-pel', name: 'Sikkim Alpine Circuit', destinations: ['Gangtok', 'Pelling'], states: ['Sikkim'], summary: 'Monasteries and Kanchenjunga viewpoints across east and west Sikkim.' },
  { id: 'ml-shi-che', name: 'Clouds & Waterfalls Loop', destinations: ['Shillong', 'Cherrapunji'], states: ['Meghalaya'], summary: 'Pine-lined capital and dramatic rainforest waterfalls in Meghalaya.' },
  { id: 'od-bhu-pur-kon', name: 'Odisha Golden Triangle', destinations: ['Bhubaneswar', 'Puri', 'Konark'], states: ['Odisha'], summary: 'Ancient temples, coastal pilgrimage, and the iconic Sun Temple at Konark.' },
  { id: 'la-leh-nub-pan', name: 'Ladakh High-Altitude Loop', destinations: ['Leh', 'Nubra Valley', 'Pangong Lake'], states: ['Ladakh'], summary: 'Monasteries, sand dunes, and turquoise high-altitude lake (needs acclimatization).' },
  { id: 'jk-sri-gul-pah', name: 'Kashmir Valley Trio', destinations: ['Srinagar', 'Gulmarg', 'Pahalgam'], states: ['Jammu and Kashmir'], summary: 'Dal Lake houseboats, alpine meadows, and pine-lined river valleys.' },
])

export const findNearbyDestinationNames = (primaryName, { allowInterstate = false, maxKmLimit = 360, limit = 6 } = {}) => {
  const primaryGeo = getDestinationGeo(primaryName)
  if (!primaryGeo) return []
  const primaryKey = canonicalDestinationKey(primaryName)

  return Object.entries(DESTINATION_GEO)
    .filter(([key, info]) => (
      key !== primaryKey
      && canonicalDestinationKey(info.name) !== primaryKey
      && info.tier !== 'hub'
      && (allowInterstate || info.state === primaryGeo.state)
    ))
    .reduce((acc, [, info]) => {
      if (acc.some((existing) => canonicalDestinationKey(existing.name) === canonicalDestinationKey(info.name))) {
        return acc
      }
      const leg = estimateRoadLeg(primaryGeo.name, info.name)
      const maxKm = leg.approxDistanceKm?.max ?? 9999
      if (maxKm <= maxKmLimit) {
        acc.push({
          name: info.name,
          state: info.state,
          leg,
          sortKm: maxKm,
        })
      }
      return acc
    }, [])
    .sort((a, b) => a.sortKm - b.sortKm)
    .slice(0, limit)
}

export const discoverStateDynamicCircuits = (state, { allowInterstate = false, limit = 6 } = {}) => {
  if (!state) return []
  const hubs = Object.values(DESTINATION_GEO)
    .filter((item) => item.state === state && item.tier === 'major')
    .filter((item, idx, arr) => arr.findIndex((x) => x.name === item.name) === idx)

  const seenPairs = new Set()
  const results = []
  for (const hub of hubs) {
    const nearby = findNearbyDestinationNames(hub.name, { allowInterstate, maxKmLimit: 150, limit: 2 })
    for (const pair of nearby) {
      const sig = [canonicalDestinationKey(hub.name), canonicalDestinationKey(pair.name)].sort().join('|')
      if (seenPairs.has(sig)) continue
      seenPairs.add(sig)
      const isBaseStay = (pair.leg.approxDistanceKm?.max ?? 999) <= 70
      results.push({
        id: `dyn-${sig.replace(/[^a-z0-9|]/g, '').replace('|', '-')}`,
        name: `${hub.name} & ${pair.name}`,
        destinations: [hub.name, pair.name],
        states: [...new Set([hub.state, pair.state].filter(Boolean))],
        summary: isBaseStay
          ? `Base stay in ${hub.name} with an easy nearby excursion to ${pair.name}.`
          : `Compact regional pairing connecting ${hub.name} and ${pair.name}.`,
        isDynamic: true,
        isBaseStay,
      })
      if (results.length >= limit) return results
    }
  }
  return results
}

const legMidHours = (leg) => (
  leg?.estimatedHours ? (leg.estimatedHours.min + leg.estimatedHours.max) / 2 : 0
)
const legMidKm = (leg) => (
  leg?.approxDistanceKm ? (leg.approxDistanceKm.min + leg.approxDistanceKm.max) / 2 : 0
)

export const evaluateCircuitFeasibility = ({
  destinations = [],
  departureLocation = '',
  days = 3,
  travellers = 2,
  budgetPerPersonINR = 0,
  durationBasis = 'total_including_travel',
}) => {
  const { unique, duplicates } = dedupeDestinations(destinations)
  const safeDays = Math.max(1, Number(days) || 1)
  const safeTravellers = Math.max(1, Number(travellers) || 1)
  const targetPerPerson = Number(budgetPerPersonINR) || 0

  if (unique.length === 0) {
    return {
      rating: 'not_recommended',
      label: 'Not recommended',
      destinations: [],
      duplicatesRemoved: duplicates,
      legs: [],
      outboundLeg: null,
      intercityLegs: [],
      returnLeg: null,
      estimatedTotalTravelHours: 0,
      estimatedDaytimeTravelHours: 0,
      recommendedMinDays: 1,
      recommendedDaysRange: { min: 1, max: 2 },
      totalTripDaysIncludingTravel: 1,
      estimatedBudgetPerPersonINR: 0,
      estimatedTotalBudgetINR: 0,
      budgetBreakdown: null,
      withinBudget: false,
      withinDuration: false,
      isBaseStay: false,
      overnightTravelAssumed: false,
      assumptions: [],
      reasons: ['Select at least one destination to evaluate this trip.'],
      suggestions: ['Add a destination or choose an AI-suggested circuit.'],
      missingRouteData: false,
      isEstimate: true,
      durationBasis,
    }
  }

  const outboundLeg = departureLocation ? estimateRoadLeg(departureLocation, unique[0]) : null
  const intercityLegs = []
  for (let i = 0; i < unique.length - 1; i += 1) {
    intercityLegs.push(estimateRoadLeg(unique[i], unique[i + 1]))
  }
  const returnLeg = departureLocation ? estimateRoadLeg(unique[unique.length - 1], departureLocation) : null
  const allLegs = [outboundLeg, ...intercityLegs, returnLeg].filter(Boolean)

  const missingRouteData = allLegs.some((leg) => leg.dataSource === 'unavailable')
  const outboundMidH = legMidHours(outboundLeg)
  const returnMidH = legMidHours(returnLeg)
  const outboundMidKm = legMidKm(outboundLeg)
  const returnMidKm = legMidKm(returnLeg)
  const intercityMidH = intercityLegs.reduce((sum, leg) => sum + legMidHours(leg), 0)
  const intercityHoursMin = intercityLegs.reduce((sum, leg) => sum + (leg.estimatedHours?.min ?? 0), 0)
  const intercityHoursMax = intercityLegs.reduce((sum, leg) => sum + (leg.estimatedHours?.max ?? 0), 0)
  const maxIntercityKm = intercityLegs.reduce((max, leg) => Math.max(max, leg.approxDistanceKm?.max ?? 0), 0)

  // Single-base-stay circuits (<= 70 km max intercity hop) avoid repeated hotel pack/check-in overhead
  const isBaseStay = intercityLegs.length > 0 && maxIntercityKm <= 70 && !missingRouteData
  const bufferHours = isBaseStay ? intercityLegs.length * 0.25 : intercityLegs.length * 0.5

  // Recognize practical Indian overnight sleeper bus/train for long hauls (>= 220 km & >= 5.5 hrs)
  const outboundOvernight = outboundMidKm >= 220 && outboundMidH >= 5.5
  const returnOvernight = returnMidKm >= 220 && returnMidH >= 5.5
  const overnightTravelAssumed = outboundOvernight || returnOvernight

  const rawTotalTravelHours = outboundMidH + intercityMidH + returnMidH + bufferHours
  const totalKmMin = allLegs.reduce((sum, leg) => sum + (leg.approxDistanceKm?.min ?? 0), 0)
  const totalKmMax = allLegs.reduce((sum, leg) => sum + (leg.approxDistanceKm?.max ?? 0), 0)
  const totalHoursMin = Math.round((allLegs.reduce((sum, leg) => sum + (leg.estimatedHours?.min ?? 0), 0) + bufferHours) * 10) / 10
  const totalHoursMax = Math.round((allLegs.reduce((sum, leg) => sum + (leg.estimatedHours?.max ?? 0), 0) + bufferHours) * 10) / 10

  // Always compute pacing honestly using the FULL round-trip travel duration (never hiding overnight hours!)
  const daytimeOutboundH = outboundOvernight ? Math.max(2, outboundMidH - 7) : outboundMidH
  const daytimeReturnH = returnOvernight ? Math.max(2, returnMidH - 7) : returnMidH
  const effectiveDaytimeTransitH = durationBasis === 'sightseeing_excluding_overnight'
    ? intercityMidH + bufferHours
    : daytimeOutboundH + intercityMidH + daytimeReturnH + bufferHours

  // Dynamic recommended duration including outbound, intercity, sightseeing, meals, sleep & return
  const stayDaysNeeded = unique.reduce((sum, name) => {
    const geo = getDestinationGeo(name)
    return sum + (geo?.minDays ?? 1)
  }, 0)
  const intercityExtraDays = isBaseStay
    ? 0
    : (intercityMidH >= 14
      ? Math.ceil(intercityMidH / 9)
      : intercityMidH >= 9 ? 1.2 : intercityMidH >= 5 ? 0.6 : 0.25 * intercityLegs.length)
  const roundTripTravelDays = durationBasis === 'sightseeing_excluding_overnight'
    ? 0
    : Math.max(0, (rawTotalTravelHours - intercityMidH) / 10)
  const baseMinDays = Math.max(
    1,
    Math.ceil(stayDaysNeeded + intercityExtraDays + (rawTotalTravelHours >= 18 ? Math.min(roundTripTravelDays, 1.8) : roundTripTravelDays * 0.6) - 0.1),
  )
  const recommendedMinDays = isBaseStay && rawTotalTravelHours < 16
    ? Math.max(2, Math.min(baseMinDays, 3))
    : baseMinDays
  const recommendedDaysRange = { min: recommendedMinDays, max: recommendedMinDays + 1 }

  const extraOvernightDays = durationBasis === 'sightseeing_excluding_overnight'
    ? ((outboundOvernight ? 1 : 0) + (returnOvernight ? 1 : 0))
    : 0
  const totalTripDaysIncludingTravel = safeDays + extraOvernightDays
  const calendarDaysWithOvernight = safeDays + (outboundOvernight ? 1 : 0) + (returnOvernight ? 1 : 0)
  const extraTravelDaysNote = overnightTravelAssumed
    ? `Requires overnight transit${outboundOvernight ? ' before Day 1' : ''}${outboundOvernight && returnOvernight ? ' and' : ''}${returnOvernight ? ` after Day ${safeDays}` : ''} (plan ~${calendarDaysWithOvernight} calendar days including overnight departure/return nights).`
    : null

  // Realistic budget-friendly group cost engine (public sleeper bus/train + shared rooms + local food)
  const vehicleKmRate = safeTravellers <= 4 ? 12 : safeTravellers <= 7 ? 15 : 21
  const legCostPerPerson = (leg, isLongHaul) => {
    if (!leg || leg.dataSource === 'same_city') return 0
    const km = legMidKm(leg) || 220
    if (isLongHaul && km >= 220) {
      // Budget sleeper train / KSRTC / TNSTC non-AC/semi-sleeper bus
      return Math.max(320, km * 1.45)
    }
    // Shared local vehicle split across travellers vs public bus — pick practical lower option
    const sharedCabPerPerson = (km * vehicleKmRate) / safeTravellers
    const publicBusPerPerson = km * 1.55
    return Math.min(sharedCabPerPerson, publicBusPerPerson)
  }

  const outboundCostPP = legCostPerPerson(outboundLeg, true)
  const returnCostPP = legCostPerPerson(returnLeg, true)
  const intercityCostPP = intercityLegs.reduce((sum, leg) => sum + legCostPerPerson(leg, legMidKm(leg) >= 220), 0)
  // Add small local transit buffer per day for autos/local buses
  const localTransitPP = safeDays * 140
  const transportPerPersonINR = Math.round((outboundCostPP + returnCostPP + intercityCostPP + localTransitPP) / 50) * 50

  // Shared budget accommodation (triple-sharing for 3+ friends, twin for 1–2)
  const roomCapacity = safeTravellers >= 3 ? 3 : 2
  const roomsNeeded = Math.ceil(safeTravellers / roomCapacity)
  const nightRatePerRoom = 1400
  const stayNights = Math.max(safeDays >= 2 ? 1 : 0, safeDays - 1)
  const accommodationPerPersonINR = Math.round(((stayNights * roomsNeeded * nightRatePerRoom) / safeTravellers) / 50) * 50

  const foodPerPersonINR = Math.round((safeDays * 380) / 50) * 50
  const sightseeingPerPersonINR = Math.round((unique.reduce((sum, name) => {
    const geo = getDestinationGeo(name)
    return sum + (geo?.tier === 'nearby' ? 120 : 220)
  }, 0)) / 50) * 50

  const estimatedBudgetPerPersonINR = transportPerPersonINR + accommodationPerPersonINR + foodPerPersonINR + sightseeingPerPersonINR
  const estimatedTotalBudgetINR = estimatedBudgetPerPersonINR * safeTravellers
  const withinBudget = targetPerPerson > 0 ? estimatedBudgetPerPersonINR <= targetPerPerson : true
  const withinDuration = safeDays >= recommendedMinDays

  const assumptions = []
  if (overnightTravelAssumed) {
    assumptions.push('Uses overnight sleeper bus/train for long-haul legs (≥220 km) to maximize daytime sightseeing.')
  } else {
    assumptions.push('Uses public bus/shared cab rates split across your group.')
  }
  if (stayNights > 0) {
    assumptions.push(`Budget shared stay: ${roomsNeeded} ${roomsNeeded === 1 ? 'room' : 'rooms'} (${roomCapacity}/room avg) × ${stayNights} ${stayNights === 1 ? 'night' : 'nights'}.`)
  }
  if (isBaseStay) {
    assumptions.push(`Base-stay circuit: stay in ${unique[0]} and visit nearby stops without changing hotels.`)
  }
  assumptions.push('Includes ₹380/day budget local meals and low-cost/free sightseeing estimates.')

  const reasons = []
  const suggestions = []
  if (duplicates.length > 0) {
    reasons.push(`Duplicate destination spelling removed (${duplicates.join(', ')}).`)
  }
  if (missingRouteData) {
    reasons.push('Some legs lack reference coordinates — confirm exact road distance and travel time in Google Maps.')
  }

  let rating = 'comfortable'
  // Strict, consistent feasibility using COMPLETE round-trip travel duration (outbound + intercity + return + buffers)
  if (
    unique.length > safeDays + 1
    || rawTotalTravelHours > safeDays * 10.5
    || safeDays < recommendedMinDays - 1
    || intercityMidH >= 14
    || (outboundMidH + returnMidH >= 32 && durationBasis === 'total_including_travel')
  ) {
    rating = 'not_recommended'
  } else if (
    rawTotalTravelHours > safeDays * 5.8
    || safeDays < recommendedMinDays
    || intercityMidH >= 5
    || (overnightTravelAssumed && safeDays <= 3)
  ) {
    rating = 'travel_intensive'
  }

  if (targetPerPerson > 0 && estimatedBudgetPerPersonINR > targetPerPerson * 1.25) {
    rating = 'not_recommended'
  } else if (targetPerPerson > 0 && estimatedBudgetPerPersonINR > targetPerPerson && rating === 'comfortable') {
    rating = 'travel_intensive'
  }

  if (rating === 'comfortable') {
    reasons.push(`Comfortable pace for ${safeDays} ${safeDays === 1 ? 'day' : 'days'} (~${Math.round(rawTotalTravelHours)}h complete round-trip travel est., within budget).`)
  } else if (rating === 'travel_intensive') {
    if (overnightTravelAssumed) {
      reasons.push(`Travel-intensive for ${safeDays} days (~${Math.round(rawTotalTravelHours)}h complete round-trip est.). ${extraTravelDaysNote || 'Requires overnight bus/train transit.'}`)
    } else if (!withinDuration) {
      reasons.push(`Tight pace for ${safeDays} days (~${Math.round(rawTotalTravelHours)}h round-trip est.); ${recommendedMinDays}–${recommendedDaysRange.max} days is more comfortable.`)
    } else {
      reasons.push(`Packable in ${safeDays} days with ~${Math.round(rawTotalTravelHours)}h complete round-trip travel est.`)
    }
  }

  if (!withinDuration) {
    if (rating === 'not_recommended') {
      reasons.push(`${unique.length} stops typically need ${recommendedMinDays}–${recommendedDaysRange.max} days; ${safeDays} ${safeDays === 1 ? 'day is' : 'days are'} too tight.`)
    }
    suggestions.push(`Extend to ${recommendedMinDays} days for relaxed sightseeing.`)
    if (unique.length >= 3) {
      suggestions.push(`Remove ${unique[unique.length - 1]} to reduce transit time.`)
    }
  }
  if (rawTotalTravelHours >= safeDays * 9 && rating === 'not_recommended') {
    reasons.push(`Total round-trip road travel (~${Math.round(rawTotalTravelHours)} hrs est.) dominates a ${safeDays}-day trip.`)
    suggestions.push('Pick a closer base-stay pair or single destination with nearby day trips.')
  }
  if (targetPerPerson > 0 && !withinBudget) {
    const shortfall = estimatedBudgetPerPersonINR - Math.round(targetPerPerson)
    reasons.push(`Est. ~₹${estimatedBudgetPerPersonINR.toLocaleString('en-IN')}/person (about ₹${shortfall.toLocaleString('en-IN')}/p above your ₹${Math.round(targetPerPerson).toLocaleString('en-IN')} target).`)
    suggestions.push(`Increase budget by ~₹${shortfall.toLocaleString('en-IN')}/person or pick a closer stop.`)
  }
  if (missingRouteData) {
    suggestions.push('Verify intercity distances and timings in Google Maps before booking.')
  }

  const label = rating === 'comfortable'
    ? 'Comfortable'
    : rating === 'travel_intensive'
      ? 'Travel-intensive'
      : 'Not recommended'

  return {
    rating,
    label,
    destinations: unique,
    duplicatesRemoved: duplicates,
    legs: allLegs,
    outboundLeg,
    intercityLegs,
    returnLeg,
    estimatedTotalTravelHours: Math.round(rawTotalTravelHours * 10) / 10,
    estimatedDaytimeTravelHours: Math.round(effectiveDaytimeTransitH * 10) / 10,
    totalRoundTripKm: { min: totalKmMin, max: totalKmMax },
    totalRoundTripHours: { min: totalHoursMin, max: totalHoursMax },
    extraTravelDaysNote,
    estimatedIntercityHours: { min: Math.round(intercityHoursMin * 10) / 10, max: Math.round(intercityHoursMax * 10) / 10 },
    recommendedMinDays,
    recommendedDaysRange,
    totalTripDaysIncludingTravel,
    estimatedBudgetPerPersonINR,
    estimatedTotalBudgetINR,
    budgetBreakdown: {
      transportPerPersonINR,
      accommodationPerPersonINR,
      foodPerPersonINR,
      sightseeingPerPersonINR,
      totalPerPersonINR: estimatedBudgetPerPersonINR,
      totalGroupINR: estimatedTotalBudgetINR,
      stayNights,
      roomsNeeded,
      roomCapacity,
    },
    withinBudget,
    withinDuration,
    isBaseStay,
    overnightTravelAssumed,
    assumptions,
    reasons,
    suggestions: [...new Set(suggestions)],
    missingRouteData,
    isEstimate: true,
    durationBasis,
  }
}
