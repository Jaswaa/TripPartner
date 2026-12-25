const MEMORY_CACHE = new Map()
const STORAGE_KEY = 'trippartner:destination-images:v2'
const POSITIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
const NEGATIVE_TTL_MS = 30 * 60 * 1000 // 30 minutes
const REQUEST_TIMEOUT_MS = 8000
const MAX_CONCURRENT_REQUESTS = 2
const MIN_REQUEST_INTERVAL_MS = 180
const RATE_LIMIT_COOLDOWN_MS = 15_000

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

const REJECTED_TITLE_PATTERNS = [
  /\bmap\b/i,
  /\blocator\b/i,
  /\bdistrict\b/i,
  /\bflag\b/i,
  /\blogo\b/i,
  /\bemblem\b/i,
  /\bcoat[_\s-]*of[_\s-]*arms\b/i,
  /\bseal\b/i,
  /\bicon\b/i,
  /\bdiagram\b/i,
  /\bchart\b/i,
  /\bgraph\b/i,
  /\bstamp\b/i,
  /\bcoin\b/i,
  /\bplaque\b/i,
  /\bsignboard\b/i,
  /\bposter\b/i,
  /\bscreenshot\b/i,
  /\btraffic\b/i,
  /\bhighway\b/i,
  /\bparking\b/i,
  /\bbus[_\s-]*(stand|station|depot)\b/i,
  /\brailway[_\s-]*station\b/i,
  /\bairstrip\b/i,
  /\bairport\b/i,
  /\brunway\b/i,
  /fruit\s*shop/i,
  /\biss\d{2,3}[\s-]+e[\s-]+/i,
  /\bview[_\s-]*of[_\s-]*earth\b/i,
  /\bsatellite\b/i,
  /\bslum\b/i,
  /\bgarbage\b/i,
  /\bportrait\b/i,
  /\bselfie\b/i,
  /\bheadshot\b/i,
  /\bcensus\b/i,
  /\bwikimedia\b/i,
  /\bcommons[-_\s]?logo\b/i,
  /\bdisambiguation\b/i,
  /\broad[_\s-]*in\b/i,
  /\bstreet[_\s-]*view\b/i,
]

const REJECTED_LICENSE_PATTERNS = [
  /non-free/i,
  /fair\s*use/i,
  /copyrighted/i,
  /all\s*rights\s*reserved/i,
]

const SCENIC_KEYWORDS_PATTERN =
  /\b(hill|hills|mountain|peak|valley|tea|coffee|plantation|estate|garden|lake|backwater|houseboat|beach|coast|sea|waterfall|falls|temple|palace|fort|monument|ghat|river|forest|national\s*park|wildlife|island|lagoon|monastery|stupa|cave|view|panorama|pano|sunrise|sunset|mist|meadow|ridge|cliff|rock|bridge|memorial)\b/i

const INDIAN_STATE_NAMES = new Set([
  'andhra pradesh',
  'arunachal pradesh',
  'assam',
  'bihar',
  'chhattisgarh',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jharkhand',
  'karnataka',
  'kerala',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'orissa',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
  'uttaranchal',
  'west bengal',
  'andaman and nicobar islands',
  'andaman and nicobar',
  'chandigarh',
  'dadra and nagar haveli and daman and diu',
  'daman and diu',
  'delhi',
  'nct of delhi',
  'jammu and kashmir',
  'ladakh',
  'lakshadweep',
  'puducherry',
  'pondicherry',
  'india',
])

const DESTINATION_ALIASES = Object.freeze({
  chikkamagaluru: 'chikmagalur',
  chikmagaluru: 'chikmagalur',
  chikmangalur: 'chikmagalur',
  chikkamangalur: 'chikmagalur',
  mullayanagiri: 'chikmagalur',
  kodagu: 'coorg',
  madikeri: 'coorg',
  mandalpatti: 'coorg',
  mercara: 'coorg',
  udhagamandalam: 'ooty',
  ootacamund: 'ooty',
  nilgiris: 'ooty',
  'nilgiri hills': 'ooty',
  kodai: 'kodaikanal',
  alappuzha: 'alleppey',
  'kerala backwaters': 'alleppey',
  kumarakom: 'alleppey',
  mysuru: 'mysore',
  'mysore palace': 'mysore',
  bengaluru: 'bangalore',
  bangaluru: 'bangalore',
  puducherry: 'pondicherry',
  pondy: 'pondicherry',
  'white town': 'pondicherry',
  'promenade beach': 'pondicherry',
  srinagar: 'kashmir',
  'jammu and kashmir': 'kashmir',
  'dal lake': 'kashmir',
  'solang valley': 'manali',
  'old manali': 'manali',
  'hawa mahal': 'jaipur',
  'pink city': 'jaipur',
  'palolem beach': 'goa',
  palolem: 'goa',
  'south goa': 'goa',
  'north goa': 'goa',
  panjim: 'panaji',
  cochin: 'kochi',
  'fort kochi': 'kochi',
  banaras: 'varanasi',
  benares: 'varanasi',
  kashi: 'varanasi',
  allahabad: 'prayagraj',
  simla: 'shimla',
  cherrapunjee: 'cherrapunji',
  sohra: 'cherrapunji',
  'rann of kutch': 'kutch',
  'great rann of kutch': 'kutch',
  'havelock island': 'swaraj dweep',
  havelock: 'swaraj dweep',
  'radhanagar beach': 'swaraj dweep',
  'port blair': 'sri vijaya puram',
  'neil island': 'shaheed dweep',
  'vijaya vittala temple': 'hampi',
  'vittala temple': 'hampi',
  'virupaksha temple': 'hampi',
  mcleodganj: 'dharamshala',
  'mcleod ganj': 'dharamshala',
  dharamsala: 'dharamshala',
  'ajanta caves': 'ajanta and ellora caves',
  'ellora caves': 'ajanta and ellora caves',
  ajanta: 'ajanta and ellora caves',
  corbett: 'jim corbett national park',
  'pangong tso': 'pangong lake',
  'leh ladakh': 'leh',
  ladakh: 'leh',
  'lake pichola': 'udaipur',
  'pichola lake': 'udaipur',
  calcutta: 'kolkata',
  bombay: 'mumbai',
  madras: 'chennai',
  vizag: 'visakhapatnam',
  trivandrum: 'thiruvananthapuram',
  trichy: 'tiruchirappalli',
  chitrakot: 'chitrakote falls',
  jagdalpur: 'chitrakote falls',
  'valley of flowers': 'valley of flowers national park',
  kaziranga: 'kaziranga national park',
  'periyar national park': 'thekkady',
  'periyar tiger reserve': 'thekkady',
  'gir forest': 'gir national park',
  somanath: 'somnath',
  'golden temple': 'amritsar',
  'taj mahal': 'agra',
  'red fort': 'delhi',
  'new delhi': 'delhi',
  'old delhi': 'delhi',
  'ram mandir': 'ayodhya',
  'sun temple': 'konark',
  'shore temple': 'mahabalipuram',
  mamallapuram: 'mahabalipuram',
  'meenakshi temple': 'madurai',
  rameshwaram: 'rameswaram',
  kanniyakumari: 'kanyakumari',
  capecomorin: 'kanyakumari',
  'cape comorin': 'kanyakumari',
  'bakel fort': 'bekal',
  'bekal fort': 'bekal',
  calicut: 'kozhikode',
  baroda: 'vadodara',
  poona: 'pune',
  aurangabad: 'chhatrapati sambhajinagar',
  gurgaon: 'gurugram',
  'hundru falls': 'ranchi',
  'tsomgo lake': 'gangtok',
  'changu lake': 'gangtok',
  'umiam lake': 'shillong',
  'nohkalikai falls': 'cherrapunji',
  'chembra peak': 'wayanad',
  'lal bagh': 'bangalore',
  lalbagh: 'bangalore',
  'naini lake': 'nainital',
  dzuko: 'dzukou valley',
  dzukou: 'dzukou valley',
  'neer mahal': 'neermahal',
  'araku': 'araku valley',
  'rock garden': 'chandigarh',
  'har ki pauri': 'haridwar',
  'chaturbhuj temple': 'orchha',
  'dwarkadhish temple': 'dwarka',
  'basilica of bom jesus': 'old goa',
})

const createCuratedPhoto = ({
  url,
  title,
  alt,
  artist,
  license,
  licenseUrl,
  pageUrl,
  width,
  height,
}) => Object.freeze({
  url,
  title,
  alt,
  attribution: artist ? `${artist} · ${license}` : license,
  artist: artist || '',
  license,
  licenseUrl,
  sourceUrl: pageUrl,
  width,
  height,
  source: 'wikimedia-commons-curated',
  isFallback: false,
})

