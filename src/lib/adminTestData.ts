import { supabase } from './supabase'

export const TEST_DATA_TASK_TYPE = 'iskra-test-data-refresh'
export const OPEN_TEST_DATA_EVENT = 'iskra:open-test-data'
export interface TestDataStatus {
  id: string; until: string; nextRefresh: string; refreshedAt: string
  students: number; groups: number; courses: number; lessons: number
  homework: number; progress: number; attendance: number; calendar: number
}
export async function readTestDataStatus(signal?: AbortSignal): Promise<TestDataStatus | null> {
  const request = supabase.rpc('admin_test_data_status')
  const { data, error } = await (signal ? request.abortSignal(signal) : request)
  if (error) throw error
  if (data === null) return null
  if (!data || typeof data.id !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.until) || !/^\d{4}-\d{2}-\d{2}$/.test(data.nextRefresh)
    || !['students','groups','courses','lessons','homework','progress','attendance','calendar'].every(key => Number.isInteger(data[key]) && data[key] >= 0)) throw new Error('Invalid test set status')
  return data as TestDataStatus
}
export async function refreshTestData(): Promise<void> {
  const { error } = await supabase.rpc('admin_refresh_test_data')
  if (error) throw error
}
