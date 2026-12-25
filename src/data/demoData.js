
export const dashboardData = {
  totalCurves: 124,
  highRisk: 18,
  mediumRisk: 37,
  lowRisk: 69,
  schools: 12,
  hospitals: 4,
  crashZones: 8
}

export const curves = [
  {
    id: 'CG-001',
    name: 'North Highway Bend',
    lat: 22.580,
    lng: 88.350,
    radius: 100,
    safeSpeed: 53,
    approachSpeed: 80,
    risk: 'High'
  },
  
  {
    id: 'CG-002',
    name: 'Riverside Curve',
    lat: 22.590,
    lng: 88.370,
    radius: 180,
    safeSpeed: 68,
    approachSpeed: 75,
    risk: 'Medium'
  },
  {
    id: 'CG-003',
    name: 'East Road Turn',
    lat: 22.570,
    lng: 88.390,
    radius: 260,
    safeSpeed: 82,
    approachSpeed: 65,
    risk: 'Low'
  }
]

export const zones = [
  {
    id: 'Z-01',
    name: 'School Zone',
    type: 'school',
    lat: 22.575,
    lng: 88.355,
    risk: 'Medium'
  },
  {
    id: 'Z-02',
    name: 'City Hospital',
    type: 'hospital',
    lat: 22.595,
    lng: 88.380,
    risk: 'Medium'
  },
  {
    id: 'Z-03',
    name: 'High Crash Zone',
    type: 'crash',
    lat: 22.565,
    lng: 88.375,
    risk: 'High'
  }
]

export const trendData = [
  { month: 'Jan', value: 18 },
  { month: 'Feb', value: 24 },
  { month: 'Mar', value: 20 },
  { month: 'Apr', value: 32 },
  { month: 'May', value: 26 },
  { month: 'Jun', value: 38 }
]