// Verified, landscape-oriented, appropriately licensed Wikimedia Commons photographs.
// Popular destinations load instantly with zero external API calls and full attribution.
const CURATED_PHOTOS = Object.freeze({
  chikmagalur: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e3/Mullayyanagiri1.jpg/1280px-Mullayyanagiri1.jpg',
    title: 'Mullayanagiri hills, Chikmagalur',
    alt: 'Rolling emerald hills and clouds along Mullayanagiri in Chikmagalur, Karnataka',
    artist: 'Mithan B M',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mullayyanagiri1.jpg',
    width: 5184,
    height: 3456,
  }),
  munnar: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Munnar_tea_garden_Nov-2026_1.jpg/1280px-Munnar_tea_garden_Nov-2026_1.jpg',
    title: 'Munnar tea plantations',
    alt: 'Rolling green tea plantations in the hills of Munnar, Kerala',
    artist: 'Joydeep Chakraborty',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Munnar_tea_garden_Nov-2026_1.jpg',
    width: 6000,
    height: 4000,
  }),
  coorg: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5b/Mandalpatti_Hills.jpg/1280px-Mandalpatti_Hills.jpg',
    title: 'Mandalpatti Hills, Coorg',
    alt: 'Scenic misty Mandalpatti Hills in Coorg (Kodagu), Karnataka',
    artist: 'RN Satyanarayana rao',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mandalpatti_Hills.jpg',
    width: 4096,
    height: 2304,
  }),
  ooty: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f0/Avalanche_lake_ooty_1.jpg/1280px-Avalanche_lake_ooty_1.jpg',
    title: 'Avalanche Lake, Nilgiri Hills, Ooty',
    alt: 'Scenic Avalanche Lake surrounded by the Nilgiri Hills near Ooty, Tamil Nadu',
    artist: 'stonethestone',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Avalanche_lake_ooty_1.jpg',
    width: 2047,
    height: 1536,
  }),
  kodaikanal: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/70/Kodaikanal_Lake%2C_Tamil_Nadu%2C_India.jpg/1280px-Kodaikanal_Lake%2C_Tamil_Nadu%2C_India.jpg',
    title: 'Kodaikanal Lake',
    alt: 'Scenic view of Kodaikanal Lake surrounded by wooded hills in Tamil Nadu',
    artist: 'Sinash',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Kodaikanal_Lake,_Tamil_Nadu,_India.jpg',
    width: 4608,
    height: 3456,
  }),
  goa: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Palolem_Beach%2C_South_Goa.jpg/1280px-Palolem_Beach%2C_South_Goa.jpg',
    title: 'Palolem Beach, South Goa',
    alt: 'Crescent palm-lined coastline of Palolem Beach in Goa',
    artist: 'iMahesh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Palolem_Beach,_South_Goa.jpg',
    width: 6000,
    height: 3375,
  }),
  'old goa': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Front_Elevation_of_Basilica_of_Bom_Jesus.jpg/1280px-Front_Elevation_of_Basilica_of_Bom_Jesus.jpg',
    title: 'Basilica of Bom Jesus, Old Goa',
    alt: 'Front elevation of the Basilica of Bom Jesus in Old Goa',
    artist: 'iMahesh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Front_Elevation_of_Basilica_of_Bom_Jesus.jpg',
    width: 5468,
    height: 3866,
  }),
  mysore: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/Mysore_Palace_WLM_2022_India_18.jpg/1280px-Mysore_Palace_WLM_2022_India_18.jpg',
    title: 'Mysore Palace',
    alt: 'Mysore Palace architecture in Mysore (Mysuru), Karnataka',
    artist: 'Pavanaja',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mysore_Palace_WLM_2022_India_18.jpg',
    width: 4496,
    height: 3000,
  }),
  jaipur: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg/1280px-East_facade_Hawa_Mahal_Jaipur_from_ground_level_%28July_2022%29_-_img_01.jpg',
    title: 'Hawa Mahal, Jaipur',
    alt: 'Pink sandstone east facade of Hawa Mahal in Jaipur, Rajasthan',
    artist: 'Chainwit.',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:East_facade_Hawa_Mahal_Jaipur_from_ground_level_(July_2022)_-_img_01.jpg',
    width: 3345,
    height: 2509,
  }),
  manali: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Solang_Valley_%2CManali%2C_Himachal_Pardes%2C_India.JPG/1280px-Solang_Valley_%2CManali%2C_Himachal_Pardes%2C_India.JPG',
    title: 'Solang Valley, Manali',
    alt: 'Himalayan mountain landscape of Solang Valley near Manali, Himachal Pradesh',
    artist: 'Harvinder Chandigarh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Solang_Valley_,Manali,_Himachal_Pardes,_India.JPG',
    width: 4608,
    height: 3456,
  }),
  alleppey: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/Alappuzha_Boat_Beauty_W.jpg/1280px-Alappuzha_Boat_Beauty_W.jpg',
    title: 'Alappuzha backwaters and houseboat',
    alt: 'Traditional houseboat cruising the palm-fringed backwaters of Alleppey (Alappuzha), Kerala',
    artist: 'Augustus Binu',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Alappuzha_Boat_Beauty_W.jpg',
    width: 2500,
    height: 1656,
  }),
  kashmir: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Dal_Lake_Hazratbal_Srinagar.jpg/1280px-Dal_Lake_Hazratbal_Srinagar.jpg',
    title: 'Dal Lake, Srinagar, Kashmir',
    alt: 'Dal Lake with surrounding Himalayan mountains in Srinagar, Jammu and Kashmir',
    artist: 'Suhail Skindar Sofi',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Dal_Lake_Hazratbal_Srinagar.jpg',
    width: 5727,
    height: 3818,
  }),
  hampi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dd/Wide_angle_of_Galigopuram_of_Virupaksha_Temple%2C_Hampi_%2804%29_%28cropped%29.jpg/1280px-Wide_angle_of_Galigopuram_of_Virupaksha_Temple%2C_Hampi_%2804%29_%28cropped%29.jpg',
    title: 'Virupaksha Temple, Hampi',
    alt: 'Wide view of Virupaksha Temple amidst Hampi ruins in Karnataka',
    artist: 'iMahesh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Wide_angle_of_Galigopuram_of_Virupaksha_Temple,_Hampi_(04)_(cropped).jpg',
    width: 6000,
    height: 3000,
  }),
  udaipur: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Udaipur_Lake_India.JPG/1280px-Udaipur_Lake_India.JPG',
    title: 'Lake Pichola, Udaipur',
    alt: 'Lakeside palaces reflected in Lake Pichola in Udaipur, Rajasthan',
    artist: 'Uri Sittan Tripo',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Udaipur_Lake_India.JPG',
    width: 1545,
    height: 1024,
  }),
  varanasi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Dasaswamedh_ghat-varanasi_india-andres_larin.jpg/1280px-Dasaswamedh_ghat-varanasi_india-andres_larin.jpg',
    title: 'Dashashwamedh Ghat, Varanasi',
    alt: 'Historic riverfront steps and boats at Dashashwamedh Ghat in Varanasi, Uttar Pradesh',
    artist: 'Saaremees',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Dasaswamedh_ghat-varanasi_india-andres_larin.jpg',
    width: 4003,
    height: 2992,
  }),
  pondicherry: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8c/Pondicherry-Rock_beach_aerial_view.jpg/1280px-Pondicherry-Rock_beach_aerial_view.jpg',
    title: 'Promenade Beach, Pondicherry',
    alt: 'Coastal shoreline of Promenade (Rock) Beach in Puducherry',
    artist: 'Karthik Easvur',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Pondicherry-Rock_beach_aerial_view.jpg',
    width: 5184,
    height: 3456,
  }),
  agra: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Taj_Mahal_%28Edited%29.jpeg/1280px-Taj_Mahal_%28Edited%29.jpeg',
    title: 'Taj Mahal, Agra',
    alt: 'The white marble Taj Mahal in Agra, Uttar Pradesh',
    artist: 'Yann; edited by Jim Carter',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Taj_Mahal_(Edited).jpeg',
    width: 3840,
    height: 2525,
  }),
  amritsar: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/The_Golden_Temple_of_Amrithsar_7.jpg/1280px-The_Golden_Temple_of_Amrithsar_7.jpg',
    title: 'Golden Temple, Amritsar',
    alt: 'Golden Temple reflected in the sacred pool in Amritsar, Punjab',
    artist: 'Shagil Kannur',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:The_Golden_Temple_of_Amrithsar_7.jpg',
    width: 4176,
    height: 2784,
  }),
  jodhpur: createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/99/Mehrangarh_Fort_sanhita.jpg',
    title: 'Mehrangarh Fort, Jodhpur',
    alt: 'Mehrangarh Fort overlooking Jodhpur in Rajasthan',
    artist: 'Sanhitasinha',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mehrangarh_Fort_sanhita.jpg',
    width: 1280,
    height: 854,
  }),
  jaisalmer: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/47/Jaisalmer_forteresse.jpg/1280px-Jaisalmer_forteresse.jpg',
    title: 'Jaisalmer Fort',
    alt: 'Golden sandstone Jaisalmer Fort rising from the desert in Rajasthan',
    artist: 'Gérard Janot',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'http://creativecommons.org/licenses/by-sa/3.0/',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Jaisalmer_forteresse.jpg',
    width: 2048,
    height: 853,
  }),
  konark: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/47/Konarka_Temple.jpg/1280px-Konarka_Temple.jpg',
    title: 'Konark Sun Temple',
    alt: 'Historic Konark Sun Temple in Odisha',
    artist: 'Subham9423',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Konarka_Temple.jpg',
    width: 2048,
    height: 1366,
  }),
  'chilika lake': createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/94/Birds_eyeview_of_Chilika_Lake.jpg',
    title: 'Chilika Lake, Odisha',
    alt: 'Scenic expanse of Chilika Lake lagoon in Odisha',
    artist: 'Government of Odisha',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Birds_eyeview_of_Chilika_Lake.jpg',
    width: 1200,
    height: 675,
  }),
  thanjavur: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/dd/Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_%28edit%29.jpg/1280px-Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_%28edit%29.jpg',
    title: 'Brihadisvara Temple, Thanjavur',
    alt: 'Illuminated Brihadisvara Temple in Thanjavur, Tamil Nadu',
    artist: 'Rainer Halama / UnpetitproleX',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_(edit).jpg',
    width: 5849,
    height: 3655,
  }),
  mahabalipuram: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/Shore_Temple_-Mamallapuram_-Tamil_Nadu_-N-TN-C55.jpg/1280px-Shore_Temple_-Mamallapuram_-Tamil_Nadu_-N-TN-C55.jpg',
    title: 'Shore Temple, Mahabalipuram',
    alt: 'Ancient Shore Temple along the coast of Mahabalipuram, Tamil Nadu',
    artist: 'Swarna1311',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Shore_Temple_-Mamallapuram_-Tamil_Nadu_-N-TN-C55.jpg',
    width: 4974,
    height: 3316,
  }),
  kanyakumari: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b6/RockMemorial.jpg/1280px-RockMemorial.jpg',
    title: 'Vivekananda Rock Memorial, Kanyakumari',
    alt: 'Vivekananda Rock Memorial standing on the sea rocks off Kanyakumari, Tamil Nadu',
    artist: 'Gan13166',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:RockMemorial.jpg',
    width: 3264,
    height: 2448,
  }),
  rameswaram: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Pamban_Bridge_Train_Passing.jpg/1280px-Pamban_Bridge_Train_Passing.jpg',
    title: 'Pamban Bridge, Rameswaram',
    alt: 'Scenic sea crossing across Pamban Bridge near Rameswaram, Tamil Nadu',
    artist: 'Shaswat Nimesh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Pamban_Bridge_Train_Passing.jpg',
    width: 3395,
    height: 2151,
  }),
  yercaud: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Yercaud_lake.jpg/1280px-Yercaud_lake.jpg',
    title: 'Yercaud Lake',
    alt: 'Scenic Yercaud Lake framed by lush green hills in Tamil Nadu',
    artist: 'Riju K',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Yercaud_lake.jpg',
    width: 3241,
    height: 1658,
  }),
  yelagiri: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/01Yelagiri_Hills.jpg/1280px-01Yelagiri_Hills.jpg',
    title: 'Yelagiri Hills',
    alt: 'Green hill landscape of Yelagiri in Tamil Nadu',
    artist: 'mckaysavage',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:01Yelagiri_Hills.jpg',
    width: 3264,
    height: 2448,
  }),
  coonoor: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/54/Coonoor.JPG/1280px-Coonoor.JPG',
    title: 'Coonoor hills and tea estates',
    alt: 'Scenic green hills of Coonoor in the Nilgiris, Tamil Nadu',
    artist: 'Robinder Uppal',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Coonoor.JPG',
    width: 3888,
    height: 2592,
  }),
  wayanad: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Chembra.jpg/1280px-Chembra.jpg',
    title: 'Chembra Peak, Wayanad',
    alt: 'Rolling misty green ridges of Chembra Peak in Wayanad, Kerala',
    artist: 'Aneesh Jose',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Chembra.jpg',
    width: 3648,
    height: 2048,
  }),
  kochi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Kochi%2C_Fishing_nets_at_sunset%2C_Kerala%2C_India.jpg/1280px-Kochi%2C_Fishing_nets_at_sunset%2C_Kerala%2C_India.jpg',
    title: 'Chinese fishing nets, Fort Kochi',
    alt: 'Traditional Chinese fishing nets silhouetted at sunset in Fort Kochi, Kerala',
    artist: 'Vyacheslav Argenberg',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Kochi,_Fishing_nets_at_sunset,_Kerala,_India.jpg',
    width: 4032,
    height: 2688,
  }),
  varkala: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Varkala_beach_from_above.jpg/1280px-Varkala_beach_from_above.jpg',
    title: 'Varkala Cliff and Beach',
    alt: 'Red laterite cliff overlooking Varkala Beach and the Arabian Sea in Kerala',
    artist: 'Kondephy',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Varkala_beach_from_above.jpg',
    width: 4534,
    height: 3023,
  }),
  kovalam: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Kovalam_beach_trivandrum_kerala.jpg/1280px-Kovalam_beach_trivandrum_kerala.jpg',
    title: 'Kovalam Beach',
    alt: 'Curved sandy bay of Kovalam Beach in Kerala',
    artist: 'Georgeumartin',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Kovalam_beach_trivandrum_kerala.jpg',
    width: 7200,
    height: 3600,
  }),
  bekal: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/Bakel_Fort_Beach_Kasaragod7.jpg/1280px-Bakel_Fort_Beach_Kasaragod7.jpg',
    title: 'Bekal Fort and Beach',
    alt: 'Coastal stone ramparts of Bekal Fort overlooking the Arabian Sea in Kerala',
    artist: 'Vinayaraj',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Bakel_Fort_Beach_Kasaragod7.jpg',
    width: 2592,
    height: 1672,
  }),
  bangalore: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Glasshouse_and_fountain_at_lalbagh.jpg/1280px-Glasshouse_and_fountain_at_lalbagh.jpg',
    title: 'Lalbagh Botanical Garden, Bengaluru',
    alt: 'Historic Glasshouse and fountain at Lalbagh Botanical Garden in Bengaluru',
    artist: 'Muhammad Mahdi Karim',
    license: 'GFDL 1.2',
    licenseUrl: 'http://www.gnu.org/licenses/old-licenses/fdl-1.2.html',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Glasshouse_and_fountain_at_lalbagh.jpg',
    width: 1800,
    height: 1130,
  }),
  gangtok: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Tsongmo_Lake_or_Changu_Lake_-_East_Sikkim.jpg/1280px-Tsongmo_Lake_or_Changu_Lake_-_East_Sikkim.jpg',
    title: 'Tsomgo Lake, Sikkim',
    alt: 'High-altitude alpine Tsomgo Lake surrounded by mountains in Sikkim',
    artist: 'Indrajit Das',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Tsongmo_Lake_or_Changu_Lake_-_East_Sikkim.jpg',
    width: 3888,
    height: 2592,
  }),
  shillong: createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/6/6a/Umiam_Lake_-_by_Vikramjit_Kakati.png',
    title: 'Umiam Lake, Shillong',
    alt: 'Wide scenic view of Umiam Lake near Shillong in Meghalaya',
    artist: 'Vikramjit Kakati',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Umiam_Lake_-_by_Vikramjit_Kakati.png',
    width: 960,
    height: 405,
  }),
  cherrapunji: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/NohKaLikai_Falls_V2_Wiki.jpg/1280px-NohKaLikai_Falls_V2_Wiki.jpg',
    title: 'Nohkalikai Falls, Cherrapunji',
    alt: 'Dramatic plunge of Nohkalikai Falls in Meghalaya',
    artist: 'Vikramjit Kakati',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:NohKaLikai_Falls_V2_Wiki.jpg',
    width: 4216,
    height: 3238,
  }),
  nainital: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/The_Boat_and_The_Lake.jpg/1280px-The_Boat_and_The_Lake.jpg',
    title: 'Naini Lake, Nainital',
    alt: 'Boat gliding on Naini Lake surrounded by hills in Uttarakhand',
    artist: 'Incorelabs',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:The_Boat_and_The_Lake.jpg',
    width: 2592,
    height: 1944,
  }),
  rishikesh: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/Trayambakeshwar_Temple_VK.jpg/1280px-Trayambakeshwar_Temple_VK.jpg',
    title: 'Rishikesh Ganga riverfront',
    alt: 'Riverside temple and Himalayan foothills in Rishikesh, Uttarakhand',
    artist: 'VK1983',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Trayambakeshwar_Temple_VK.jpg',
    width: 5184,
    height: 3888,
  }),
  mussoorie: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Mussoorie_Snow_Over_Dehradun_%2814831297545%29.jpg/1280px-Mussoorie_Snow_Over_Dehradun_%2814831297545%29.jpg',
    title: 'Mussoorie Himalayan view',
    alt: 'Snow-dusted Himalayan ridges seen from Mussoorie, Uttarakhand',
    artist: 'Paul Hamilton',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mussoorie_Snow_Over_Dehradun_(14831297545).jpg',
    width: 1600,
    height: 1110,
  }),
  'valley of flowers national park': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/50/Valley_of_flowers_national_park%2C_Uttarakhand%2C_India_03_%28edit%29.jpg/1280px-Valley_of_flowers_national_park%2C_Uttarakhand%2C_India_03_%28edit%29.jpg',
    title: 'Valley of Flowers National Park',
    alt: 'Alpine wildflower meadow framed by Himalayan peaks in Uttarakhand',
    artist: 'Rohit Sharma / UnpetitproleX',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Valley_of_flowers_national_park,_Uttarakhand,_India_03_(edit).jpg',
    width: 6000,
    height: 4000,
  }),
  shimla: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/The_Ridge_Shimla_5.jpg/1280px-The_Ridge_Shimla_5.jpg',
    title: 'The Ridge, Shimla',
    alt: 'The Ridge overlook and hills in Shimla, Himachal Pradesh',
    artist: 'Virusism',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:The_Ridge_Shimla_5.jpg',
    width: 2416,
    height: 2152,
  }),
  dharamshala: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/McLeod_Ganj_Dharamkot_Dharmsala_Himachal_Pradesh_India_April_2014.jpg/1280px-McLeod_Ganj_Dharamkot_Dharmsala_Himachal_Pradesh_India_April_2014.jpg',
    title: 'Dharamshala and McLeod Ganj',
    alt: 'Dhauladhar mountain backdrop above Dharamshala and McLeod Ganj in Himachal Pradesh',
    artist: 'Rignam Wangkhang',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:McLeod_Ganj_Dharamkot_Dharmsala_Himachal_Pradesh_India_April_2014.jpg',
    width: 4608,
    height: 3072,
  }),
  'spiti valley': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3f/Spiti_River_Kaza_Himachal_Jun18_D72_7232.jpg/1280px-Spiti_River_Kaza_Himachal_Jun18_D72_7232.jpg',
    title: 'Spiti Valley river landscape',
    alt: 'High-altitude Spiti River winding through barren Himalayan mountains',
    artist: 'Timothy A. Gonsalves',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Spiti_River_Kaza_Himachal_Jun18_D72_7232.jpg',
    width: 6000,
    height: 4000,
  }),
  gulmarg: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Ancient_Temple%2C_Gulmarg.jpg/1280px-Ancient_Temple%2C_Gulmarg.jpg',
    title: 'Gulmarg meadow landscape',
    alt: 'Green alpine meadows and mountains in Gulmarg, Jammu and Kashmir',
    artist: 'Anurag Kumar',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Ancient_Temple,_Gulmarg.jpg',
    width: 2000,
    height: 1333,
  }),
  pahalgam: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/LiddarRiverJhelum.jpeg/1280px-LiddarRiverJhelum.jpeg',
    title: 'Lidder River Valley, Pahalgam',
    alt: 'Mountain river flowing through Pahalgam valley in Jammu and Kashmir',
    artist: '',
    license: 'CC0',
    licenseUrl: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:LiddarRiverJhelum.jpeg',
    width: 4032,
    height: 3024,
  }),
  sonamarg: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Sonmarg_rishav7336.jpg/1280px-Sonmarg_rishav7336.jpg',
    title: 'Sonamarg valley',
    alt: 'Scenic alpine valley of Sonamarg in Jammu and Kashmir',
    artist: 'Wikiditot',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Sonmarg_rishav7336.jpg',
    width: 1920,
    height: 1080,
  }),
  leh: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Leh_Palace_2011.jpg/1280px-Leh_Palace_2011.jpg',
    title: 'Leh Palace, Ladakh',
    alt: 'Historic Leh Palace overlooking mountain slopes in Ladakh',
    artist: 'KennyOMG',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Leh_Palace_2011.jpg',
    width: 4129,
    height: 2753,
  }),
  'nubra valley': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/5_Nubra_valley.jpg/1280px-5_Nubra_valley.jpg',
    title: 'Nubra Valley, Ladakh',
    alt: 'Sweeping mountain desert landscape of Nubra Valley in Ladakh',
    artist: 'Addy6697',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:5_Nubra_valley.jpg',
    width: 6000,
    height: 4000,
  }),
  khajuraho: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/1_Khajuraho.jpg/1280px-1_Khajuraho.jpg',
    title: 'Khajuraho Group of Monuments',
    alt: 'Sculpted sandstone temples at Khajuraho, Madhya Pradesh',
    artist: 'PLBechly',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:1_Khajuraho.jpg',
    width: 2435,
    height: 1700,
  }),
  gwalior: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/15/Gwalior_Fort_front.jpg/1280px-Gwalior_Fort_front.jpg',
    title: 'Gwalior Fort',
    alt: 'Hilltop ramparts of Gwalior Fort in Madhya Pradesh',
    artist: 'Anuppyr007',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Gwalior_Fort_front.jpg',
    width: 6000,
    height: 4000,
  }),
  orchha: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/48/Chaturbhuj_Temple%2C_Orchha.jpg/1280px-Chaturbhuj_Temple%2C_Orchha.jpg',
    title: 'Chaturbhuj Temple, Orchha',
    alt: 'Historic Chaturbhuj Temple skyline in Orchha, Madhya Pradesh',
    artist: 'Yann (talk)',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Chaturbhuj_Temple,_Orchha.jpg',
    width: 4320,
    height: 3240,
  }),
  pachmarhi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Pachmarhi_valley_Madhya_Pradesh_INDIA.jpg/1280px-Pachmarhi_valley_Madhya_Pradesh_INDIA.jpg',
    title: 'Pachmarhi valley',
    alt: 'Forested Satpura hill valley view at Pachmarhi, Madhya Pradesh',
    artist: 'Abhayashok',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Pachmarhi_valley_Madhya_Pradesh_INDIA.jpg',
    width: 1600,
    height: 1200,
  }),
  'ajanta and ellora caves': createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/c/c3/Ajanta_%2863%29.jpg',
    title: 'Ajanta Caves',
    alt: 'Rock-cut Buddhist monuments curving along the cliff at Ajanta Caves, Maharashtra',
    artist: 'Soman',
    license: 'CC BY 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.5',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Ajanta_(63).jpg',
    width: 1280,
    height: 960,
  }),
  mahabaleshwar: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/MAHABALESWAR_LANDSCAPE.jpg/1280px-MAHABALESWAR_LANDSCAPE.jpg',
    title: 'Mahabaleshwar hills',
    alt: 'Western Ghats valley panorama from Mahabaleshwar, Maharashtra',
    artist: 'Amitban77',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:MAHABALESWAR_LANDSCAPE.jpg',
    width: 5400,
    height: 3000,
  }),
  lonavala: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/60/Tiger_Valley_Bridge_view_3.jpg/1280px-Tiger_Valley_Bridge_view_3.jpg',
    title: 'Tiger Valley, Lonavala',
    alt: 'Lush green Western Ghats valley in Lonavala, Maharashtra',
    artist: 'Cppfront',
    license: 'CC0',
    licenseUrl: 'http://creativecommons.org/publicdomain/zero/1.0/deed.en',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Tiger_Valley_Bridge_view_3.jpg',
    width: 4032,
    height: 3024,
  }),
  'kaziranga national park': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fe/Beauty_of_Kaziranga_National_Park.jpg/1280px-Beauty_of_Kaziranga_National_Park.jpg',
    title: 'Kaziranga National Park',
    alt: 'Floodplain wetlands and wildlife habitat at Kaziranga National Park, Assam',
    artist: 'Diganta Talukdar',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Beauty_of_Kaziranga_National_Park.jpg',
    width: 3000,
    height: 2000,
  }),
  tawang: createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/9/92/TawangMonastery.jpg',
    title: 'Tawang Monastery',
    alt: 'Hilltop Tawang Monastery in Arunachal Pradesh',
    artist: 'Rumelade',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:TawangMonastery.jpg',
    width: 1024,
    height: 664,
  }),
  'loktak lake': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/The_Loktak_Lake.jpg/1280px-The_Loktak_Lake.jpg',
    title: 'Loktak Lake, Manipur',
    alt: 'Floating phumdis across Loktak Lake in Manipur',
    artist: 'Sudiptorana',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:The_Loktak_Lake.jpg',
    width: 1600,
    height: 1044,
  }),
  'dzukou valley': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Breathtaking_beauty_of_Dzukou_Valley_in_Manipur-Nagaland_border_%28edit%29.jpg/1280px-Breathtaking_beauty_of_Dzukou_Valley_in_Manipur-Nagaland_border_%28edit%29.jpg',
    title: 'Dzukou Valley',
    alt: 'Emerald undulating ridges of Dzukou Valley in Nagaland',
    artist: 'Samudra Bikash Hazarika / UnpetitproleX',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Breathtaking_beauty_of_Dzukou_Valley_in_Manipur-Nagaland_border_(edit).jpg',
    width: 4499,
    height: 2530,
  }),
  kutch: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b2/Rann_of_Kutch_-_White_Desert.jpg/1280px-Rann_of_Kutch_-_White_Desert.jpg',
    title: 'Great Rann of Kutch',
    alt: 'White salt flat horizon at the Great Rann of Kutch in Gujarat',
    artist: 'Superfast1111',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Rann_of_Kutch_-_White_Desert.jpg',
    width: 2592,
    height: 1944,
  }),
  somnath: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Somanath_mandir_%28cropped%29.jpg/1280px-Somanath_mandir_%28cropped%29.jpg',
    title: 'Somnath Temple',
    alt: 'Somnath Temple along the Arabian Sea coast in Gujarat',
    artist: 'B. SurajPatro1997',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Somanath_mandir_(cropped).jpg',
    width: 5712,
    height: 4497,
  }),
  dwarka: createCuratedPhoto({
    url: 'https://upload.wikimedia.org/wikipedia/commons/0/0c/Dwarakadheesh_Temple%2C_2014.jpg',
    title: 'Dwarkadhish Temple, Dwarka',
    alt: 'Towering spires of Dwarkadhish Temple in Dwarka, Gujarat',
    artist: 'Vishnupranay.k',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Dwarakadheesh_Temple,_2014.jpg',
    width: 1024,
    height: 768,
  }),
  gandikota: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Indian_Grand_Canyon_Sudhakar_Bichali.jpg/1280px-Indian_Grand_Canyon_Sudhakar_Bichali.jpg',
    title: 'Gandikota canyon',
    alt: 'Pennar River gorge at Gandikota in Andhra Pradesh',
    artist: 'Sudhakarbichali',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Indian_Grand_Canyon_Sudhakar_Bichali.jpg',
    width: 1920,
    height: 1068,
  }),
  'borra caves': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Borra_caves%2C_Viskhapatnam.jpg/1280px-Borra_caves%2C_Viskhapatnam.jpg',
    title: 'Borra Caves, Araku Valley',
    alt: 'Illuminated limestone formations inside Borra Caves, Andhra Pradesh',
    artist: 'Apy Seth',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Borra_caves,_Viskhapatnam.jpg',
    width: 5312,
    height: 2988,
  }),
  'chitrakote falls': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Chitrakot_waterfalls.JPG/1280px-Chitrakot_waterfalls.JPG',
    title: 'Chitrakote Falls',
    alt: 'Wide horseshoe cascade of Chitrakote Falls in Chhattisgarh',
    artist: 'Iamg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'http://creativecommons.org/licenses/by-sa/3.0/',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Chitrakot_waterfalls.JPG',
    width: 2048,
    height: 1536,
  }),
  ranchi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Hundru_Falls%2C_Jharkhand%2C_India_4.jpg/1280px-Hundru_Falls%2C_Jharkhand%2C_India_4.jpg',
    title: 'Hundru Falls, Ranchi',
    alt: 'Scenic Hundru Falls near Ranchi in Jharkhand',
    artist: 'Kingshuk Mondal',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Hundru_Falls,_Jharkhand,_India_4.jpg',
    width: 4000,
    height: 3000,
  }),
  kurukshetra: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d9/Holy_pic_kkr.jpg/1280px-Holy_pic_kkr.jpg',
    title: 'Brahma Sarovar, Kurukshetra',
    alt: 'Waterfront pavilions at Brahma Sarovar in Kurukshetra, Haryana',
    artist: 'Sid Sharma5911',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Holy_pic_kkr.jpg',
    width: 4096,
    height: 3072,
  }),
  agartala: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Ujjayanta_palace_Tripura_State_Museum_Agartala_India.jpg/1280px-Ujjayanta_palace_Tripura_State_Museum_Agartala_India.jpg',
    title: 'Ujjayanta Palace, Agartala',
    alt: 'White domes and gardens of Ujjayanta Palace in Agartala, Tripura',
    artist: 'Sharada Prasad CS',
    license: 'CC BY 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Ujjayanta_palace_Tripura_State_Museum_Agartala_India.jpg',
    width: 5602,
    height: 3955,
  }),
  neermahal: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/38/Neer_Mahal%2C_the_water_palace_of_Tripura_02.jpg/1280px-Neer_Mahal%2C_the_water_palace_of_Tripura_02.jpg',
    title: 'Neermahal, Tripura',
    alt: 'Water palace of Neermahal rising from Rudrasagar Lake in Tripura',
    artist: 'Kingshuk Mondal',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Neer_Mahal,_the_water_palace_of_Tripura_02.jpg',
    width: 5904,
    height: 3936,
  }),
  kolkata: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Victoria_Memorial_situated_in_Kolkata.jpg/1280px-Victoria_Memorial_situated_in_Kolkata.jpg',
    title: 'Victoria Memorial, Kolkata',
    alt: 'White marble Victoria Memorial in Kolkata, West Bengal',
    artist: 'Subhrajyoti07',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Victoria_Memorial_situated_in_Kolkata.jpg',
    width: 12725,
    height: 5694,
  }),
  kalimpong: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/88/View_of_Kalimpong%2C_India.jpg/1280px-View_of_Kalimpong%2C_India.jpg',
    title: 'Kalimpong hills',
    alt: 'Mountain valley landscape of Kalimpong, West Bengal',
    artist: 'Bernard Gagnon',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:View_of_Kalimpong,_India.jpg',
    width: 3217,
    height: 2145,
  }),
  sundarbans: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Save_the_sundarbans_20.jpg/1280px-Save_the_sundarbans_20.jpg',
    title: 'Sundarbans mangrove forest',
    alt: 'Lush mangrove waterways in the Sundarbans, West Bengal',
    artist: 'Shihabur Rahman',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Save_the_sundarbans_20.jpg',
    width: 5184,
    height: 3456,
  }),
  delhi: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Delhi_fort.jpg/1280px-Delhi_fort.jpg',
    title: 'Red Fort, Delhi',
    alt: 'Sandstone ramparts of the Red Fort in Delhi',
    artist: 'PerSona77',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Delhi_fort.jpg',
    width: 4242,
    height: 1949,
  }),
  ayodhya: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/de/Shri_Ram_Janambhoomi_Mandir%2C_Ayodhya_Dham.jpg/1280px-Shri_Ram_Janambhoomi_Mandir%2C_Ayodhya_Dham.jpg',
    title: 'Ram Mandir, Ayodhya',
    alt: 'Shri Ram Janambhoomi Mandir architecture in Ayodhya, Uttar Pradesh',
    artist: "Prime Minister's Office",
    license: 'GODL-India',
    licenseUrl: 'https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Shri_Ram_Janambhoomi_Mandir,_Ayodhya_Dham.jpg',
    width: 2200,
    height: 1662,
  }),
  'swaraj dweep': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Radha_Nagar_beach%2C_Havelock_Island%2C_Andamn%2C_India-_Sun_set_view.jpg/1280px-Radha_Nagar_beach%2C_Havelock_Island%2C_Andamn%2C_India-_Sun_set_view.jpg',
    title: 'Radhanagar Beach, Swaraj Dweep',
    alt: 'Sunset over Radhanagar Beach on Swaraj Dweep (Havelock Island), Andaman Islands',
    artist: 'Harvinder Chandigarh',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Radha_Nagar_beach,_Havelock_Island,_Andamn,_India-_Sun_set_view.jpg',
    width: 4608,
    height: 3456,
  }),
  'sri vijaya puram': createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fe/Front_View_of_Cellular_Jail%2C_Port_Blair.JPG/1280px-Front_View_of_Cellular_Jail%2C_Port_Blair.JPG',
    title: 'Cellular Jail, Sri Vijaya Puram',
    alt: 'Historic Cellular Jail facade in Sri Vijaya Puram (Port Blair), Andaman Islands',
    artist: 'Jomesh',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Front_View_of_Cellular_Jail,_Port_Blair.JPG',
    width: 3872,
    height: 2592,
  }),
  chandigarh: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Chandigarh_Rock_Garden_4.jpg/1280px-Chandigarh_Rock_Garden_4.jpg',
    title: 'Rock Garden of Chandigarh',
    alt: 'Sculpted courtyard pathways at the Rock Garden of Chandigarh',
    artist: 'Ijon',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Chandigarh_Rock_Garden_4.jpg',
    width: 3264,
    height: 2448,
  }),
  madurai: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/India_Meenakshi_Temple.jpg/1280px-India_Meenakshi_Temple.jpg',
    title: 'Meenakshi Amman Temple, Madurai',
    alt: 'Colorful sculpted gopuram tower of Meenakshi Amman Temple in Madurai, Tamil Nadu',
    artist: 'Ashok666',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:India_Meenakshi_Temple.jpg',
    width: 2304,
    height: 1996,
  }),
  valparai: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Tea_Estates_in_Valparai.jpg/1280px-Tea_Estates_in_Valparai.jpg',
    title: 'Tea estates in Valparai',
    alt: 'Rolling emerald tea plantations across the Anamalai hills of Valparai, Tamil Nadu',
    artist: 'Kkdi63',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Tea_Estates_in_Valparai.jpg',
    width: 4096,
    height: 3072,
  }),
  kumbakonam: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/A_different_view_of_Airavatesvara_Temple.jpg/1280px-A_different_view_of_Airavatesvara_Temple.jpg',
    title: 'Airavatesvara Temple, Kumbakonam',
    alt: 'Chola-era stone architecture of Airavatesvara Temple near Kumbakonam, Tamil Nadu',
    artist: 'Supraja kannan',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:A_different_view_of_Airavatesvara_Temple.jpg',
    width: 8000,
    height: 6000,
  }),
  tiruchirappalli: createCuratedPhoto({
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/99/Ranganathaswamy_temple_tiruchirappalli.jpg/1280px-Ranganathaswamy_temple_tiruchirappalli.jpg',
    title: 'Sri Ranganathaswamy Temple, Tiruchirappalli',
    alt: 'Colorful sculpted gopurams of Sri Ranganathaswamy Temple in Srirangam, Tiruchirappalli',
    artist: 'RUPESH MAURYA',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Ranganathaswamy_temple_tiruchirappalli.jpg',
    width: 4435,
    height: 3325,
  }),
})

