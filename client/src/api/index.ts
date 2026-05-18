const API_BASE = '/api';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

import type { Drone, Mission, AIConfig, ChatResponse } from '../types';

export const api = {
  getDrones: () => request<Drone[]>('/drones'),
  getDrone: (id: string) => request<Drone>(`/drones/${id}`),
  createDrone: (data: Partial<Drone>) => request<Drone>('/drones', { method: 'POST', body: JSON.stringify(data) }),
  updateDrone: (id: string, data: Partial<Drone>) => request<Drone>(`/drones/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDrone: (id: string) => request<void>(`/drones/${id}`, { method: 'DELETE' }),

  getMissions: () => request<Mission[]>('/missions'),
  getMission: (id: string) => request<Mission>(`/missions/${id}`),
  calculateBilling: (data: any) => request<any>('/missions/calculate', { method: 'POST', body: JSON.stringify(data) }),
  createMission: (data: any) => request<Mission>('/missions', { method: 'POST', body: JSON.stringify(data) }),

  startMission: (id: string) => request<any>(`/missions/${id}/start`, { method: 'POST' }),
  pauseMission: (id: string) => request<any>(`/missions/${id}/pause`, { method: 'POST' }),
  resumeMission: (id: string) => request<any>(`/missions/${id}/resume`, { method: 'POST' }),
  resetMission: (id: string) => request<any>(`/missions/${id}/reset`, { method: 'POST' }),
  deleteMission: (id: string) => request<any>(`/missions/${id}`, { method: 'DELETE' }),

  getActiveSimulations: () => request<any[]>('/missions/active/list'),

  aiChat: (data: { sessionId?: string; message: string; history?: any[]; config?: AIConfig }) =>
    request<ChatResponse>('/ai/chat', { method: 'POST', body: JSON.stringify(data) }),

  aiConfirm: (data: { quoteId: string; sessionId?: string }) =>
    request<any>('/ai/confirm', { method: 'POST', body: JSON.stringify(data) }),

  aiConfig: (data: AIConfig) =>
    request<any>('/ai/config', { method: 'POST', body: JSON.stringify(data) }),
};
