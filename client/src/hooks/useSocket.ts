import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import type { Telemetry, AlertEvent } from '../types';

interface SocketCallbacks {
  onTelemetry: (data: Telemetry) => void;
  onAlert?: (data: AlertEvent) => void;
  onSimulationStopped?: (data: any) => void;
  onSimulationCompleted?: (data: any) => void;
  onSimulationCancelled?: (data: any) => void;
}

export function useSocket(callbacks: SocketCallbacks) {
  const socketRef = useRef<Socket | null>(null);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    const socket = io('/', { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('telemetry', (data: Telemetry) => {
      cbRef.current.onTelemetry(data);
    });

    socket.on('simulation:stopped', (data: any) => {
      cbRef.current.onSimulationStopped?.(data);
    });

    socket.on('simulation:completed', (data: any) => {
      cbRef.current.onSimulationCompleted?.(data);
    });

    socket.on('simulation:alert', (data: AlertEvent) => {
      cbRef.current.onAlert?.(data);
    });

    socket.on('simulation:cancelled', (data: any) => {
      cbRef.current.onSimulationCancelled?.(data);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return socketRef;
}