// Curated scenic landmark Wikipedia titles for dynamic lookup across all Indian states/UTs.
// Used when a destination is not in CURATED_PHOTOS above.
const SCENIC_LANDMARK_TITLES = Object.freeze({
  // Andhra Pradesh
  'araku valley': ['Araku Valley', 'Borra Caves'],
  visakhapatnam: ['Kailasagiri', 'Rushikonda Beach', 'Visakhapatnam'],
  tirupati: ['Venkateswara Temple, Tirumala', 'Tirumala'],
  lepakshi: ['Veerabhadra Temple, Lepakshi'],
  'horsley hills': ['Horsley Hills'],
  amaravati: ['Amaravati, Andhra Pradesh'],
  konaseema: ['Konaseema'],
  // Arunachal Pradesh
  ziro: ['Ziro', 'Ziro Valley'],
  mechuka: ['Mechuka'],
  dirang: ['Dirang'],
  bomdila: ['Bomdila Monastery'],
  'namdapha national park': ['Namdapha National Park'],
  itanagar: ['Ita Fort', 'Ganga Lake (Arunachal Pradesh)'],
  // Assam
  majuli: ['Majuli'],
  guwahati: ['Kamakhya Temple', 'Umananda Island'],
  'manas national park': ['Manas National Park'],
  sivasagar: ['Rang Ghar', 'Talatal Ghar'],
  tezpur: ['Agnigarh'],
  haflong: ['Haflong'],
  jorhat: ['Jorhat'],
  // Bihar
  'bodh gaya': ['Mahabodhi Temple', 'Bodh Gaya'],
  nalanda: ['Nalanda mahavihara', 'Nalanda'],
  rajgir: ['Vishwa Shanti Stupa, Rajgir', 'Rajgir'],
  patna: ['Golghar', 'Bihar Museum'],
  vaishali: ['Vaishali (ancient city)'],
  pawapuri: ['Jal Mandir, Pawapuri'],
  'valmiki tiger reserve': ['Valmiki National Park'],
  // Chhattisgarh
  'kanger valley national park': ['Kanger Ghati National Park'],
  mainpat: ['Mainpat'],
  sirpur: ['Lakshmana Temple, Sirpur'],
  'barnawapara wildlife sanctuary': ['Barnawapara Wildlife Sanctuary'],
  dongargarh: ['Bambleshwari Temple'],
  // Goa
  panaji: ['Fontainhas, Panaji', 'Panaji'],
  'dudhsagar falls': ['Dudhsagar Falls'],
  'divar island': ['Divar'],
  fontainhas: ['Fontainhas, Panaji'],
  agonda: ['Agonda'],
  'chorla ghats': ['Chorla Ghat'],
  // Gujarat
  ahmedabad: ['Sabarmati Ashram', 'Sidi Saiyyed Mosque'],
  'gir national park': ['Gir National Park'],
  saputara: ['Saputara'],
  kevadia: ['Statue of Unity'],
  'champaner-pavagadh': ['Champaner-Pavagadh Archaeological Park'],
  dholavira: ['Dholavira'],
  // Haryana
  'sultanpur national park': ['Sultanpur National Park'],
  'morni hills': ['Morni'],
  pinjore: ['Yadavindra Gardens'],
  panipat: ['Panipat'],
  fatehabad: ['Fatehabad, Haryana'],
  'damdama lake': ['Damdama Lake'],
  // Himachal Pradesh
  dalhousie: ['Dalhousie, India'],
  kasauli: ['Kasauli'],
  'tirthan valley': ['Great Himalayan National Park'],
  chamba: ['Chamba, Himachal Pradesh'],
  kullu: ['Kullu Valley', 'Kullu'],
  // Jharkhand
  deoghar: ['Baidyanath Temple'],
  'betla national park': ['Betla National Park'],
  netarhat: ['Netarhat'],
  jamshedpur: ['Jubilee Park, Jamshedpur', 'Dimna Lake'],
  'parasnath hills': ['Shikharji', 'Parasnath'],
  'dassam falls': ['Dassam Falls'],
  // Karnataka
  gokarna: ['Gokarna beach', 'Gokarna, Karnataka'],
  udupi: ['Malpe Beach', 'Udupi Sri Krishna Matha'],
  sakleshpur: ['Manjarabad Fort', 'Bisle'],
  dandeli: ['Dandeli Wildlife Sanctuary', 'Kali River (Karnataka)'],
  badami: ['Bhutanatha group of temples, Badami', 'Badami'],
  srirangapatna: ['Ranganathaswamy Temple, Srirangapatna'],
  kushalnagar: ['Namdroling Monastery'],
  honnavar: ['Honnavar'],
  kanchipuram: ['Ekambareswarar Temple'],
  vellore: ['Vellore Fort'],
  athirappilly: ['Athirappilly Falls'],
  kumarakom: ['Kumarakom'],
  kovalam: ['Kovalam'],
  'jog falls': ['Jog Falls'],
  'belur and halebidu': ['Hoysaleswara Temple'],
  kabini: ['Nagarhole National Park', 'Kabini River'],
  murudeshwar: ['Murudeshwar'],
  chitradurga: ['Chitradurga Fort'],
  // Kerala
  thekkady: ['Periyar National Park'],
  thrissur: ['Vadakkunnathan Temple'],
  vagamon: ['Vagamon'],
  // Madhya Pradesh
  'kanha national park': ['Kanha Tiger Reserve'],
  'bandhavgarh national park': ['Bandhavgarh National Park'],
  bhopal: ['Bhojtal'],
  ujjain: ['Mahakaleshwar Jyotirlinga'],
  sanchi: ['Sanchi'],
  jabalpur: ['Dhuandhar Falls', 'Bhedaghat'],
  // Maharashtra
  mumbai: ['Marine Drive, Mumbai', 'Chhatrapati Shivaji Terminus'],
  pune: ['Shaniwar Wada', 'Aga Khan Palace'],
  nashik: ['Trimbakeshwar Shiva Temple', 'Nashik'],
  'tadoba-andhari tiger reserve': ['Tadoba Andhari Tiger Reserve'],
  alibaug: ['Kolaba Fort', 'Alibaug'],
  ratnagiri: ['Ganpatipule', 'Ratnagiri'],
  shirdi: ['Sai Baba of Shirdi'],
  kolhapur: ['Mahalakshmi Temple, Kolhapur'],
  // Manipur
  imphal: ['Kangla Fort'],
  ukhrul: ['Shirui Kashung Peak', 'Ukhrul'],
  'keibul lamjao national park': ['Keibul Lamjao National Park'],
  moirang: ['Moirang'],
  andro: ['Andro, Manipur'],
  // Meghalaya
  dawki: ['Umngot river', 'Dawki'],
  mawlynnong: ['Mawlynnong', 'Living root bridge'],
  jowai: ['Krang Suri Falls', 'Jowai'],
  nongriat: ['Living root bridge', 'Nongriat'],
  mawsynram: ['Mawsynram'],
  // Mizoram
  aizawl: ['Durtlang Hills', 'Aizawl'],
  reiek: ['Reiek'],
  hmuifang: ['Hmuifang'],
  champhai: ['Champhai'],
  'vantawng falls': ['Vantawng Falls'],
  lunglei: ['Lunglei'],
  // Nagaland
  kohima: ['Kohima War Cemetery', 'Dzukou Valley'],
  khonoma: ['Khonoma'],
  mokokchung: ['Mokokchung'],
  mon: ['Mon, Nagaland'],
  tuophema: ['Tuophema'],
  dimapur: ['Kachari Ruins'],
  // Odisha
  puri: ['Puri Beach', 'Jagannath Temple, Puri'],
  bhubaneswar: ['Lingaraja Temple'],
  'similipal national park': ['Similipal National Park'],
  'bhitarkanika national park': ['Bhitarkanika National Park'],
  gopalpur: ['Gopalpur, Odisha'],
  hirakud: ['Hirakud Dam'],
  // Punjab
  'anandpur sahib': ['Virasat-e-Khalsa', 'Anandpur Sahib'],
  patiala: ['Qila Mubarak'],
  kapurthala: ['Jagatjit Palace'],
  'harike wetland': ['Harike Wetland'],
  bathinda: ['Qila Mubarak, Bathinda'],
  'sultanpur lodhi': ['Sultanpur Lodhi'],
  // Rajasthan
  pushkar: ['Pushkar Lake'],
  'ranthambore national park': ['Ranthambore National Park', 'Ranthambore Fort'],
  bikaner: ['Junagarh Fort'],
  chittorgarh: ['Chittorgarh Fort'],
  'mount abu': ['Nakki Lake', 'Dilwara Temples'],
  bundi: ['Taragarh Fort, Bundi', 'Bundi'],
  ajmer: ['Ana Sagar Lake', 'Ajmer'],
  // Sikkim
  pelling: ['Pemayangtse Monastery', 'Pelling'],
  lachung: ['Yumthang Valley', 'Lachung'],
  'yumthang valley': ['Yumthang Valley'],
  namchi: ['Samdruptse Hill', 'Namchi'],
  ravangla: ['Buddha Park of Ravangla'],
  zuluk: ['Zuluk'],
  // Tamil Nadu
  madurai: ['Meenakshi Temple', 'Thirumalai Nayakkar Mahal'],
  valparai: ['Valparai'],
  chennai: ['Marina Beach', 'Kapaleeshwarar Temple'],
  kumbakonam: ['Airavatesvara Temple', 'Mahamaham tank'],
  tiruchirappalli: ['Sri Ranganathaswamy Temple, Srirangam', 'Tiruchirappalli Rock Fort'],
  hogenakkal: ['Hogenakkal Falls'],
  // Telangana
  hyderabad: ['Golconda Fort', 'Hussain Sagar'],
  warangal: ['Thousand Pillar Temple', 'Warangal Fort'],
  ramappa: ['Ramappa Temple'],
  'nagarjuna sagar': ['Nagarjuna Sagar Dam'],
  'ananthagiri hills': ['Ananthagiri Hills'],
  basara: ['Gnana Saraswati Temple, Basar'],
  medak: ['Medak Cathedral'],
  bhadrachalam: ['Bhadrachalam Temple'],
  // Tripura
  unakoti: ['Unakoti'],
  'jampui hills': ['Jampui Hills'],
  'udaipur::tripura': ['Tripura Sundari Temple'],
  'udaipur tripura': ['Tripura Sundari Temple'],
  'sepahijala wildlife sanctuary': ['Sepahijala Wildlife Sanctuary'],
  // Uttar Pradesh
  lucknow: ['Rumi Darwaza', 'Bara Imambara'],
  'mathura and vrindavan': ['Prem Mandir, Vrindavan', 'Vrindavan'],
  prayagraj: ['Triveni Sangam', 'Allahabad Fort'],
  sarnath: ['Dhamek Stupa'],
  'dudhwa national park': ['Dudhwa National Park'],
  kushinagar: ['Mahaparinirvana Temple, Kushinagar'],
  chitrakoot: ['Chitrakoot, Uttar Pradesh'],
  // Uttarakhand
  haridwar: ['Har Ki Pauri'],
  'jim corbett national park': ['Jim Corbett National Park'],
  auli: ['Auli, Uttarakhand'],
  chopta: ['Chopta', 'Tungnath'],
  almora: ['Almora'],
  ranikhet: ['Ranikhet'],
  // West Bengal
  darjeeling: ['Darjeeling Himalayan Railway', 'Tiger Hill, Darjeeling'],
  shantiniketan: ['Santiniketan'],
  dooars: ['Dooars'],
  digha: ['Digha'],
  murshidabad: ['Hazarduari Palace'],
  bishnupur: ['Bishnupur, Bankura'],
  // Andaman and Nicobar Islands
  'shaheed dweep': ['Shaheed Dweep'],
  'baratang island': ['Baratang Island'],
  'ross island': ['Netaji Subhas Chandra Bose Island'],
  'long island': ['Long Island, Andaman'],
  // Dadra and Nagar Haveli and Daman and Diu
  diu: ['Diu Fort', 'Nagoa Beach'],
  daman: ['Moti Daman', 'Daman, India'],
  silvassa: ['Silvassa'],
  // Delhi
  'mehrauli archaeological park': ['Mehrauli Archaeological Park'],
  // Jammu and Kashmir
  jammu: ['Bahu Fort', 'Raghunath Temple'],
  patnitop: ['Patnitop'],
  yusmarg: ['Yusmarg'],
  // Ladakh
  'pangong lake': ['Pangong Tso'],
  zanskar: ['Zanskar Valley', 'Zanskar'],
  kargil: ['Kargil War Memorial', 'Kargil'],
  // Lakshadweep
  agatti: ['Lakshadweep', 'Agatti Island'],
  bangaram: ['Bangaram Atoll', 'Lakshadweep'],
  kavaratti: ['Kavaratti', 'Lakshadweep'],
  minicoy: ['Minicoy'],
  // Puducherry
  auroville: ['Matrimandir', 'Auroville'],
  karaikal: ['Karaikal'],
  mahe: ['Mahé, India'],
})

