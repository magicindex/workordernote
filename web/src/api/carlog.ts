import request from './request'

export type CarRecordCategory =
  | 'maintenance'
  | 'repair'
  | 'modification'
  | 'inspection'
  | 'insurance'
  | 'bodywork'
  | 'decoration'
  | 'other'

export interface CarRecord {
  id: number
  vehicle: string
  category: CarRecordCategory
  title: string
  date: string
  mileage: number
  cost_cents: number
  parts: string
  shop: string
  note: string
  created_at?: string
  updated_at?: string
}

export type CarRecordInput = Omit<CarRecord, 'id' | 'created_at' | 'updated_at'>

export function getCarRecords() {
  return request.get('/api/carlog/records')
}

export function createCarRecord(payload: CarRecordInput) {
  return request.post('/api/carlog/records', payload)
}

export function updateCarRecord(id: number, payload: CarRecordInput) {
  return request.patch(`/api/carlog/records/${id}`, payload)
}

export function deleteCarRecord(id: number) {
  return request.delete(`/api/carlog/records/${id}`)
}

export function addCarVehicle(name: string) {
  return request.post('/api/carlog/vehicles', { name })
}

export function renameCarVehicle(from: string, to: string) {
  return request.post('/api/carlog/vehicles/rename', { from, to })
}

export function deleteCarVehicle(name: string) {
  return request.post('/api/carlog/vehicles/delete', { name })
}
