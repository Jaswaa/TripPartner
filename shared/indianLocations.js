export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
]

const citiesByState = {
  'Andhra Pradesh': [
    'Amaravati', 'Anantapur', 'Araku Valley', 'Chittoor', 'Guntur', 'Kakinada',
    'Kurnool', 'Nellore', 'Rajahmundry', 'Tirupati', 'Vijayawada', 'Visakhapatnam',
    'Vizag',
  ],
  'Arunachal Pradesh': ['Itanagar', 'Pasighat', 'Tawang', 'Ziro'],
  Assam: ['Dibrugarh', 'Guwahati', 'Jorhat', 'Silchar', 'Tezpur'],
  Bihar: ['Bhagalpur', 'Bodh Gaya', 'Gaya', 'Muzaffarpur', 'Patna'],
  Chhattisgarh: ['Bilaspur', 'Jagdalpur', 'Raipur'],
  Goa: ['Mapusa', 'Margao', 'Panaji', 'Panjim', 'Vasco da Gama'],
  Gujarat: [
    'Ahmedabad', 'Bhuj', 'Dwarka', 'Gandhinagar', 'Jamnagar', 'Junagadh',
    'Rajkot', 'Somnath', 'Surat', 'Vadodara',
  ],
  Haryana: ['Ambala', 'Faridabad', 'Gurgaon', 'Gurugram', 'Karnal', 'Panipat'],
  'Himachal Pradesh': [
    'Dharamshala', 'Kullu', 'Manali', 'Mandi', 'Shimla', 'Solan',
  ],
  Jharkhand: ['Deoghar', 'Dhanbad', 'Jamshedpur', 'Ranchi'],
  Karnataka: [
    'Belagavi', 'Belgaum', 'Bengaluru', 'Bangalore', 'Chikmagalur',
    'Chikkamagaluru', 'Coorg', 'Dandeli', 'Gokarna', 'Hampi', 'Hubballi',
    'Hubli', 'Madikeri', 'Mangaluru', 'Mangalore', 'Mysore', 'Mysuru',
    'Sakleshpur', 'Udupi',
  ],
  Kerala: [
    'Alappuzha', 'Alleppey', 'Calicut', 'Kannur', 'Kochi', 'Cochin',
    'Kozhikode', 'Munnar', 'Palakkad', 'Thiruvananthapuram', 'Thekkady',
    'Thrissur', 'Trivandrum', 'Varkala', 'Wayanad', 'Kalpetta',
  ],
  'Madhya Pradesh': [
    'Bhopal', 'Gwalior', 'Indore', 'Jabalpur', 'Khajuraho', 'Ujjain',
  ],
  Maharashtra: [
    'Alibaug', 'Chhatrapati Sambhajinagar', 'Aurangabad', 'Kolhapur',
    'Lonavala', 'Mahabaleshwar', 'Mumbai', 'Nagpur', 'Nashik', 'Pune',
    'Ratnagiri', 'Shirdi', 'Solapur',
  ],
  Manipur: ['Imphal'],
  Meghalaya: ['Cherrapunji', 'Shillong', 'Sohra'],
  Mizoram: ['Aizawl'],
  Nagaland: ['Dimapur', 'Kohima'],
  Odisha: ['Bhubaneswar', 'Cuttack', 'Puri', 'Rourkela', 'Sambalpur'],
  Punjab: ['Amritsar', 'Bathinda', 'Jalandhar', 'Ludhiana', 'Patiala'],
  Rajasthan: [
    'Ajmer', 'Bikaner', 'Jaipur', 'Jaisalmer', 'Jodhpur', 'Kota',
    'Pushkar', 'Udaipur',
  ],
  Sikkim: ['Gangtok', 'Pelling'],
  'Tamil Nadu': [
    'Chennai', 'Coimbatore', 'Coonoor', 'Erode', 'Hogenakkal', 'Hosur',
    'Kanyakumari', 'Kodaikanal', 'Madurai', 'Ooty', 'Rameswaram',
    'Salem', 'Thanjavur', 'Tiruchirappalli', 'Tirunelveli', 'Trichy',
    'Udhagamandalam', 'Vellore', 'Yelagiri', 'Yercaud',
  ],
  Telangana: ['Hyderabad', 'Karimnagar', 'Khammam', 'Nizamabad', 'Warangal'],
  Tripura: ['Agartala'],
  'Uttar Pradesh': [
    'Agra', 'Allahabad', 'Ayodhya', 'Gorakhpur', 'Kanpur', 'Lucknow',
    'Mathura', 'Noida', 'Prayagraj', 'Varanasi', 'Vrindavan',
  ],
  Uttarakhand: [
    'Almora', 'Dehradun', 'Haldwani', 'Haridwar', 'Mussoorie', 'Nainital',
    'Rishikesh',
  ],
  'West Bengal': ['Darjeeling', 'Durgapur', 'Howrah', 'Kolkata', 'Siliguri'],
  'Andaman and Nicobar Islands': ['Port Blair', 'Sri Vijaya Puram'],
  Chandigarh: ['Chandigarh'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Daman', 'Silvassa'],
  Delhi: ['Delhi', 'New Delhi'],
  'Jammu and Kashmir': ['Jammu', 'Srinagar'],
  Ladakh: ['Kargil', 'Leh'],
  Lakshadweep: ['Kavaratti'],
  Puducherry: ['Pondicherry', 'Puducherry'],
}

const normalizeCityKey = (city) => city
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('en-IN')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const stateByCity = new Map()
for (const [state, cities] of Object.entries(citiesByState)) {
  for (const city of cities) {
    stateByCity.set(normalizeCityKey(city), state)
  }
}

export const normalizeIndiaState = (value) => {
  const key = normalizeCityKey(value)
  const aliases = {
    tamilnadu: 'Tamil Nadu',
    orissa: 'Odisha',
    uttaranchal: 'Uttarakhand',
    pondicherry: 'Puducherry',
  }

  return INDIAN_STATES.find((state) => normalizeCityKey(state) === key)
    ?? aliases[key]
    ?? ''
}

export const getIndianCityState = (value) => {
  const parts = value.split(/[,;]/).map((part) => part.trim()).filter(Boolean)

  for (const part of parts) {
    const state = stateByCity.get(normalizeCityKey(part))
    if (state) return state
  }

  return ''
}