function cleanText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .replace(/&/g, ' and ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('en-IN')
}

export function normalizeDestinationKey(destinationName, stateName = '') {
  const raw = String(destinationName ?? '').trim()
  if (!raw) return ''

  const parts = raw.split(',').map((part) => cleanText(part)).filter(Boolean)
  const primary = parts[0] || ''
  const trailingState = parts.length > 1 && INDIAN_STATE_NAMES.has(parts[parts.length - 1])
    ? parts[parts.length - 1]
    : ''
  const cleanState = cleanText(stateName) || trailingState

  if (cleanState) {
    const stateQualified = `${primary}::${cleanState}`
    if (SCENIC_LANDMARK_TITLES[stateQualified] || CURATED_PHOTOS[stateQualified]) {
      return stateQualified
    }
    const combinedSpace = `${primary} ${cleanState}`
    if (SCENIC_LANDMARK_TITLES[combinedSpace] || CURATED_PHOTOS[combinedSpace]) {
      return combinedSpace
    }
  }

  return primary || cleanText(raw)
}

export function resolveDestinationAlias(destinationName, stateName = '') {
  const key = normalizeDestinationKey(destinationName, stateName)
  if (!key) return ''
  return DESTINATION_ALIASES[key] || key
}

export function formatAttributionText(image) {
  if (!image) return ''
  const parts = []
  if (image.artist) parts.push(image.artist)
  if (image.license) parts.push(image.license)
  return parts.join(' · ')
}

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    return null
  }
  return null
}

let storageLoaded = false
function loadPersistentCache() {
  if (storageLoaded) return
  storageLoaded = true
  const storage = getStorage()
  if (!storage) return

  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return
    const now = Date.now()
    for (const [key, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= now) {
        continue
      }
      MEMORY_CACHE.set(key, Promise.resolve(entry.value ?? null))
    }
  } catch {
    // Ignore corrupted cache entries.
  }
}

function savePersistentCacheEntry(key, value) {
  const storage = getStorage()
  if (!storage) return

  try {
    const raw = storage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const now = Date.now()
    const next = {}

    for (const [existingKey, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt > now) {
        next[existingKey] = entry
      }
    }

    next[key] = {
      value: value ?? null,
      expiresAt: now + (value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
    }

    // Keep storage compact.
    const keys = Object.keys(next)
    if (keys.length > 150) {
      keys.slice(0, keys.length - 150).forEach((oldKey) => {
        delete next[oldKey]
      })
    }

    storage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function clearDestinationImageCache() {
  MEMORY_CACHE.clear()
  storageLoaded = false
  const storage = getStorage()
  try {
    storage?.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage errors.
  }
}

export function isAcceptableImageCandidate(candidate = {}) {
  const url = String(candidate.url ?? '').trim()
  if (!/^https?:\/\//i.test(url)) return false

  if (/\.(svg|gif|tif|tiff|pdf)(\?|$)/i.test(url)) {
    return false
  }

  const mime = String(candidate.mime ?? '').toLocaleLowerCase('en-IN')
  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    return false
  }

  const license = String(candidate.license ?? '')
  if (license && REJECTED_LICENSE_PATTERNS.some((pattern) => pattern.test(license))) {
    return false
  }

  const textToInspect = [
    candidate.fileTitle || '',
    candidate.title || '',
    candidate.description || '',
    url.split('/').pop()?.split('?')[0] || '',
  ]
    .join(' ')
    .replace(/[_-]+/g, ' ')

  if (REJECTED_TITLE_PATTERNS.some((pattern) => pattern.test(textToInspect))) {
    return false
  }

  const width = Number(candidate.width)
  const height = Number(candidate.height)
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
    if (width < 500 || height < 300) {
      return false
    }
    const ratio = width / height
    if (ratio < 1.05 || ratio > 2.65) {
      return false
    }
  }

  return true
}

function scoreImageCandidate(candidate, queryTerms = []) {
  let score = 0
  const text = `${candidate.fileTitle || ''} ${candidate.title || ''} ${candidate.description || ''}`
    .toLocaleLowerCase('en-IN')

  if (SCENIC_KEYWORDS_PATTERN.test(text)) score += 25
  for (const term of queryTerms) {
    if (term.length >= 3 && text.includes(term)) score += 12
  }

  const width = Number(candidate.width)
  const height = Number(candidate.height)
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
    const ratio = width / height
    if (ratio >= 1.25 && ratio <= 1.95) score += 20
    else if (ratio >= 1.1 && ratio <= 2.3) score += 10
    if (width >= 1000) score += 10
  }

  if (/jpeg|jpg/i.test(String(candidate.mime || candidate.url || ''))) score += 5
  return score
}

// Polite concurrency-limited queue to avoid triggering Wikimedia HTTP 429 rate limits.
let activeRequests = 0
let lastRequestAt = 0
let rateLimitedUntil = 0
const pendingQueue = []

function pumpQueue() {
  if (activeRequests >= MAX_CONCURRENT_REQUESTS || pendingQueue.length === 0) {
    return
  }

  const now = Date.now()
  if (now < rateLimitedUntil) {
    const waitMs = Math.max(50, rateLimitedUntil - now)
    setTimeout(pumpQueue, waitMs)
    return
  }

  const elapsed = now - lastRequestAt
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    setTimeout(pumpQueue, MIN_REQUEST_INTERVAL_MS - elapsed)
    return
  }

  const job = pendingQueue.shift()
  if (!job) return

  activeRequests += 1
  lastRequestAt = Date.now()

  Promise.resolve()
    .then(job.task)
    .then(job.resolve, job.reject)
    .finally(() => {
      activeRequests -= 1
      pumpQueue()
    })
}

function enqueueNetworkTask(task) {
  return new Promise((resolve, reject) => {
    pendingQueue.push({ task, resolve, reject })
    pumpQueue()
  })
}

async function fetchJsonWithTimeout(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  if (response.status === 429) {
    rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS
    const error = new Error('Wikimedia rate limit reached')
    error.status = 429
    throw error
  }

  if (!response.ok) {
    const error = new Error(`Image lookup failed (${response.status})`)
    error.status = response.status
    throw error
  }

  return response.json()
}

function normalizeCommonsUrl(url) {
  return String(url ?? '').split('?')[0]
}

async function fetchWikipediaSummaryImage(title, destinationLabel, fetchImpl) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`
  const data = await enqueueNetworkTask(() => fetchJsonWithTimeout(url, fetchImpl))

  if (!data || data.type === 'disambiguation') {
    return null
  }

  const source = data.thumbnail?.source || data.originalimage?.source
  const width = data.thumbnail?.width || data.originalimage?.width
  const height = data.thumbnail?.height || data.originalimage?.height

  const candidate = {
    url: normalizeCommonsUrl(source),
    title: data.title || title,
    fileTitle: decodeURIComponent(String(source || '').split('/').pop()?.split('?')[0] || ''),
    description: data.description || data.extract || '',
    width,
    height,
  }

  if (!isAcceptableImageCandidate(candidate)) {
    return null
  }

  // Prefer higher-resolution thumbnail URL when Wikipedia returned a tiny default thumbnail.
  let finalUrl = candidate.url
  if (
    data.originalimage?.source
    && Number(width) < 800
    && Number(data.originalimage.width) >= 800
    && isAcceptableImageCandidate({
      ...candidate,
      url: normalizeCommonsUrl(data.originalimage.source),
      width: data.originalimage.width,
      height: data.originalimage.height,
    })
  ) {
    finalUrl = normalizeCommonsUrl(data.originalimage.source)
  }

  return {
    url: finalUrl,
    title: data.title || title,
    alt: `Scenic view of ${data.title || destinationLabel}`,
    artist: '',
    license: 'Wikimedia / Wikipedia',
    licenseUrl: 'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia',
    attribution: 'Wikimedia / Wikipedia',
    sourceUrl: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    width: Number(width) || undefined,
    height: Number(height) || undefined,
    source: 'wikipedia-summary',
    isFallback: false,
  }
}

async function fetchCommonsSearchImage(searchQuery, destinationLabel, queryTerms, fetchImpl) {
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php')
  apiUrl.searchParams.set('action', 'query')
  apiUrl.searchParams.set('format', 'json')
  apiUrl.searchParams.set('origin', '*')
  apiUrl.searchParams.set('generator', 'search')
  apiUrl.searchParams.set('gsrnamespace', '6')
  apiUrl.searchParams.set('gsrlimit', '8')
  apiUrl.searchParams.set('gsrsearch', `${searchQuery} filetype:bitmap`)
  apiUrl.searchParams.set('prop', 'imageinfo')
  apiUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata')
  apiUrl.searchParams.set('iiurlwidth', '1280')

  const data = await enqueueNetworkTask(() => fetchJsonWithTimeout(apiUrl.toString(), fetchImpl))
  const pages = Object.values(data?.query?.pages ?? {})

  const validCandidates = []
  for (const page of pages) {
    const info = page?.imageinfo?.[0]
    if (!info) continue
    const ext = info.extmetadata ?? {}
    const license = stripHtml(ext.LicenseShortName?.value || '')
    const artist = stripHtml(ext.Artist?.value || '').slice(0, 80)
    const description = stripHtml(ext.ImageDescription?.value || '')
    const fileTitle = String(page.title ?? '').replace(/^File:/i, '')
    const url = normalizeCommonsUrl(info.thumburl || info.url)

    const candidate = {
      url,
      fileTitle,
      title: fileTitle.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '),
      description,
      mime: info.mime,
      width: info.width,
      height: info.height,
      artist,
      license,
      licenseUrl: ext.LicenseUrl?.value || '',
      sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title ?? '').replace(/ /g, '_'))}`,
    }

    if (!isAcceptableImageCandidate(candidate)) {
      continue
    }

    // Relevance check: require at least one core destination/landmark term in the file title or description.
    const combinedText = `${candidate.title} ${candidate.description}`.toLocaleLowerCase('en-IN')
    const hasRelevantMatch = queryTerms.some((term) => term.length >= 3 && combinedText.includes(term))
    if (!hasRelevantMatch) {
      continue
    }

    validCandidates.push({
      candidate,
      score: scoreImageCandidate(candidate, queryTerms),
    })
  }

  if (validCandidates.length === 0) {
    return null
  }

  validCandidates.sort((a, b) => b.score - a.score)
  const best = validCandidates[0].candidate

  return {
    url: best.url,
    title: best.title,
    alt: `Scenic view of ${destinationLabel}`,
    artist: best.artist,
    license: best.license || 'Wikimedia Commons',
    licenseUrl: best.licenseUrl || best.sourceUrl,
    attribution: best.artist
      ? `${best.artist} · ${best.license || 'Wikimedia Commons'}`
      : (best.license || 'Wikimedia Commons'),
    sourceUrl: best.sourceUrl,
    width: best.width,
    height: best.height,
    source: 'wikimedia-commons-search',
    isFallback: false,
  }
}

export function getCuratedDestinationImage(destinationName, stateName = '') {
  const canonicalKey = resolveDestinationAlias(destinationName, stateName)
  if (!canonicalKey) return null
  return CURATED_PHOTOS[canonicalKey] ?? null
}

export function getScenicLandmarkCandidates(destinationName, stateName = '') {
  const rawName = String(destinationName ?? '').trim()
  if (!rawName) return []

  const normalizedKey = normalizeDestinationKey(rawName, stateName)
  const aliasKey = resolveDestinationAlias(rawName, stateName)

  const candidates = [
    ...(SCENIC_LANDMARK_TITLES[normalizedKey] ?? []),
    ...(SCENIC_LANDMARK_TITLES[aliasKey] ?? []),
  ]

  const primaryName = rawName.split(',')[0].trim()
  if (primaryName) {
    candidates.push(primaryName)
  }

  if (stateName && primaryName && !primaryName.toLocaleLowerCase('en-IN').includes(stateName.toLocaleLowerCase('en-IN'))) {
    candidates.push(`${primaryName}, ${stateName}`)
  }

  return [...new Set(candidates.filter(Boolean))]
}

async function resolveDynamicDestinationImage(destinationName, stateName, fetchImpl) {
  const rawName = String(destinationName ?? '').trim()
  const primaryName = rawName.split(',')[0].trim() || rawName
  const titles = getScenicLandmarkCandidates(rawName, stateName)

  for (const title of titles) {
    try {
      const result = await fetchWikipediaSummaryImage(title, primaryName, fetchImpl)
      if (result) return result
    } catch (error) {
      if (error?.status === 429) {
        return null
      }
      // Try next landmark title.
    }
  }

  // Fallback to Wikimedia Commons scenic search for destinations lacking a good Wikipedia summary image.
  const queryTerms = cleanText(`${primaryName} ${titles[0] || ''}`)
    .split(' ')
    .filter((word) => word.length >= 3 && !INDIAN_STATE_NAMES.has(word))
  const searchQuery = stateName ? `${titles[0] || primaryName} ${stateName}` : `${titles[0] || primaryName} India`

  try {
    return await fetchCommonsSearchImage(searchQuery, primaryName, queryTerms, fetchImpl)
  } catch {
    return null
  }
}

export function getCachedDestinationImageDetails(destinationName, stateName = '') {
  const canonicalKey = resolveDestinationAlias(destinationName, stateName)
  if (!canonicalKey) return null
  return CURATED_PHOTOS[canonicalKey] ?? null
}

/**
 * Loads normalized image details (URL, alt text, attribution, license, source URL)
 * for a destination. Resolves to `null` when no relevant, acceptable scenic image
 * is available so callers can show a neutral placeholder instead of an unrelated photo.
 */
export function loadDestinationImageDetails(destinationName, options = {}) {
  loadPersistentCache()

  const rawName = String(destinationName ?? '').trim()
  const stateName = String(options.state ?? '').trim()
  const fetchImpl = options.fetchImpl ?? fetch
  const canonicalKey = resolveDestinationAlias(rawName, stateName)

  if (!canonicalKey) {
    return Promise.resolve(null)
  }

  const curated = CURATED_PHOTOS[canonicalKey]
  if (curated) {
    return Promise.resolve(curated)
  }

  const cacheKey = `${canonicalKey}::${cleanText(stateName)}`
  if (!options.bypassCache && MEMORY_CACHE.has(cacheKey)) {
    return MEMORY_CACHE.get(cacheKey)
  }

  const request = resolveDynamicDestinationImage(rawName, stateName, fetchImpl)
    .then((result) => {
      if (!options.fetchImpl) {
        savePersistentCacheEntry(cacheKey, result)
      }
      if (!result) {
        // Keep negative result in memory for this session only briefly via storage TTL.
        setTimeout(() => MEMORY_CACHE.delete(cacheKey), NEGATIVE_TTL_MS).unref?.()
      }
      return result
    })
    .catch(() => {
      MEMORY_CACHE.delete(cacheKey)
      return null
    })

  if (!options.fetchImpl) {
    MEMORY_CACHE.set(cacheKey, request)
  }

  return request
}

/**
 * Backwards-compatible helper returning only the verified scenic image URL.
 * Rejects if no relevant, acceptable scenic image can be found.
 */
export function loadDestinationImage(destinationName, options = {}) {
  return loadDestinationImageDetails(destinationName, options).then((details) => {
    if (!details?.url) {
      throw new Error('Image unavailable')
    }
    return details.url
  })
}

export { CURATED_PHOTOS, SCENIC_LANDMARK_TITLES, DESTINATION_ALIASES }
